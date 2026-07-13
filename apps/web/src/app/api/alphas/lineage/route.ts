import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

type Node = {
  id: string;
  expression: string;
  status: string;
  brainAlphaId: string | null;
  checks: unknown;
  metrics: unknown;
  children: Node[];
};

/**
 * GET /api/alphas/lineage
 * Returns forest of lineage trees for the tenant.
 */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const alphas = await prisma.alpha.findMany({
    where: { tenantId: tenant.id },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      expression: true,
      status: true,
      brainAlphaId: true,
      checks: true,
      metrics: true,
      lineageParentId: true,
    },
  });

  const byId = new Map<string, Node>();
  for (const a of alphas) {
    byId.set(a.id, {
      id: a.id,
      expression: a.expression,
      status: a.status,
      brainAlphaId: a.brainAlphaId,
      checks: a.checks,
      metrics: a.metrics,
      children: [],
    });
  }
  const roots: Node[] = [];
  for (const a of alphas) {
    const node = byId.get(a.id)!;
    if (a.lineageParentId && byId.has(a.lineageParentId)) {
      byId.get(a.lineageParentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return Response.json({ trees: roots, count: alphas.length });
}
