import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";

type Props = { params: Promise<{ id: string }> };

export default async function AlphaDetailPage({ params }: Props) {
  const { id } = await params;
  const session = await auth();
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  const alpha = await prisma.alpha.findFirst({
    where: { id, tenantId: tenant!.id },
    include: {
      lineageParent: true,
      children: true,
      simulations: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!alpha) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dashboard/alphas"
          className="text-xs text-slate-500 hover:text-emerald-400"
        >
          ← Alphas
        </Link>
        <h1 className="mt-2 font-mono text-xl font-semibold text-slate-50">
          Alpha detail
        </h1>
        <Badge className="mt-2" variant="muted">
          {alpha.status}
        </Badge>
      </div>

      <Panel title="Expression">
        <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-sm text-emerald-300">
          {alpha.expression}
        </pre>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="is.checks (from BRAIN)">
          <pre className="overflow-x-auto font-mono text-xs text-slate-400">
            {alpha.checks
              ? JSON.stringify(alpha.checks, null, 2)
              : "No checks stored yet."}
          </pre>
        </Panel>
        <Panel title="Metrics (from BRAIN)">
          <pre className="overflow-x-auto font-mono text-xs text-slate-400">
            {alpha.metrics
              ? JSON.stringify(alpha.metrics, null, 2)
              : "No metrics stored yet."}
          </pre>
        </Panel>
      </div>

      <Panel title="Lineage">
        <div className="space-y-2 text-sm">
          <div>
            Parent:{" "}
            {alpha.lineageParent ? (
              <Link
                className="font-mono text-emerald-400 hover:underline"
                href={`/dashboard/alphas/${alpha.lineageParent.id}`}
              >
                {alpha.lineageParent.expression.slice(0, 60)}
              </Link>
            ) : (
              <span className="text-slate-500">root</span>
            )}
          </div>
          <div>
            Children:{" "}
            {alpha.children.length === 0 ? (
              <span className="text-slate-500">none</span>
            ) : (
              <ul className="mt-1 space-y-1">
                {alpha.children.map((c) => (
                  <li key={c.id}>
                    <Link
                      className="font-mono text-xs text-emerald-400 hover:underline"
                      href={`/dashboard/alphas/${c.id}`}
                    >
                      {c.expression.slice(0, 60)}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
