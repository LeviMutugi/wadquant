"use client";

import { cn } from "@/lib/utils";
import type { StageInfo } from "@/lib/use-pipeline-telemetry";

const STAGE_COLORS: Record<StageInfo["status"], { bg: string; border: string; text: string; glow: string }> = {
  pending:   { bg: "bg-slate-900/60", border: "border-slate-700/50", text: "text-slate-500", glow: "" },
  active:    { bg: "bg-emerald-950/40", border: "border-emerald-500/50", text: "text-emerald-400", glow: "stage-node-active" },
  completed: { bg: "bg-cyan-950/30", border: "border-cyan-500/30", text: "text-cyan-400", glow: "stage-node-completed" },
  error:     { bg: "bg-red-950/30", border: "border-red-500/40", text: "text-red-400", glow: "" },
  paused:    { bg: "bg-amber-950/30", border: "border-amber-500/40", text: "text-amber-400", glow: "" },
};

const STAGE_ICONS: Record<string, string> = {
  AUTH: "🔐", GENERATE: "⚡", DEDUPE: "🔄", SIMULATE: "📊",
  SCORE: "🎯", REFINE: "🔧", "CORR GATE": "📡", SUBMIT: "🚀",
};

interface StageFlowProps {
  stages: StageInfo[];
  className?: string;
}

export function StageFlow({ stages, className }: StageFlowProps) {
  if (!stages.length) {
    return (
      <div className={cn("viz-panel rounded-lg p-4", className)}>
        <div className="viz-panel-header rounded-t-lg px-4 py-2.5 -mx-4 -mt-4 mb-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Pipeline Stages</h3>
        </div>
        <div className="flex items-center justify-center py-8 text-xs text-slate-600">
          Waiting for pipeline to start…
        </div>
      </div>
    );
  }

  const activeIdx = stages.findIndex((s) => s.status === "active");

  return (
    <div className={cn("viz-panel rounded-lg overflow-hidden", className)}>
      <div className="viz-panel-header px-4 py-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Pipeline Flow</h3>
          {activeIdx >= 0 && (
            <span className="inline-flex items-center gap-1.5 text-[10px] text-emerald-400 font-mono">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              {stages[activeIdx].name}
            </span>
          )}
        </div>
      </div>
      <div className="p-4">
        {/* Horizontal flow */}
        <div className="flex items-center gap-1 overflow-x-auto pb-2">
          {stages.map((stage, i) => {
            const colors = STAGE_COLORS[stage.status];
            return (
              <div key={stage.name} className="flex items-center shrink-0">
                <div
                  className={cn(
                    "stage-node relative flex flex-col items-center justify-center rounded-lg border px-3 py-2.5 min-w-[80px]",
                    colors.bg, colors.border, colors.glow,
                  )}
                >
                  <span className="text-base">{STAGE_ICONS[stage.name] ?? "◆"}</span>
                  <span className={cn("text-[9px] font-semibold uppercase tracking-wider mt-1", colors.text)}>
                    {stage.name}
                  </span>
                  {stage.count != null && (
                    <span className="mt-0.5 text-[10px] font-mono text-slate-400">{stage.count}</span>
                  )}
                </div>
                {/* Edge connector */}
                {i < stages.length - 1 && (
                  <svg width={32} height={20} className="shrink-0 mx-0.5">
                    <defs>
                      <linearGradient id={`edge-${i}`} x1="0" y1="0.5" x2="1" y2="0.5">
                        <stop offset="0%" stopColor={stage.status === "completed" || stage.status === "active" ? "#22d3ee" : "#334155"} />
                        <stop offset="100%" stopColor={stages[i + 1]?.status === "completed" || stages[i + 1]?.status === "active" ? "#22d3ee" : "#334155"} />
                      </linearGradient>
                    </defs>
                    <line
                      x1={2} y1={10} x2={30} y2={10}
                      stroke={`url(#edge-${i})`}
                      strokeWidth={2}
                      strokeLinecap="round"
                      className={stage.status === "active" ? "stage-edge" : "stage-edge-idle"}
                    />
                    {/* Throughput label between stages */}
                    {stage.count != null && stages[i + 1]?.count != null && (
                      <text x={16} y={7} textAnchor="middle" className="fill-slate-600 text-[7px] font-mono">
                        →{stages[i + 1].count}
                      </text>
                    )}
                  </svg>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
