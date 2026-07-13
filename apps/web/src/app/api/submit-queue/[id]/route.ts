import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { enqueueJob } from "@/lib/jobs";
import { isBrainMock } from "@/lib/worker-auth";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/submit-queue/:id
 * Body: { action: "approve"|"reject"|"force"|"cancel" }
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const { id } = await ctx.params;
  const item = await prisma.submitQueueItem.findFirst({
    where: { id, tenantId: tenant.id },
  });
  if (!item) return Response.json({ error: "Not found" }, { status: 404 });

  const body = (await req.json()) as { action: string };
  const brain = await prisma.brainAccount.findFirst({
    where: { tenantId: tenant.id },
  });

  if (body.action === "reject" || body.action === "cancel") {
    const updated = await prisma.submitQueueItem.update({
      where: { id },
      data: { status: body.action === "reject" ? "REJECTED" : "CANCELLED" },
    });
    return Response.json({ item: updated });
  }

  if (body.action === "approve" || body.action === "force") {
    const alpha = await prisma.alpha.findUnique({ where: { id: item.alphaId } });
    await enqueueJob({
      tenantId: tenant.id,
      type: "SUBMIT_ALPHA",
      payload: {
        alphaId: item.alphaId,
        brainAlphaId: alpha?.brainAlphaId ?? null,
        brainAccountId: brain?.id ?? null,
        tenantId: tenant.id,
        force: body.action === "force",
        mock: isBrainMock(),
      },
    });
    const updated = await prisma.submitQueueItem.update({
      where: { id },
      data: {
        status: "SUBMITTING",
        force: body.action === "force" ? true : item.force,
      },
    });
    return Response.json({ item: updated });
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
}
