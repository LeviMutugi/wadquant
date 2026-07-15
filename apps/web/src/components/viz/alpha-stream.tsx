"use client";

import { useRef, useEffect } from "react";
import { cn } from "@/lib/utils";
import type { AlphaRecord } from "@/lib/use-pipeline-telemetry";
import { StatusDot, BarGauge } from "@/components/viz/micro-gauge";
import { Badge } from "@/components/ui/badge";

const SOURCE_COLORS: Record<string, { bg: string; text: string }> = {
  template: { bg: "bg-blue-500/15", text: "text-blue-400" },
  llm: { bg: "bg-purple-500/15", text: "text-purple-400" },
  mutation: { bg: "bg-amber-500/15", text: "text-amber-400" },
  refine: { bg: "bg-cyan-500/15", text: "text-cyan-400" },
  inject: { bg: "bg-emerald-500/15", text: "text-emerald-400" },
  random: { bg: "bg-slate-500/15", text: "text-slate-400" },
};

const STATUS_MAP: Record<string, "pass" | "fail" | "warning" | "error" | "pending" | "active"> = {
  PASSED: "pass",
  SUBMITTED: "pass",
  FAILED: "fail",
  ERROR: "error",
  SIMULATING: "active",
  DRAFT: "pending",
  QUEUED: "pending",
  SUBMIT_QUEUED: "active",
  REJECTED: "fail",
};

interface AlphaStreamProps {
  alphas: AlphaRecord[];
  maxVisible?: number;
  className?: string;
}

export function AlphaStream({ alphas, maxVisible = 50, className }: AlphaStreamProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevCountRef = useRef(0);

  useEffect(() => {
    if (alphas.length > prevCountRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    prevCountRef.current = alphas.length;
  }, [alphas.length]);

  const visible = alphas.slice(0, maxVisible);

  return (
    <div className={cn("viz-panel rounded-lg overflow-hidden flex flex-col", className)}>
      <div className="viz-panel-header px-4 py-2.5 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Alpha Stream</h3>
        <span className="font-mono text-[10px] text-slate-500">{alphas.length} total</span>
      </div>
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto max-h-[480px] divide-y divide-slate-800/40"
      >
        {visible.length === 0 ? (
          <div className="flex items-center justify-center py-12 text-xs text-slate-600">
            No alphas yet — waiting for generation…
          </div>
        ) : (
          visible.map((alpha, idx) => (
            <AlphaCard key={alpha.id} alpha={alpha} isNew={idx === 0 && alphas.length > 1} />
          ))
        )}
      </div>
    </div>
  );
}

function AlphaCard({ alpha, isNew }: { alpha: AlphaRecord; isNew: boolean }) {
  const statusKey = STATUS_MAP[alpha.status] ?? "pending";
  const sourceStyle = SOURCE_COLORS[alpha.source ?? "template"] ?? SOURCE_COLORS.template;
  const passClass = alpha.status === "PASSED" || alpha.status === "SUBMITTED" ? "alpha-card-pass" : "";
  const failClass = alpha.status === "FAILED" || alpha.status === "ERROR" ? "alpha-card-fail" : "";

  // Extract check results
  const checkEntries = alpha.checks ? Object.entries(alpha.checks) : [];

  return (
    <div className={cn("px-4 py-3", isNew && "alpha-card-enter", passClass, failClass)}>
      {/* Header: source + status */}
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2">
          <span className={cn("rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider", sourceStyle.bg, sourceStyle.text)}>
            {alpha.source ?? "TEMPLATE"}
          </span>
          <StatusDot status={statusKey} size={6} pulse={statusKey === "active"} />
          <Badge
            variant={statusKey === "pass" ? "pass" : statusKey === "fail" || statusKey === "error" ? "fail" : "muted"}
            className="text-[9px] h-4 px-1.5"
          >
            {alpha.status}
          </Badge>
        </div>
        {alpha.brainAlphaId && (
          <span className="font-mono text-[9px] text-slate-600">{alpha.brainAlphaId.slice(0, 12)}</span>
        )}
      </div>

      {/* Expression */}
      <div className="font-mono text-[11px] text-emerald-400/90 leading-relaxed truncate mb-2" title={alpha.expression}>
        {alpha.expression}
      </div>

      {/* Metrics row */}
      {alpha.metrics && (
        <div className="flex items-center gap-4 mb-1.5">
          {alpha.metrics.sharpe != null && (
            <MetricPill label="Sharpe" value={Number(alpha.metrics.sharpe).toFixed(2)} good={Number(alpha.metrics.sharpe) >= 1.25} />
          )}
          {alpha.metrics.fitness != null && (
            <MetricPill label="Fitness" value={Number(alpha.metrics.fitness).toFixed(2)} good={Number(alpha.metrics.fitness) >= 1.0} />
          )}
          {alpha.metrics.turnover != null && (
            <MetricPill label="Turnover" value={Number(alpha.metrics.turnover).toFixed(2)} good={Number(alpha.metrics.turnover) <= 0.7} />
          )}
        </div>
      )}

      {/* Check dots */}
      {checkEntries.length > 0 && (
        <div className="flex items-center gap-1 flex-wrap">
          {checkEntries.slice(0, 8).map(([name, check]) => {
            const result = typeof check === "object" && check ? (check as Record<string, unknown>).result : check;
            const isPass = result === "PASS" || result === "WARNING";
            const isFail = result === "FAIL";
            const value = typeof check === "object" && check ? (check as Record<string, unknown>).value as number | undefined : undefined;
            const limit = typeof check === "object" && check ? (check as Record<string, unknown>).limit as number | undefined : undefined;
            return (
              <div key={name} className="flex items-center gap-1" title={`${name}: ${result} (${value ?? "?"}/${limit ?? "?"})`}>
                <StatusDot status={isPass ? "pass" : isFail ? "fail" : "pending"} size={5} />
                <span className="text-[8px] text-slate-500 font-mono">{name.replace(/_/g, " ").toLowerCase()}</span>
                {isFail && value != null && limit != null && (
                  <BarGauge value={value} limit={limit} width={40} height={3} direction={name.startsWith("HIGH") || name.startsWith("CONCENTRATED") ? "max" : "min"} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MetricPill({ label, value, good }: { label: string; value: string; good: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="text-[8px] uppercase tracking-wider text-slate-500">{label}</span>
      <span className={cn("font-mono text-[10px] font-semibold", good ? "text-emerald-400" : "text-red-400")}>
        {value}
      </span>
    </span>
  );
}
