"use client";

import { useEffect, useState } from "react";
import { Panel } from "@/components/ui/panel";
import { InfoTip } from "@/components/ui/info-tip";

type Snapshot = {
  remaining: number;
  limit: number | null;
  resetAt: string | null;
  createdAt: string;
  brainAccount?: { email: string; label: string | null };
} | null;

export function QuotaGauge() {
  const [snapshot, setSnapshot] = useState<Snapshot>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    async function load() {
      const res = await fetch("/api/quota");
      if (res.ok) {
        const data = await res.json();
        setSnapshot(data.snapshot);
        setNote(data.pacingNote ?? "");
      }
    }
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, []);

  const remaining = snapshot?.remaining ?? null;
  const limit = snapshot?.limit ?? 5000;
  const pct =
    remaining == null ? 0 : Math.max(0, Math.min(100, (remaining / limit) * 100));
  const low = remaining != null && remaining < 1000;

  return (
    <div className="space-y-6">
      <Panel title="Simulation quota" description={note || "Simulations paced to limit-1"}>
        <div
          className="flex flex-col items-center gap-6 py-6 sm:flex-row sm:items-end sm:justify-center sm:gap-12"
          data-tour="quota-gauge"
        >
          <div className="relative h-40 w-40">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="#1e293b"
                strokeWidth="10"
              />
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke={low ? "#f59e0b" : "#34d399"}
                strokeWidth="10"
                strokeDasharray={`${(pct / 100) * 326.7} 326.7`}
                strokeLinecap="butt"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <div className="font-mono text-3xl text-slate-50">
                {remaining ?? "—"}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                remaining
              </div>
            </div>
          </div>
          <div className="space-y-2 text-sm text-slate-400" data-tour="quota-details">
            <div className="flex items-center gap-1.5">
              Limit:{" "}
              <span className="font-mono text-slate-200">{limit}</span>
              <InfoTip>
                Your daily BRAIN simulation limit. Resets at midnight UTC. The pipeline always reserves 1 simulation.
              </InfoTip>
            </div>
            <div>
              Account:{" "}
              <span className="font-mono text-slate-200">
                {snapshot?.brainAccount?.email ?? "—"}
              </span>
            </div>
            <div>
              Updated:{" "}
              <span className="font-mono text-xs">
                {snapshot?.createdAt
                  ? new Date(snapshot.createdAt).toLocaleString()
                  : "no snapshot yet"}
              </span>
            </div>
            {low && (
              <div className="text-amber-400">
                Low quota (&lt;1000). Pipeline should pace or pause until daily reset.
              </div>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
