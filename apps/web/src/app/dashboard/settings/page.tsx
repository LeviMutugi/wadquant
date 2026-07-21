import { auth } from "@/auth";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { prisma } from "@/lib/db";
import { Panel } from "@/components/ui/panel";

export default async function SettingsPage() {
  const session = await auth();
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  const [brainCount, llmCount] = await Promise.all([
    prisma.brainAccount.count({ where: { tenantId: tenant!.id } }),
    prisma.llmKey.count({ where: { tenantId: tenant!.id } }),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-2xl font-semibold">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">Workspace and seat limits</p>
      </div>

      <Panel title="Tenant">
        <dl className="grid gap-3 text-sm sm:grid-cols-2" data-tour="settings-tenant">
          <div>
            <dt className="text-[10px] uppercase tracking-wider text-slate-500">
              Name
            </dt>
            <dd className="mt-0.5 text-slate-200">{tenant?.name}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wider text-slate-500">
              Slug
            </dt>
            <dd className="mt-0.5 font-mono text-emerald-400">{tenant?.slug}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wider text-slate-500">
              BRAIN seat cap
            </dt>
            <dd className="mt-0.5 font-mono text-2xl text-slate-100">
              {brainCount}/{tenant?.maxBrainAccounts ?? 1}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wider text-slate-500">
              LLM keys stored
            </dt>
            <dd className="mt-0.5 font-mono text-2xl text-slate-100">
              {llmCount}
            </dd>
          </div>
        </dl>
      </Panel>

      <Panel title="Defaults">
        <ul className="space-y-2 text-sm text-slate-400" data-tour="settings-defaults">
          <li>
            Auto-submit: <span className="text-emerald-400">OFF</span> by default
          </li>
          <li>Review-before-submit: toggle per run / submit queue</li>
          <li>
            Safety pacing:{" "}
            <span className="font-mono text-emerald-400">limit − 1</span>
          </li>
          <li>
            Mock mode:{" "}
            <span className="font-mono">
              BRAIN_MOCK=
              {process.env.BRAIN_MOCK === "1" || process.env.BRAIN_MOCK === "true"
                ? "1"
                : "0"}
            </span>
          </li>
        </ul>
      </Panel>

      <Panel title="Account">
        <p className="text-sm text-slate-300">{session?.user?.email}</p>
        <p className="mt-1 text-xs text-slate-500">{session?.user?.name}</p>
      </Panel>
    </div>
  );
}
