import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { enqueueJob } from "@/lib/jobs";
import { isBrainMock } from "@/lib/worker-auth";
import { buildKnowledgeContext } from "@/lib/kb-extract";

type Ctx = { params: Promise<{ id: string }> };

async function getOwnedRun(userId: string, id: string) {
  const tenant = await getPrimaryTenantForUser(userId);
  if (!tenant) return null;
  return prisma.pipelineRun.findFirst({
    where: { id, tenantId: tenant.id },
  });
}

/** GET /api/pipeline/:id */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { session, error } = await requireSession();
  if (error) return error;
  const { id } = await ctx.params;
  const run = await getOwnedRun(session!.user.id, id);
  if (!run) return Response.json({ error: "Not found" }, { status: 404 });

  const simulations = await prisma.simulation.findMany({
    where: { pipelineRunId: id },
    orderBy: { createdAt: "desc" },
    include: { alpha: true },
    take: 100,
  });
  return Response.json({ run, simulations });
}

/**
 * PATCH /api/pipeline/:id
 * Body: { action: "pause"|"resume"|"kill", reviewBeforeSubmit?: boolean, autoSubmit?: boolean }
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { session, error } = await requireSession();
  if (error) return error;
  const { id } = await ctx.params;
  const run = await getOwnedRun(session!.user.id, id);
  if (!run) return Response.json({ error: "Not found" }, { status: 404 });

  const body = (await req.json()) as {
    action?: "pause" | "resume" | "kill";
    reviewBeforeSubmit?: boolean;
    autoSubmit?: boolean;
  };

  const data: Record<string, unknown> = {};
  if (typeof body.reviewBeforeSubmit === "boolean") {
    data.reviewBeforeSubmit = body.reviewBeforeSubmit;
  }
  if (typeof body.autoSubmit === "boolean") {
    data.autoSubmit = body.autoSubmit;
  }

  if (body.action === "pause") {
    data.status = "PAUSED";
    data.paused = true;
  } else if (body.action === "resume") {
    data.status = "RUNNING";
    data.paused = false;
    data.error = null;
  } else if (body.action === "kill") {
    data.status = "KILLED";
    data.paused = true;
    data.finishedAt = new Date();
    await prisma.job.updateMany({
      where: {
        pipelineRunId: id,
        status: { in: ["PENDING", "LEASED", "RUNNING"] },
      },
      data: { status: "CANCELLED" },
    });
  }

  const updated = await prisma.pipelineRun.update({
    where: { id },
    data,
  });

  // A PAUSED run's worker job already terminated (e.g. it hit a "biometric
  // scan required" wall mid-session — see the persona banner in the
  // pipeline console). Flipping the status back to RUNNING alone wouldn't
  // pick generation back up, so resume re-enqueues a fresh PIPELINE_RUN job
  // with the run's original config to actually continue the session.
  if (body.action === "resume" && run.status === "PAUSED") {
    const config = run.config as Record<string, unknown>;
    let knowledgeContext: string | undefined;
    const knowledgeDocIds = config.knowledgeDocIds as string[] | undefined;
    if (knowledgeDocIds?.length) {
      const docs = await prisma.knowledgeDoc.findMany({
        where: { id: { in: knowledgeDocIds }, tenantId: run.tenantId, status: "READY" },
        select: { filename: true, extractedText: true },
      });
      const usable = docs.filter(
        (d): d is { filename: string; extractedText: string } => !!d.extractedText
      );
      if (usable.length) {
        knowledgeContext = buildKnowledgeContext(usable);
      }
    }

    await enqueueJob({
      tenantId: run.tenantId,
      type: "PIPELINE_RUN",
      pipelineRunId: run.id,
      payload: {
        pipelineRunId: run.id,
        brainAccountId: run.brainAccountId,
        tenantId: run.tenantId,
        config,
        autonomyMode: run.autonomyMode,
        reviewBeforeSubmit: (data.reviewBeforeSubmit as boolean) ?? run.reviewBeforeSubmit,
        autoSubmit: (data.autoSubmit as boolean) ?? run.autoSubmit,
        mock: isBrainMock(),
        knowledgeContext,
      } as unknown as Prisma.InputJsonValue,
    });
  }

  return Response.json({ run: updated });
}
