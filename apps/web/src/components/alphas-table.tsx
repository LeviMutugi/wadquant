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

function ChecksCell({ checks }: { checks: Record<string, unknown> | null }) {
  if (!checks || Object.keys(checks).length === 0) {
    return <span className="text-slate-600">—</span>;
  }

  const entries = Object.entries(checks);
  return (
    <div className="flex flex-wrap gap-1 max-w-md">
      {entries.map(([k, v]) => {
        let pass = false;
        let fail = false;
        let info = "";
        let tooltip = "";

        if (v === true || v === "PASS" || v === "pass") {
          pass = true;
        } else if (v === false || v === "FAIL" || v === "fail") {
          fail = true;
        } else if (typeof v === "object" && v !== null) {
          const obj = v as Record<string, unknown>;
          const result = String(obj.result ?? "").toUpperCase();
          if (result === "PASS" || result === "WARNING") pass = true;
          if (result === "FAIL" || result === "ERROR") fail = true;

          const val = obj.value;
          const limit = obj.limit;

          if (val !== undefined && val !== null) {
            if (typeof val === "number") {
              info = ` (${val.toFixed(2)}${limit !== undefined && limit !== null ? `/${Number(limit).toFixed(2)}` : ""})`;
            } else if (Array.isArray(val)) {
              info = ` (${val.length})`;
              tooltip = `Values: ${val.join(", ")}`;
            } else if (typeof val === "object") {
              info = ` (...)`;
              tooltip = JSON.stringify(val);
            } else {
              info = ` (${String(val)})`;
            }
          }
        }

        return (
          <Badge
            key={k}
            variant={pass ? "pass" : fail ? "fail" : "muted"}
            className="text-[9px] font-mono cursor-help"
            title={tooltip || `${k}: ${JSON.stringify(v)}`}
          >
            {k.replace(/_/g, " ")}: {pass ? "PASS" : fail ? "FAIL" : "UNKNOWN"}{info}
          </Badge>
        );
      })}
    </div>
  );
}

function MetricsCell({ metrics }: { metrics: Record<string, unknown> | null }) {
  if (!metrics || Object.keys(metrics).length === 0) {
    return <span className="text-slate-600">—</span>;
  }
  return (
    <div className="flex flex-wrap gap-1 max-w-sm">
      {Object.entries(metrics).map(([k, v]) => {
        const val = typeof v === "number" ? v.toFixed(3) : String(v);
        return (
          <span key={k} className="inline-flex items-center gap-1 text-[10px] font-mono bg-slate-900 border border-slate-800/80 px-1.5 py-0.5 rounded text-slate-300">
            <span className="text-slate-500 uppercase text-[8px] tracking-wider">{k}</span>
            <span className="font-semibold">{val}</span>
          </span>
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
                <td className="py-2 pr-3">
                  <MetricsCell metrics={a.metrics} />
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
