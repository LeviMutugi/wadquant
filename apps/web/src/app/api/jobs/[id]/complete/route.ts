import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { assertWorkerAuth, workerUnauthorized } from "@/lib/worker-auth";
import { JobCompleteBodySchema } from "@wadquant/shared";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/jobs/:id/complete
 * Headers: X-Worker-Token
 * Body: { result?: object, message?: string }
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  if (!assertWorkerAuth(req)) return workerUnauthorized();
  const { id } = await ctx.params;
  const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  // Accept both { result, message } and a flat result object from older workers
  let body = JobCompleteBodySchema.parse(
    raw.result !== undefined || raw.message !== undefined
      ? raw
      : { result: raw, message: "completed" }
  );
  if (!body.result && Object.keys(raw).length > 0 && raw.result === undefined) {
    body = { result: raw, message: body.message ?? "completed" };
  }

  const job = await prisma.job.findUnique({ where: { id } });
  if (!job) return Response.json({ error: "Not found" }, { status: 404 });

  await prisma.job.update({
    where: { id },
    data: {
      status: "COMPLETED",
      result: (body.result as Prisma.InputJsonValue) ?? undefined,
      progressMsg: body.message ?? "completed",
      progressPct: 100,
      leasedUntil: null,
    },
  });

  if (job.pipelineRunId && job.type === "PIPELINE_RUN") {
    await prisma.pipelineRun.update({
      where: { id: job.pipelineRunId },
      data: {
        status: "COMPLETED",
        progressPercent: 100,
        finishedAt: new Date(),
      },
    });
  }

  return Response.json({ ok: true });
}
