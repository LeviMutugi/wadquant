import { NextRequest } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { assertWorkerAuth, isBrainMock, workerUnauthorized } from "@/lib/worker-auth";

/**
 * POST /api/internal/mock/progress
 * When BRAIN_MOCK=1, worker (or UI test) can push fake pipeline/alpha updates.
 * Headers: X-Worker-Token
 */
export async function POST(req: NextRequest) {
  if (!assertWorkerAuth(req)) return workerUnauthorized();
  if (!isBrainMock()) {
    return Response.json(
      { error: "BRAIN_MOCK is not enabled" },
      { status: 403 }
    );
  }

  const body = z
    .object({
      tenantId: z.string(),
      pipelineRunId: z.string().optional(),
      progressPercent: z.number().optional(),
      progressMessage: z.string().optional(),
      status: z.string().optional(),
      alpha: z
        .object({
          expression: z.string(),
          status: z.string().default("PASSED"),
          metrics: z.record(z.unknown()).optional(),
          checks: z.record(z.unknown()).optional(),
          brainAlphaId: z.string().optional(),
        })
        .optional(),
      quotaRemaining: z.number().int().optional(),
      brainAccountId: z.string().optional(),
    })
    .parse(await req.json());

  if (body.pipelineRunId) {
    await prisma.pipelineRun.update({
      where: { id: body.pipelineRunId },
      data: {
        progressPercent: body.progressPercent,
        progressMessage: body.progressMessage,
        status: body.status,
      },
    });
  }

  let alphaId: string | undefined;
  if (body.alpha) {
    const alpha = await prisma.alpha.create({
      data: {
        tenantId: body.tenantId,
        expression: body.alpha.expression,
        status: body.alpha.status,
        metrics: body.alpha.metrics as Prisma.InputJsonValue | undefined,
        checks: body.alpha.checks as Prisma.InputJsonValue | undefined,
        brainAlphaId: body.alpha.brainAlphaId ?? `mock-${Date.now()}`,
      },
    });
    alphaId = alpha.id;
  }

  if (
    typeof body.quotaRemaining === "number" &&
    body.brainAccountId
  ) {
    await prisma.quotaSnapshot.create({
      data: {
        tenantId: body.tenantId,
        brainAccountId: body.brainAccountId,
        remaining: body.quotaRemaining,
        limit: 5000,
      },
    });
  }

  return Response.json({ ok: true, alphaId });
}
