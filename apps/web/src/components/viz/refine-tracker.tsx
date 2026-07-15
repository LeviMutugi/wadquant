"use client";

import { cn } from "@/lib/utils";
import type { RefineTrackInfo } from "@/lib/use-pipeline-telemetry";
import { BudgetMeter } from "@/components/viz/micro-gauge";
import { Sparkline } from "@/components/viz/sparkline";

interface RefineTrackerProps {
  tracks: RefineTrackInfo[];
  className?: string;
}

export function RefineTracker({ tracks, className }: RefineTrackerProps) {
  const activeTracks = tracks.filter((t) => !t.abandoned);
  const abandonedTracks = tracks.filter((t) => t.abandoned);

  return (
    <div className={cn("viz-panel rounded-lg overflow-hidden flex flex-col", className)}>
      <div className="viz-panel-header px-4 py-2.5 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Refinement Tracker</h3>
        <div className="flex gap-2 font-mono text-[9px]">
          <span className="text-emerald-400">{activeTracks.length} active</span>
          <span className="text-slate-500">|</span>
          <span className="text-red-400">{abandonedTracks.length} abandoned</span>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto max-h-[300px] divide-y divide-slate-800/40">
        {tracks.length === 0 ? (
          <div className="flex items-center justify-center py-8 text-xs text-slate-600">
            No active refinement lineages.
          </div>
        ) : (
          tracks.map((track) => (
            <div key={track.id} className="p-3 space-y-2">
              <div className="flex items-start justify-between gap-4">
                <span
                  className={cn(
                    "font-mono text-[10px] truncate max-w-xs block",
                    track.abandoned ? "text-slate-500 line-through" : "text-emerald-400"
                  )}
                  title={track.expression}
                >
                  {track.expression}
                </span>
                {track.abandoned && track.abandonReason && (
                  <span className="text-[8px] uppercase tracking-wider bg-red-950/30 text-red-400 border border-red-500/20 px-1 rounded">
                    {track.abandonReason.replace(/_/g, " ")}
                  </span>
                )}
              </div>

              {/* Budgets and Distance History */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex gap-4">
                  <BudgetMeter used={track.syntaxBudgetUsed} total={track.syntaxBudgetTotal} label="SYNTAX" color="#f97316" />
                  <BudgetMeter used={track.metricBudgetUsed} total={track.metricBudgetTotal} label="METRICS" color="#3b82f6" />
                </div>
                {track.distanceHistory.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-[8px] uppercase text-slate-500 font-mono">Distance:</span>
                    <Sparkline data={track.distanceHistory} width={48} height={14} color={track.abandoned ? "#ef4444" : "#34d399"} strokeWidth={1} showDot={false} />
                    <span className="text-[9px] font-mono font-bold text-slate-400">
                      {track.distanceHistory[track.distanceHistory.length - 1].toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
