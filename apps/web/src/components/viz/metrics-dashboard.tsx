"use client";

import { cn } from "@/lib/utils";
import type { PipelineMetrics } from "@/lib/use-pipeline-telemetry";
import { AnimatedCounter } from "@/components/viz/animated-counter";
import { Sparkline } from "@/components/viz/sparkline";
import { ArcGauge } from "@/components/viz/micro-gauge";

/* ── KPI Card ───────────────────────────────────────────────── */

interface KPICardProps {
  label: string;
  value: number;
  color: string;
  sparkData?: number[];
  suffix?: string;
  format?: "number" | "percent" | "compact";
}

function KPICard({ label, value, color, sparkData, suffix, format }: KPICardProps) {
  return (
    <div className="kpi-card rounded-lg px-3 py-2.5 flex items-center justify-between gap-2">
      <div className="flex flex-col">
        <span className="text-[8px] uppercase tracking-wider text-slate-500 font-semibold">{label}</span>
        <span className="text-lg font-bold" style={{ color }}>
          <AnimatedCounter value={value} format={format} suffix={suffix} />
        </span>
      </div>
      {sparkData && sparkData.length > 1 && (
        <Sparkline data={sparkData} width={64} height={24} color={color} strokeWidth={1.2} showDot={false} />
      )}
    </div>
  );
}

/* ── Donut Chart ────────────────────────────────────────────── */

interface DonutProps {
  segments: { label: string; value: number; color: string }[];
  size?: number;
  thickness?: number;
}

function DonutChart({ segments, size = 80, thickness = 12 }: DonutProps) {
  const total = segments.reduce((s, seg) => s + seg.value, 0);
  if (total === 0) {
    return (
      <div className="flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle cx={size / 2} cy={size / 2} r={(size - thickness) / 2} fill="none" stroke="#1e293b" strokeWidth={thickness} />
        </svg>
      </div>
    );
  }

  const r = (size - thickness) / 2;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1e293b" strokeWidth={thickness} />
      {segments.map((seg) => {
        const pct = seg.value / total;
        const dash = pct * circumference;
        const gap = circumference - dash;
        const el = (
          <circle
            key={seg.label}
            cx={size / 2} cy={size / 2} r={r}
            fill="none" stroke={seg.color} strokeWidth={thickness}
            strokeDasharray={`${dash} ${gap}`}
            strokeDashoffset={-offset}
            strokeLinecap="round"
            className="donut-segment"
          />
        );
        offset += dash;
        return el;
      })}
    </svg>
  );
}

/* ── Horizontal Bar Chart ───────────────────────────────────── */

interface BarChartProps {
  items: { label: string; value: number; color: string }[];
  maxValue?: number;
}

function HorizontalBars({ items, maxValue }: BarChartProps) {
  const max = maxValue ?? Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="space-y-1.5">
      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-2">
          <span className="text-[8px] font-mono text-slate-500 w-[100px] truncate uppercase tracking-wider">{item.label.replace(/_/g, " ")}</span>
          <div className="flex-1 h-3 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500 ease-out"
              style={{ width: `${(item.value / max) * 100}%`, backgroundColor: item.color }}
            />
          </div>
          <span className="text-[9px] font-mono text-slate-400 w-6 text-right">{item.value}</span>
        </div>
      ))}
    </div>
  );
}

/* ── Main Metrics Dashboard ─────────────────────────────────── */

interface MetricsDashboardProps {
  metrics: PipelineMetrics;
  checkFailDistribution: Record<string, number>;
  generation: {
    templateCount: number;
    llmCount: number;
    mutationCount: number;
    randomCount: number;
    injectCount: number;
    refineCount: number;
  };
  metricsHistory: { simulated: number; passed: number; submitted: number; passRate: number }[];
  sharpeValues: number[];
  fitnessValues: number[];
  turnoverValues: number[];
  className?: string;
}

const CHECK_COLORS: Record<string, string> = {
  LOW_SHARPE: "#ef4444",
  LOW_FITNESS: "#f97316",
  HIGH_TURNOVER: "#fbbf24",
  LOW_SUB_UNIVERSE_SHARPE: "#a855f7",
  CONCENTRATED_WEIGHT: "#ec4899",
  SELF_CORRELATION: "#3b82f6",
  PROD_CORRELATION: "#06b6d4",
};

