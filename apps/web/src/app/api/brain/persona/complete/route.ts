import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { enqueueJob } from "@/lib/jobs";
import { isBrainMock } from "@/lib/worker-auth";

/**
 * POST /api/brain/persona/complete
 * Body: { brainAccountId: string }
 * Marks persona/biometrics as completed and triggers re-auth handoff job.
 * Response: { id, personaStatus }
 */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = z
    .object({ brainAccountId: z.string() })
    .parse(await req.json());

  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) {
    return Response.json({ error: "No tenant" }, { status: 400 });
  }

  const account = await prisma.brainAccount.findFirst({
    where: { id: body.brainAccountId, tenantId: tenant.id },
  });
  if (!account) {
    return Response.json({ error: "Brain account not found" }, { status: 404 });
  }

  const updated = await prisma.brainAccount.update({
    where: { id: account.id },
    data: { personaStatus: "COMPLETED" },
  });

  if (!isBrainMock()) {
    await enqueueJob({
      tenantId: tenant.id,
      type: "BRAIN_AUTH",
      payload: {
        brainAccountId: account.id,
        tenantId: tenant.id,
        reason: "PERSONA_COMPLETE",
      },
    });
  } else {
    await prisma.brainAccount.update({
      where: { id: account.id },
      data: { lastAuthAt: new Date() },
    });
  }

  return Response.json({
    id: updated.id,
    personaStatus: updated.personaStatus,
  });
}
