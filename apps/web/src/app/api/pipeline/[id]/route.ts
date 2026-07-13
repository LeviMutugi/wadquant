import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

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
  return Response.json({ run: updated });
}