export function MetricsDashboard({
  metrics,
  checkFailDistribution,
  generation,
  metricsHistory,
  sharpeValues,
  fitnessValues,
  turnoverValues,
  className,
}: MetricsDashboardProps) {
  const simHistory = metricsHistory.map((h) => h.simulated);
  const passHistory = metricsHistory.map((h) => h.passed);
  const submitHistory = metricsHistory.map((h) => h.submitted);

  // Source segments for donut
  const sourceSegments = [
    { label: "Template", value: generation.templateCount, color: "#3b82f6" },
    { label: "LLM", value: generation.llmCount, color: "#a855f7" },
    { label: "Mutation", value: generation.mutationCount, color: "#fbbf24" },
    { label: "Random", value: generation.randomCount, color: "#64748b" },
    { label: "Inject", value: generation.injectCount, color: "#34d399" },
    { label: "Refine", value: generation.refineCount, color: "#22d3ee" },
  ].filter((s) => s.value > 0);

  // Check fail bars
  const checkItems = Object.entries(checkFailDistribution)
    .sort(([, a], [, b]) => b - a)
    .map(([name, count]) => ({
      label: name,
      value: count,
      color: CHECK_COLORS[name] ?? "#64748b",
    }));

  return (
    <div className={cn("space-y-4", className)}>
      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
        <KPICard label="Generated" value={metrics.candidatesGenerated} color="#94a3b8" sparkData={simHistory} />
        <KPICard label="Simulated" value={metrics.simulated} color="#38bdf8" sparkData={simHistory} />
        <KPICard label="Passed" value={metrics.passed} color="#34d399" sparkData={passHistory} />
        <KPICard label="Failed" value={metrics.failed} color="#ef4444" />
        <KPICard label="Submitted" value={metrics.submitted} color="#22d3ee" sparkData={submitHistory} />
        <KPICard label="Pass Rate" value={metrics.passRate} color="#34d399" suffix="%" format="percent" />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Pass Rate Gauge */}
        <div className="viz-panel rounded-lg p-4 flex flex-col items-center">
          <h4 className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold mb-3 self-start">Pass Rate</h4>
          <ArcGauge value={metrics.passRate / 100} size={72} thickness={6} label={`${metrics.passRate.toFixed(0)}%`} />
          <div className="mt-2 flex gap-3 text-[9px] text-slate-500">
            <span>{metrics.passed} passed</span>
            <span>of {metrics.simulated}</span>
          </div>
        </div>

        {/* Source Distribution Donut */}
        <div className="viz-panel rounded-lg p-4">
          <h4 className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold mb-3">Generation Source</h4>
          <div className="flex items-center gap-4">
            <DonutChart segments={sourceSegments} size={72} thickness={10} />
            <div className="flex flex-col gap-1">
              {sourceSegments.map((seg) => (
                <div key={seg.label} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: seg.color }} />
                  <span className="text-[9px] text-slate-400">{seg.label}</span>
                  <span className="text-[9px] font-mono text-slate-500">{seg.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Check Failure Distribution */}
        <div className="viz-panel rounded-lg p-4">
          <h4 className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold mb-3">Check Failures</h4>
          {checkItems.length > 0 ? (
            <HorizontalBars items={checkItems} />
          ) : (
            <div className="text-xs text-slate-600 py-4 text-center">No failures recorded</div>
          )}
        </div>
      </div>

      {/* Metric Distributions */}
      {(sharpeValues.length > 0 || fitnessValues.length > 0 || turnoverValues.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {sharpeValues.length > 0 && (
            <div className="viz-panel rounded-lg p-4">
              <h4 className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Sharpe Distribution</h4>
              <Sparkline data={sharpeValues} width={200} height={40} color="#34d399" showMinMax />
              <div className="flex justify-between mt-1 text-[8px] font-mono text-slate-500">
                <span>min {Math.min(...sharpeValues).toFixed(2)}</span>
                <span>max {Math.max(...sharpeValues).toFixed(2)}</span>
              </div>
            </div>
          )}
          {fitnessValues.length > 0 && (
            <div className="viz-panel rounded-lg p-4">
              <h4 className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Fitness Distribution</h4>
              <Sparkline data={fitnessValues} width={200} height={40} color="#38bdf8" showMinMax />
              <div className="flex justify-between mt-1 text-[8px] font-mono text-slate-500">
                <span>min {Math.min(...fitnessValues).toFixed(2)}</span>
                <span>max {Math.max(...fitnessValues).toFixed(2)}</span>
              </div>
            </div>
          )}
          {turnoverValues.length > 0 && (
            <div className="viz-panel rounded-lg p-4">
              <h4 className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Turnover Distribution</h4>
              <Sparkline data={turnoverValues} width={200} height={40} color="#fbbf24" showMinMax />
              <div className="flex justify-between mt-1 text-[8px] font-mono text-slate-500">
                <span>min {Math.min(...turnoverValues).toFixed(2)}</span>
                <span>max {Math.max(...turnoverValues).toFixed(2)}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
