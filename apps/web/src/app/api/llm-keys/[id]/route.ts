import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

type Ctx = { params: Promise<{ id: string }> };

/** DELETE /api/llm-keys/:id */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const { id } = await ctx.params;
  const key = await prisma.llmKey.findFirst({
    where: { id, tenantId: tenant.id },
  });
  if (!key) return Response.json({ error: "Not found" }, { status: 404 });

  await prisma.llmKey.delete({ where: { id } });
  return Response.json({ ok: true });
}
