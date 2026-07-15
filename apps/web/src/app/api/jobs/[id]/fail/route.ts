import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { assertWorkerAuth, workerUnauthorized } from "@/lib/worker-auth";
import { JobFailBodySchema } from "@wadquant/shared";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/jobs/:id/fail
 * Headers: X-Worker-Token
 * Body: { error: string, retryable?: boolean }
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  if (!assertWorkerAuth(req)) return workerUnauthorized();
  const { id } = await ctx.params;
  const body = JobFailBodySchema.parse(await req.json());

  const job = await prisma.job.findUnique({ where: { id } });
  if (!job) return Response.json({ error: "Not found" }, { status: 404 });

  const canRetry = body.retryable && job.attempt < job.maxAttempts;
  await prisma.job.update({
    where: { id },
    data: canRetry
      ? {
          status: "PENDING",
          error: body.error,
          leasedUntil: null,
          leasedBy: null,
        }
      : {
          status: "FAILED",
          error: body.error,
          leasedUntil: null,
        },
  });

  if (!canRetry && job.pipelineRunId && job.type === "PIPELINE_RUN") {
    const isPersonaError = body.error.includes("BRAIN persona authentication required");
    await prisma.pipelineRun.update({
      where: { id: job.pipelineRunId },
      data: isPersonaError
        ? { status: "PAUSED", paused: true, error: body.error }
        : { status: "FAILED", error: body.error, finishedAt: new Date() },
    });
  }

  return Response.json({ ok: true, retrying: canRetry });
}
