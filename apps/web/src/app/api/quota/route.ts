import { NextRequest } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { assertWorkerAuth, workerUnauthorized } from "@/lib/worker-auth";

/**
 * GET /api/quota — latest quota snapshot for tenant (session auth)
 * POST /api/quota — worker stores quota snapshot
 *   Headers: X-Worker-Token
 *   Body: { tenantId, brainAccountId, remaining, limit?, resetAt?, raw? }
 */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const latest = await prisma.quotaSnapshot.findFirst({
    where: { tenantId: tenant.id },
    orderBy: { createdAt: "desc" },
    include: {
      brainAccount: { select: { id: true, email: true, label: true } },
    },
  });

  return Response.json({
    snapshot: latest,
    // Safety messaging for UI
    pacingNote: "Simulations paced to limit-1",
  });
}

export async function POST(req: NextRequest) {
  if (!assertWorkerAuth(req)) return workerUnauthorized();

  const body = z
    .object({
      tenantId: z.string(),
      brainAccountId: z.string(),
      remaining: z.number().int(),
      limit: z.number().int().optional(),
      resetAt: z.string().datetime().optional(),
      raw: z.record(z.unknown()).optional(),
    })
    .parse(await req.json());

  const snapshot = await prisma.quotaSnapshot.create({
    data: {
      tenantId: body.tenantId,
      brainAccountId: body.brainAccountId,
      remaining: body.remaining,
      limit: body.limit,
      resetAt: body.resetAt ? new Date(body.resetAt) : null,
      raw: body.raw as Prisma.InputJsonValue | undefined,
    },
  });

  return Response.json({ snapshot });
}
