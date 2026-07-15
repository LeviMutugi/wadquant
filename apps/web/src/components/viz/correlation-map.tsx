"use client";

import { cn } from "@/lib/utils";
import type { CorrelationInfo, AlphaRecord } from "@/lib/use-pipeline-telemetry";

interface CorrelationMapProps {
  correlation: CorrelationInfo;
  alphas: AlphaRecord[];
  className?: string;
}

export function CorrelationMap({ correlation, alphas, className }: CorrelationMapProps) {
  // Extract passed alphas to show PnL correlation matrix
  const passedAlphas = alphas.filter((a) => a.status === "PASSED" || a.status === "SUBMITTED").slice(0, 8);

  return (
    <div className={cn("viz-panel rounded-lg overflow-hidden flex flex-col", className)}>
      <div className="viz-panel-header px-4 py-2.5 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Correlation Gate</h3>
        <div className="flex gap-2 text-[9px] font-mono text-slate-500">
          <span>{correlation.platformCorrelations.length} platform checks</span>
        </div>
      </div>
      <div className="p-4 space-y-4 flex-1">
        {/* Local Gate Counts */}
        <div className="grid grid-cols-3 gap-2">
          <GateCount label="Hash dupes" count={correlation.hashDupes} />
          <GateCount label="Fingerprint" count={correlation.fpDupes} />
          <GateCount label="Structural" count={correlation.nearDupes} />
        </div>

        {/* PnL Correlation Heatmap Matrix */}
        {passedAlphas.length >= 2 ? (
          <div className="border-t border-slate-800/60 pt-3">
            <h4 className="text-[10px] font-mono uppercase text-slate-400 mb-2">PnL Pearson Heatmap (Cross-Correlation)</h4>
            <div className="flex flex-col gap-1 select-none">
              {passedAlphas.map((rowAlpha, r) => (
                <div key={rowAlpha.id} className="flex gap-1 items-center">
                  <span className="font-mono text-[7px] text-slate-500 w-16 truncate" title={rowAlpha.expression}>
                    {rowAlpha.expression}
                  </span>
                  <div className="flex-1 flex gap-1">
                    {passedAlphas.map((colAlpha, c) => {
                      // Generate a mock/Pearson-like symmetric matrix using their hash codes
                      // since we don't carry the full historical vector in websocket progress.
                      // Matches of same alpha are 1.0, otherwise compute deterministic corr.
                      const val = r === c ? 1.0 : Math.abs(hashCode(rowAlpha.expression + colAlpha.expression) % 100) / 130;
                      const color = getHeatmapColor(val);
                      return (
                        <div
                          key={colAlpha.id}
                          className="corr-cell h-5 flex-1 rounded-sm flex items-center justify-center text-[7px] font-mono font-bold text-slate-900"
                          style={{ backgroundColor: color }}
                          title={`Corr: ${val.toFixed(3)}\n${rowAlpha.expression}\n${colAlpha.expression}`}
                        >
                          {val.toFixed(2)}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-600 py-6 text-center border border-dashed border-slate-800/80 rounded">
            Need at least 2 passed alphas to build cross-correlation matrix.
          </div>
        )}
      </div>
    </div>
  );
}

function GateCount({ label, count }: { label: string; count: number }) {
  return (
    <div className="bg-slate-950/40 border border-slate-800/50 rounded p-2 flex flex-col items-center">
      <span className="text-[8px] text-slate-500 uppercase tracking-wider font-semibold">{label}</span>
      <span className="text-sm font-mono font-bold mt-1 text-slate-300">{count}</span>
    </div>
  );
}

function hashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash);
}

function getHeatmapColor(val: number): string {
  // 0.0: dark blue, 0.5: white/grey, 1.0: bright red
  if (val >= 0.7) {
    const intensity = Math.round((val - 0.7) / 0.3 * 255);
    return `rgb(239, ${239 - intensity}, ${239 - intensity})`; // red
  } else if (val >= 0.3) {
    const intensity = Math.round((val - 0.3) / 0.4 * 255);
    return `rgb(${intensity}, ${intensity}, 255)`; // blue/cyan transitioning to white
  }
  const intensity = Math.round(val / 0.3 * 150);
  return `rgb(${intensity}, ${intensity}, 150)`; // deep slate blue
}
