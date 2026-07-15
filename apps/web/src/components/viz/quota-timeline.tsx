"use client";

import { cn } from "@/lib/utils";
import type { QuotaPoint } from "@/lib/use-pipeline-telemetry";
import { Sparkline } from "@/components/viz/sparkline";

interface QuotaTimelineProps {
  timeline: QuotaPoint[];
  className?: string;
}

export function QuotaTimeline({ timeline, className }: QuotaTimelineProps) {
  const current = timeline[0]; // descending order
  const values = timeline.map((t) => t.remaining).reverse();

  return (
    <div className={cn("viz-panel rounded-lg overflow-hidden flex flex-col", className)}>
      <div className="viz-panel-header px-4 py-2.5 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Quota & Pacing</h3>
        {current && (
          <span className="font-mono text-[10px] text-emerald-400">
            {current.remaining.toLocaleString()} remaining
          </span>
        )}
      </div>
      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
        {/* Pacing Info */}
        <div className="text-[10px] text-slate-400 space-y-1.5 font-mono">
          <div className="flex justify-between">
            <span>Strategy:</span>
            <span className="text-emerald-400">Paced to limit−1</span>
          </div>
          {current?.limit && (
            <div className="flex justify-between">
              <span>Account Limit:</span>
              <span className="text-slate-300">{current.limit.toLocaleString()} / day</span>
            </div>
          )}
        </div>

        {/* Timeline Chart */}
        {values.length > 1 ? (
          <div className="pt-2 flex flex-col gap-1">
            <span className="text-[8px] uppercase tracking-wider text-slate-500 font-semibold font-mono">Quota Depletion Path</span>
            <div className="h-12 border border-slate-800 bg-slate-950/40 rounded flex items-center justify-center overflow-hidden">
              <Sparkline data={values} width={260} height={40} color="#06b6d4" strokeWidth={1.5} />
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-600 py-4 text-center border border-dashed border-slate-800/80 rounded">
            Waiting for rate limit telemetry snapshots…
          </div>
        )}
      </div>
    </div>
  );
}
