"use client";

import { cn } from "@/lib/utils";
import type { GenerationInfo } from "@/lib/use-pipeline-telemetry";
import { Badge } from "@/components/ui/badge";

interface GenerationEngineProps {
  generation: GenerationInfo;
  className?: string;
}

export function GenerationEngine({ generation, className }: GenerationEngineProps) {
  const total =
    generation.templateCount +
    generation.llmCount +
    generation.mutationCount +
    generation.randomCount +
    generation.injectCount +
    generation.refineCount;

  return (
    <div className={cn("viz-panel rounded-lg overflow-hidden", className)}>
      <div className="viz-panel-header px-4 py-2.5 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Generation Engine</h3>
        <span className="font-mono text-[10px] text-slate-500">{total} candidates generated</span>
      </div>
      <div className="p-4 space-y-4">
        {/* Method breakdown */}
        <div className="grid grid-cols-2 gap-3">
          <MethodStat label="Template Grid" count={generation.templateCount} pct={total > 0 ? (generation.templateCount / total) * 100 : 0} color="bg-blue-500" />
          <MethodStat label="LLM Generator" count={generation.llmCount} pct={total > 0 ? (generation.llmCount / total) * 100 : 0} color="bg-purple-500" />
          <MethodStat label="Mutator" count={generation.mutationCount} pct={total > 0 ? (generation.mutationCount / total) * 100 : 0} color="bg-amber-500" />
          <MethodStat label="Refiner" count={generation.refineCount} pct={total > 0 ? (generation.refineCount / total) * 100 : 0} color="bg-cyan-500" />
        </div>

        {/* Active Grid Strategy */}
        <div className="border-t border-slate-800/60 pt-3">
          <h4 className="text-[10px] font-mono uppercase text-slate-400 mb-2">Deterministic Grid Coverage</h4>
          <div className="text-[10px] text-slate-400 space-y-1.5">
            <div className="flex justify-between">
              <span>Fields in rotation:</span>
              <span className="font-mono text-emerald-400">
                {generation.fieldsUsed?.length ? generation.fieldsUsed.join(", ") : "close, open, high, low, volume, vwap, returns, cap"}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Windows:</span>
              <span className="font-mono text-emerald-400">5, 10, 20, 60, 120</span>
            </div>
          </div>
        </div>

        {/* LLM Status indicator */}
        <div className="border-t border-slate-800/60 pt-3 flex items-center justify-between">
          <span className="text-[10px] text-slate-400 font-mono">LLM Coprocessor:</span>
          {generation.llmModel ? (
            <Badge variant="default" className="text-[9px] font-mono">
              {generation.llmProvider === "OPENROUTER" ? "OpenRouter" : "Custom"} · {generation.llmModel.split("/").pop()}
            </Badge>
          ) : (
            <span className="text-[9px] font-mono text-slate-500">Disabled (Templates only)</span>
          )}
        </div>
      </div>
    </div>
  );
}

function MethodStat({ label, count, pct, color }: { label: string; count: number; pct: number; color: string }) {
  return (
    <div className="bg-slate-950/40 border border-slate-800/50 rounded p-2 flex flex-col gap-1.5">
      <div className="flex justify-between items-center">
        <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider">{label}</span>
        <span className="text-[10px] font-mono font-bold text-slate-200">{count}</span>
      </div>
      <div className="h-1 w-full bg-slate-900 rounded-full overflow-hidden">
        <div className={cn("h-full rounded-full transition-all duration-500", color)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
