import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { Panel } from "@/components/ui/panel";
import { Badge } from "@/components/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default async function DashboardOverview() {
  const session = await auth();
  const tenant = await getPrimaryTenantForUser(session!.user.id);

  const [brainCount, runs, alphas, quota, pendingJobs] = await Promise.all([
    prisma.brainAccount.count({ where: { tenantId: tenant!.id } }),
    prisma.pipelineRun.findMany({
      where: { tenantId: tenant!.id },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.alpha.count({ where: { tenantId: tenant!.id } }),
    prisma.quotaSnapshot.findFirst({
      where: { tenantId: tenant!.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.job.count({
      where: { tenantId: tenant!.id, status: { in: ["PENDING", "LEASED", "RUNNING"] } },
    }),
  ]);

  const stats = [
    {
      label: "BRAIN seats",
      value: `${brainCount}/${tenant?.maxBrainAccounts}`,
      tip: "Number of WorldQuant BRAIN accounts connected. Each account enables simulation and submission.",
    },
    {
      label: "Alphas",
      value: String(alphas),
      tip: "Total alpha expressions generated and stored. Click Alphas in the sidebar to view details.",
    },
    {
      label: "Quota remaining",
      value: quota ? String(quota.remaining) : "—",
      tip: "Daily simulation quota from BRAIN. Pipeline automatically paces to limit−1 to avoid hitting the cap.",
    },
    {
      label: "Active jobs",
      value: String(pendingJobs),
      tip: "Background tasks currently being processed by the worker (simulations, submissions, etc.).",
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-mono text-2xl font-semibold text-slate-50">
          Overview
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Workspace <span className="font-mono text-emerald-400">{tenant?.slug}</span>
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-tour="overview-stats">
        {stats.map((s) => (
          <div
            key={s.label}
            className="border border-slate-800 bg-slate-900/40 px-4 py-3"
          >
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-500">
              {s.label}
              <InfoTip>{s.tip}</InfoTip>
            </div>
            <div className="mt-1 font-mono text-2xl text-slate-100">{s.value}</div>
          </div>
        ))}
      </div>

      <div
        className="rounded-sm border border-amber-800/50 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
        data-tour="overview-safety"
      >
        <strong className="font-medium">Safety:</strong> simulations are paced to
        limit−1. Auto-submit is <em>OFF</em> by default — passing alphas wait in
        the Submit Queue until you approve them, unless you turn auto-submit on.
      </div>

      <Panel
        title="Recent pipeline runs"
        action={
          <Button asChild size="sm" variant="secondary">
            <Link href="/dashboard/pipeline">Open console</Link>
          </Button>
        }
      >
        <div data-tour="overview-runs">
          {runs.length === 0 ? (
            <p className="text-sm text-slate-500">No runs yet.</p>
          ) : (
            <ul className="divide-y divide-slate-800">
              {runs.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between py-2 text-sm"
                >
                  <span className="font-mono text-xs text-slate-400">
                    {r.id.slice(0, 10)}…
                  </span>
                  <Badge
                    variant={
                      r.status === "RUNNING"
                        ? "pass"
                        : r.status === "FAILED" || r.status === "KILLED"
                          ? "fail"
                          : "muted"
                    }
                  >
                    {r.status}
                  </Badge>
                  <span className="text-xs text-slate-500">
                    {r.progressPercent ?? 0}%
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>
    </div>
  );
}
