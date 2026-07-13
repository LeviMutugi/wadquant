import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/alphas/:id — detail + immediate lineage children/parent */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const { id } = await ctx.params;
  const alpha = await prisma.alpha.findFirst({
    where: { id, tenantId: tenant.id },
    include: {
      lineageParent: true,
      children: { orderBy: { createdAt: "asc" } },
      simulations: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!alpha) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ alpha });
}
