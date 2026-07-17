import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { assertWorkerAuth, isBrainMock, workerUnauthorized } from "@/lib/worker-auth";
import { JobProgressBodySchema } from "@wadquant/shared";
import type { Prisma } from "@prisma/client";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/jobs/:id/progress
 * Headers: X-Worker-Token
 * Body: JobProgressBody (see @wadquant/shared)
 * Updates job progress and optional alpha/simulation/quota side-effects.
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  if (!assertWorkerAuth(req)) return workerUnauthorized();
  const { id } = await ctx.params;
  const body = JobProgressBodySchema.parse(await req.json());

  const job = await prisma.job.findUnique({ where: { id } });
  if (!job) return Response.json({ error: "Not found" }, { status: 404 });

  await prisma.job.update({
    where: { id },
    data: {
      status: "RUNNING",
      progressMsg: body.message,
      progressPct: body.percent,
    },
  });

  if (body.pipelineRunId && body.pipelineStatus) {
    await prisma.pipelineRun.update({
      where: { id: body.pipelineRunId },
      data: {
        status: body.pipelineStatus,
        progressMessage: body.message,
        progressPercent: body.percent,
        paused: body.pipelineStatus === "PAUSED",
      },
    });
  }

  // Append-only activity log — this is what actually answers "is the LLM
  // running right now" over time, since job.progressMsg only ever holds
  // the latest snapshot and overwrites on every call.
  const pipelineRunId = body.pipelineRunId ?? job.pipelineRunId ?? undefined;
  const stage = typeof body.meta?.stage === "string" ? body.meta.stage : undefined;
  if (pipelineRunId && stage) {
    const warnStages = new Set(["llm_pause", "llm_degraded", "llm_fallback", "quota_pause"]);
    const metaOk = (body.meta as Record<string, unknown>)?.ok;
    const level = metaOk === false ? "error" : warnStages.has(stage) ? "warn" : "info";
    await prisma.pipelineEvent.create({
      data: {
        pipelineRunId,
        tenantId: job.tenantId,
        kind: stage,
        level,
        message: body.message,
        meta: (body.meta as Prisma.InputJsonValue) ?? undefined,
      },
    });
  }

  if (body.alphaUpdates?.length) {
    for (const u of body.alphaUpdates) {
      let finalAlphaId = u.alphaId;
      if (u.alphaId) {
        const data: Prisma.AlphaUpdateInput = {};
        if (u.brainAlphaId !== undefined) data.brainAlphaId = u.brainAlphaId;
        if (u.expression !== undefined) data.expression = u.expression;
        if (u.settings !== undefined) data.settings = u.settings as Prisma.InputJsonValue;
        if (u.metrics !== undefined) data.metrics = u.metrics as Prisma.InputJsonValue;
        if (u.checks !== undefined) data.checks = u.checks as Prisma.InputJsonValue;
        if (u.status !== undefined) data.status = u.status;
        if (u.lineageParentId !== undefined) {
          data.lineageParent =
            u.lineageParentId === null
              ? { disconnect: true }
              : { connect: { id: u.lineageParentId } };
        }
        if (u.hash !== undefined) data.hash = u.hash;
        if (u.astFingerprint !== undefined) data.astFingerprint = u.astFingerprint;
        if (u.pnlVector !== undefined) data.pnlVector = u.pnlVector;
        await prisma.alpha.update({ where: { id: u.alphaId }, data });
      } else if (u.expression) {
        const createdAlpha = await prisma.alpha.create({
          data: {
            tenantId: job.tenantId,
            expression: u.expression,
            brainAlphaId: u.brainAlphaId,
            settings: (u.settings as Prisma.InputJsonValue) ?? undefined,
            metrics: (u.metrics as Prisma.InputJsonValue) ?? undefined,
            checks: (u.checks as Prisma.InputJsonValue) ?? undefined,
            status: u.status ?? "SIMULATING",
            lineageParentId: u.lineageParentId ?? undefined,
            hash: u.hash,
            astFingerprint: u.astFingerprint,
            pnlVector: u.pnlVector,
          },
        });
        finalAlphaId = createdAlpha.id;
      }

      // Link to PipelineRun via Simulation record
      if (finalAlphaId && job.pipelineRunId) {
        const simStatus =
          u.status === "PASSED" || u.status === "SUBMITTED"
            ? "COMPLETE"
            : u.status === "FAILED" || u.status === "ERROR"
            ? "FAIL"
            : "PENDING";
        
        const existingSim = await prisma.simulation.findFirst({
          where: { pipelineRunId: job.pipelineRunId, alphaId: finalAlphaId },
        });

        if (!existingSim) {
          await prisma.simulation.create({
            data: {
              pipelineRunId: job.pipelineRunId,
              alphaId: finalAlphaId,
              status: simStatus,
            },
          });
        } else if (existingSim.status !== simStatus) {
          await prisma.simulation.update({
            where: { id: existingSim.id },
            data: { status: simStatus },
          });
        }
      }
    }
  }

  if (body.simulationUpdates?.length) {
    for (const s of body.simulationUpdates) {
      if (s.simulationId) {
        await prisma.simulation.update({
          where: { id: s.simulationId },
          data: {
            status: s.status,
            rateLimitRemaining: s.rateLimitRemaining,
            error: s.error,
          },
        });
      }
    }
  }

  if (body.quota) {
    await prisma.quotaSnapshot.create({
      data: {
        tenantId: job.tenantId,
        brainAccountId: body.quota.brainAccountId,
        remaining: body.quota.remaining,
        limit: body.quota.limit,
        resetAt: body.quota.resetAt ? new Date(body.quota.resetAt) : null,
        raw: (body.quota.raw as Prisma.InputJsonValue) ?? undefined,
      },
    });
  }

  // Mock helper: allow fake progress without real BRAIN
  if (isBrainMock() && body.meta?.mockComplete) {
    // no-op marker acknowledged
  }

  return Response.json({ ok: true });
}
