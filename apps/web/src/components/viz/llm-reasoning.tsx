"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { GenerationInfo, AlphaRecord } from "@/lib/use-pipeline-telemetry";
import { Badge } from "@/components/ui/badge";

interface LLMReasoningProps {
  generation: GenerationInfo;
  alphas: AlphaRecord[];
  className?: string;
}

export function LLMReasoning({ generation, alphas, className }: LLMReasoningProps) {
  const [showPrompt, setShowPrompt] = useState(false);
  const llmAlphas = alphas.filter((a) => a.source === "llm" || a.source === "refine");

  if (!generation.llmModel) return null;

  return (
    <div className={cn("viz-panel rounded-lg overflow-hidden flex flex-col", className)}>
      <div className="viz-panel-header px-4 py-2.5 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">LLM Reasoning</h3>
        <Badge variant="muted" className="text-[9px] font-mono text-purple-400 bg-purple-500/10 border-purple-500/20">
          COPROCESSOR ON
        </Badge>
      </div>
      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
        {/* Model Meta */}
        <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
          <span>Model in context:</span>
          <span className="text-emerald-400">{generation.llmModel}</span>
        </div>

        {/* Prompt Inspector */}
        <div className="border border-slate-800 rounded bg-slate-950/40 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPrompt(!showPrompt)}
            className="w-full px-3 py-2 text-left text-[10px] font-mono text-slate-400 hover:bg-slate-900/50 flex justify-between items-center"
          >
            <span>{showPrompt ? "▼ Hide Prompt Strategy" : "► View Prompt Strategy"}</span>
            <span className="text-[8px] uppercase tracking-wider text-slate-500">System / User</span>
          </button>
          {showPrompt && (
            <div className="p-3 border-t border-slate-800 text-[9px] text-slate-400 font-mono space-y-2 max-h-[150px] overflow-y-auto whitespace-pre-wrap leading-relaxed">
              <div className="font-semibold text-purple-400">System Directive:</div>
              <div>
                You are a quantitative researcher writing WorldQuant BRAIN FASTEXPR alphas.
                Return ONLY a JSON array of expression strings. No markdown.
              </div>
              <div className="font-semibold text-purple-400 mt-2">Dynamic Mutation Context:</div>
              <div>
                Propose diverse REGULAR FASTEXPR alpha expressions. Feedback from prior failures is injected to guide operator shifts.
              </div>
            </div>
          )}
        </div>

        {/* LLM Output stream */}
        <div className="flex-1 min-h-[80px] border border-dashed border-slate-800/80 rounded p-2 overflow-y-auto max-h-[140px] space-y-1.5 bg-slate-950/20">
          <div className="text-[8px] uppercase tracking-wider text-slate-500 font-semibold mb-1 font-mono">Surviving Generated Expressions</div>
          {llmAlphas.length > 0 ? (
            llmAlphas.map((alpha) => (
              <div key={alpha.id} className="flex justify-between items-center text-[10px] font-mono">
                <span className="text-emerald-400 truncate max-w-[200px]" title={alpha.expression}>
                  {alpha.expression}
                </span>
                <span className="text-[8px] text-slate-500 px-1 py-0.5 rounded bg-slate-900 border border-slate-800">
                  {alpha.status}
                </span>
              </div>
            ))
          ) : (
            <div className="text-[10px] text-slate-600 italic py-2">No LLM proposals simulated yet in this run.</div>
          )}
        </div>
      </div>
    </div>
  );
}
