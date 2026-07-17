import { NextRequest } from "next/server";
import { unlink } from "fs/promises";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

type Ctx = { params: Promise<{ id: string }> };

/** DELETE /api/knowledge/:id — remove a knowledge doc and its uploaded file */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const { id } = await ctx.params;
  const doc = await prisma.knowledgeDoc.findFirst({
    where: { id, tenantId: tenant.id },
  });
  if (!doc) return Response.json({ error: "Not found" }, { status: 404 });

  await prisma.knowledgeDoc.delete({ where: { id } });

  if (doc.storagePath) {
    await unlink(doc.storagePath).catch(() => {
      // File already gone / not on this host — the DB row is the source of truth
    });
  }

  return Response.json({ ok: true });
}
