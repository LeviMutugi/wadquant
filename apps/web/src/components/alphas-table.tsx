"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Alpha = {
  id: string;
  expression: string;
  status: string;
  brainAlphaId: string | null;
  checks: Record<string, unknown> | null;
  metrics: Record<string, unknown> | null;
  createdAt: string;
};

/** Render is.checks PASS/FAIL from stored BRAIN data only — never invent. */
function ChecksCell({ checks }: { checks: Record<string, unknown> | null }) {
  if (!checks || Object.keys(checks).length === 0) {
    return <span className="text-slate-600">—</span>;
  }

  // BRAIN often nests under result / checks; pass through honestly
  const entries = Object.entries(checks);
  return (
    <div className="flex flex-wrap gap-1">
      {entries.slice(0, 8).map(([k, v]) => {
        const pass =
          v === true ||
          v === "PASS" ||
          v === "pass" ||
          (typeof v === "object" &&
            v !== null &&
            ("result" in v
              ? (v as { result: string }).result === "PASS"
              : false));
        const fail =
          v === false ||
          v === "FAIL" ||
          v === "fail" ||
          (typeof v === "object" &&
            v !== null &&
            ("result" in v
              ? (v as { result: string }).result === "FAIL"
              : false));
        return (
          <Badge key={k} variant={pass ? "pass" : fail ? "fail" : "muted"}>
            {k}:{pass ? "PASS" : fail ? "FAIL" : String(v).slice(0, 12)}
          </Badge>
        );
      })}
    </div>
  );
}

export function AlphasTable() {
  const [alphas, setAlphas] = useState<Alpha[]>([]);

  useEffect(() => {
    async function load() {
      const res = await fetch("/api/alphas?limit=200");
      if (res.ok) {
        const data = await res.json();
        setAlphas(data.alphas);
      }
    }
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <Panel title="Alphas" description="Checks and metrics are stored from BRAIN only.">
      <div className="overflow-x-auto" data-tour="alphas-table">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
              <th className="py-2 pr-3 font-medium">Status</th>
              <th className="py-2 pr-3 font-medium">Expression</th>
              <th className="py-2 pr-3 font-medium" data-tour="alphas-checks">is.checks</th>
              <th className="py-2 pr-3 font-medium" data-tour="alphas-metrics">Metrics</th>
              <th className="py-2 font-medium">ID</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {alphas.map((a) => (
              <tr key={a.id} className="align-top">
                <td className="py-2 pr-3">
                  <Badge variant="muted">{a.status}</Badge>
                </td>
                <td className="max-w-xs py-2 pr-3">
                  <Link
                    href={`/dashboard/alphas/${a.id}`}
                    className="font-mono text-xs text-emerald-400 hover:underline"
                  >
                    {a.expression.slice(0, 80)}
                    {a.expression.length > 80 ? "…" : ""}
                  </Link>
                </td>
                <td className="py-2 pr-3">
                  <ChecksCell checks={a.checks} />
                </td>
                <td className="py-2 pr-3 font-mono text-[11px] text-slate-400">
                  {a.metrics
                    ? Object.entries(a.metrics)
                        .slice(0, 4)
                        .map(([k, v]) => `${k}=${v}`)
                        .join(" · ") || "—"
                    : "—"}
                </td>
                <td className="py-2 font-mono text-[10px] text-slate-600">
                  {a.brainAlphaId ?? a.id.slice(0, 8)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!alphas.length && (
          <p className="py-6 text-center text-sm text-slate-500">
            No alphas stored yet. Start a pipeline or inject expressions.
          </p>
        )}
      </div>
      <div className="mt-3">
        <Button asChild size="sm" variant="secondary">
          <Link href="/dashboard/pipeline">Go to pipeline</Link>
        </Button>
      </div>
    </Panel>
  );
}
