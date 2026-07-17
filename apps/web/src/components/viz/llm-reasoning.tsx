"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { AlphaRecord, LlmStatus, PipelineEventInfo, RunConfig } from "@/lib/use-pipeline-telemetry";
import { Badge } from "@/components/ui/badge";

interface LLMReasoningProps {
  llmStatus: LlmStatus;
  events: PipelineEventInfo[];
  alphas: AlphaRecord[];
  config: RunConfig;
  className?: string;
}

const DEFAULT_SYSTEM_PROMPT =
  "You are a senior quantitative researcher writing WorldQuant BRAIN FASTEXPR alphas. Favor composite, " +
  "multi-signal ideas over single-operator one-liners: combine 2-4 economically distinct sub-signals rather " +
  "than proposing the same shape repeatedly. Return ONLY a JSON array (plain expressions or " +
  "{strands, weights, combiner, rationale} objects). No markdown.";

const DEFAULT_USER_PROMPT =
  "Propose {n} diverse REGULAR FASTEXPR alpha ideas for region={region}. Prefer fields from: {fields}. " +
  "Aim for at least half the ideas to be multi-strand composites combining distinct signals. {feedback}";

function timeAgo(iso: string | null): string {
  if (!iso) return "never";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0 || Number.isNaN(ms)) return "just now";
  if (ms < 1000) return "just now";
  if (ms < 60_000) return `${Math.round(ms / 1000)}s ago`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m ago`;
  return `${Math.round(ms / 3_600_000)}h ago`;
}

function StatusBadge({ status }: { status: LlmStatus }) {
  const mode = status.mode;
  const usesLlm = mode === "LLM" || mode === "HYBRID" || (mode == null && status.totalCalls > 0);

  if (!usesLlm && status.totalCalls === 0) {
    return (
      <Badge variant="muted" className="text-[9px] font-mono">
        NOT USED THIS RUN
      </Badge>
    );
  }
  if (status.paused) {
    return (
      <Badge variant="fail" className="text-[9px] font-mono animate-pulse">
        PAUSED — LLM UNAVAILABLE
      </Badge>
    );
  }
  if (status.totalCalls === 0) {
    return (
      <Badge variant="warn" className="text-[9px] font-mono animate-pulse">
        WAITING FOR FIRST CALL
      </Badge>
    );
  }
  if (status.degraded) {
    return (
      <Badge variant="warn" className="text-[9px] font-mono">
        DEGRADED — FELL BACK TO TEMPLATES
      </Badge>
    );
  }
  if (status.lastOk === false) {
    return (
      <Badge variant="fail" className="text-[9px] font-mono">
        LAST CALL FAILED
      </Badge>
    );
  }
  return (
    <Badge variant="pass" className="text-[9px] font-mono">
      ACTIVE · {status.totalOk}/{status.totalCalls} OK
    </Badge>
  );
}

export function LLMReasoning({ llmStatus, events, alphas, config, className }: LLMReasoningProps) {
  const [showPrompt, setShowPrompt] = useState(false);
  const llmAlphas = alphas.filter((a) => a.source === "llm" || a.source === "llm_multi_strand");
  const callEvents = events.filter((e) =>
    ["llm_call", "llm_pause", "llm_fallback", "llm_degraded"].includes(e.kind)
  );

  return (
    <div className={cn("viz-panel rounded-lg overflow-hidden flex flex-col", className)}>
      <div className="viz-panel-header px-4 py-2.5 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">LLM Activity</h3>
        <StatusBadge status={llmStatus} />
      </div>
      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
        {/* Live call stats — the actual answer to "is it running" */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px] text-slate-400 font-mono">
          <span>Model:</span>
          <span className="text-emerald-400 text-right truncate">{llmStatus.lastModel ?? config.llmModel ?? "—"}</span>
          <span>Calls this run:</span>
          <span className="text-slate-200 text-right">{llmStatus.totalCalls}</span>
          <span>Last call:</span>
          <span className="text-slate-200 text-right">{timeAgo(llmStatus.lastCallAt)}</span>
          <span>Last latency:</span>
          <span className="text-slate-200 text-right">
            {llmStatus.lastLatencyMs != null ? `${Math.round(llmStatus.lastLatencyMs)}ms` : "—"}
          </span>
          {llmStatus.lastError && (
            <>
              <span className="text-red-400">Last error:</span>
              <span className="text-red-400 text-right truncate" title={llmStatus.lastError}>
                {llmStatus.lastError}
              </span>
            </>
          )}
        </div>

        {/* Prompt Inspector — the prompt actually configured for this run */}
        <div className="border border-slate-800 rounded bg-slate-950/40 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPrompt(!showPrompt)}
            className="w-full px-3 py-2 text-left text-[10px] font-mono text-slate-400 hover:bg-slate-900/50 flex justify-between items-center"
          >
            <span>{showPrompt ? "▼ Hide Configured Prompt" : "► View Configured Prompt"}</span>
            <span className="text-[8px] uppercase tracking-wider text-slate-500">System / User</span>
          </button>
          {showPrompt && (
            <div className="p-3 border-t border-slate-800 text-[9px] text-slate-400 font-mono space-y-2 max-h-[150px] overflow-y-auto whitespace-pre-wrap leading-relaxed">
              <div className="font-semibold text-purple-400">System Prompt:</div>
              <div>{config.systemPrompt || DEFAULT_SYSTEM_PROMPT}</div>
              <div className="font-semibold text-purple-400 mt-2">User Prompt Template:</div>
              <div>{config.userPromptTemplate || DEFAULT_USER_PROMPT}</div>
            </div>
          )}
        </div>

        {/* Call-by-call log — real events, not a static stream */}
        <div className="flex-1 min-h-[90px] border border-dashed border-slate-800/80 rounded p-2 overflow-y-auto max-h-[160px] space-y-1 bg-slate-950/20">
          <div className="text-[8px] uppercase tracking-wider text-slate-500 font-semibold mb-1 font-mono">
            Call Log
          </div>
          {callEvents.length > 0 ? (
            callEvents.map((e) => {
              const meta = (e.meta ?? {}) as Record<string, unknown>;
              const ok = meta.ok as boolean | undefined;
              return (
                <div key={e.id} className="flex justify-between items-center text-[10px] font-mono gap-2">
                  <span
                    className={cn(
                      "truncate",
                      e.kind === "llm_call" ? (ok ? "text-emerald-400" : "text-red-400") : "text-amber-400"
                    )}
                    title={e.message ?? undefined}
                  >
                    {e.kind === "llm_call"
                      ? `requested ${meta.requested ?? "?"} → accepted ${meta.accepted ?? 0}${
                          meta.multiStrandCount ? ` (${meta.multiStrandCount} multi-strand)` : ""
                        }`
                      : e.message ?? e.kind}
                  </span>
                  <span className="text-[8px] text-slate-500 px-1 py-0.5 rounded bg-slate-900 border border-slate-800 shrink-0">
                    {timeAgo(e.createdAt)}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="text-[10px] text-slate-600 italic py-2">No LLM calls logged yet for this run.</div>
          )}
        </div>

        {/* Surviving expressions */}
        <div className="border-t border-slate-800/60 pt-2">
          <div className="text-[8px] uppercase tracking-wider text-slate-500 font-semibold mb-1.5 font-mono">
            LLM-Sourced Alphas Simulated ({llmAlphas.length})
          </div>
          <div className="space-y-1 max-h-[100px] overflow-y-auto">
            {llmAlphas.length > 0 ? (
              llmAlphas.map((alpha) => (
                <div key={alpha.id} className="flex justify-between items-center text-[10px] font-mono gap-2">
                  <span className="text-emerald-400 truncate" title={alpha.expression}>
                    {alpha.source === "llm_multi_strand" ? "⛓ " : ""}
                    {alpha.expression}
                  </span>
                  <span className="text-[8px] text-slate-500 px-1 py-0.5 rounded bg-slate-900 border border-slate-800 shrink-0">
                    {alpha.status}
                  </span>
                </div>
              ))
            ) : (
              <div className="text-[10px] text-slate-600 italic py-1">None simulated yet in this run.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
