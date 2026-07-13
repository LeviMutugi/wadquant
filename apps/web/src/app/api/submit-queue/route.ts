import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { enqueueJob } from "@/lib/jobs";
import { isBrainMock } from "@/lib/worker-auth";

/**
 * GET /api/submit-queue — list queue items
 * POST /api/submit-queue — enqueue alpha for submit
 *   Body: { alphaId: string, force?: boolean }
 */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const items = await prisma.submitQueueItem.findMany({
    where: { tenantId: tenant.id },
    include: {
      alpha: {
        select: {
          id: true,
          expression: true,
          status: true,
          brainAlphaId: true,
          checks: true,
          metrics: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return Response.json({ items });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const body = z
    .object({
      alphaId: z.string(),
      force: z.boolean().default(false),
    })
    .parse(await req.json());

  const alpha = await prisma.alpha.findFirst({
    where: { id: body.alphaId, tenantId: tenant.id },
  });
  if (!alpha) return Response.json({ error: "Alpha not found" }, { status: 404 });

  // Check latest pipeline review setting
  const latestRun = await prisma.pipelineRun.findFirst({
    where: { tenantId: tenant.id },
    orderBy: { createdAt: "desc" },
  });

  const needsReview = latestRun?.reviewBeforeSubmit && !body.force;

  const item = await prisma.submitQueueItem.create({
    data: {
      tenantId: tenant.id,
      alphaId: alpha.id,
      force: body.force,
      status: needsReview ? "PENDING" : "APPROVED",
    },
  });

  await prisma.alpha.update({
    where: { id: alpha.id },
    data: { status: "SUBMIT_QUEUED" },
  });

  if (!needsReview) {
    const brain = await prisma.brainAccount.findFirst({
      where: { tenantId: tenant.id },
    });
    await enqueueJob({
      tenantId: tenant.id,
      type: "SUBMIT_ALPHA",
      payload: {
        alphaId: alpha.id,
        brainAlphaId: alpha.brainAlphaId ?? null,
        brainAccountId: brain?.id ?? null,
        tenantId: tenant.id,
        force: body.force,
        mock: isBrainMock(),
      },
    });
    await prisma.submitQueueItem.update({
      where: { id: item.id },
      data: { status: "SUBMITTING" },
    });
  }

  return Response.json({ item });
}
