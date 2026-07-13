import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { assertWorkerAuth, workerUnauthorized } from "@/lib/worker-auth";
import { BrainStatusUpdateSchema } from "@wadquant/shared";

/**
 * POST /api/internal/brain-status
 * Worker-only: update BrainAccount after BRAIN_AUTH / persona handoff.
 * Headers: X-Worker-Token
 * Body: { brainAccountId, personaStatus?, lastAuthError?, ok? }
 */
export async function POST(req: NextRequest) {
  if (!assertWorkerAuth(req)) return workerUnauthorized();

  const body = BrainStatusUpdateSchema.parse(await req.json());

  const account = await prisma.brainAccount.findUnique({
    where: { id: body.brainAccountId },
  });
  if (!account) return Response.json({ error: "Not found" }, { status: 404 });

  const updated = await prisma.brainAccount.update({
    where: { id: account.id },
    data: {
      ...(body.personaStatus ? { personaStatus: body.personaStatus } : {}),
      lastAuthError: body.lastAuthError ?? null,
      ...(body.ok ? { lastAuthAt: new Date() } : {}),
    },
  });

  return Response.json({
    id: updated.id,
    personaStatus: updated.personaStatus,
    lastAuthAt: updated.lastAuthAt,
  });
}
