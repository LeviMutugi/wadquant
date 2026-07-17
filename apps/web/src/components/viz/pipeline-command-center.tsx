"use client";

import { usePipelineTelemetry } from "@/lib/use-pipeline-telemetry";
import { StageFlow } from "@/components/viz/stage-flow";
import { AlphaStream } from "@/components/viz/alpha-stream";
import { MetricsDashboard } from "@/components/viz/metrics-dashboard";
import { GenerationEngine } from "@/components/viz/generation-engine";
import { RefineTracker } from "@/components/viz/refine-tracker";
import { CorrelationMap } from "@/components/viz/correlation-map";
import { LLMReasoning } from "@/components/viz/llm-reasoning";
import { QuotaTimeline } from "@/components/viz/quota-timeline";
import { cn } from "@/lib/utils";

interface PipelineCommandCenterProps {
  runId: string;
  className?: string;
}

export function PipelineCommandCenter({ runId, className }: PipelineCommandCenterProps) {
  const telemetry = usePipelineTelemetry(runId);

  if (telemetry.loading && !telemetry.runStatus) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
        <span className="text-xs text-slate-500 font-mono">Initializing Telemetry Stream…</span>
      </div>
    );
  }

  if (telemetry.error) {
    return (
      <div className="border border-red-900/40 bg-red-950/15 text-red-400 px-4 py-3 text-xs font-mono rounded">
        Telemetry Stream Error: {telemetry.error}
      </div>
    );
  }

  return (
    <div className={cn("space-y-4", className)}>
      {/* Hero stage visualizer */}
      <StageFlow stages={telemetry.stages} />

      {/* Primary KPI dashboards */}
      <MetricsDashboard
        metrics={telemetry.metrics}
        checkFailDistribution={telemetry.checkFailDistribution}
        generation={telemetry.generation}
        metricsHistory={telemetry.metricsHistory}
        sharpeValues={telemetry.sharpeValues}
        fitnessValues={telemetry.fitnessValues}
        turnoverValues={telemetry.turnoverValues}
      />

      {/* Grid panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="space-y-4 lg:col-span-2">
          {/* Generation and Reasoning */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <GenerationEngine generation={telemetry.generation} llmStatus={telemetry.llmStatus} />
            <LLMReasoning
              llmStatus={telemetry.llmStatus}
              events={telemetry.events}
              alphas={telemetry.alphas}
              config={telemetry.config}
            />
          </div>
          {/* Refine Tracker and Quota */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <RefineTracker tracks={telemetry.refineTracks} />
            <QuotaTimeline timeline={telemetry.quotaTimeline} />
          </div>
          {/* Correlation gates */}
          <CorrelationMap correlation={telemetry.correlation} alphas={telemetry.alphas} />
        </div>

        {/* Live Alpha Stream (taking full height on large screens) */}
        <div className="lg:col-span-1">
          <AlphaStream alphas={telemetry.alphas} className="h-full min-h-[400px] lg:max-h-[640px]" />
        </div>
      </div>

      {/* Errors list if any */}
      {telemetry.metrics.errors.length > 0 && (
        <div className="border border-red-900/40 bg-red-950/15 rounded p-4 space-y-2">
          <h4 className="text-xs font-semibold text-red-400 uppercase tracking-wider">Pipeline Warnings & Exceptions</h4>
          <ul className="list-disc pl-4 text-[10px] font-mono text-red-400/80 space-y-1">
            {telemetry.metrics.errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
