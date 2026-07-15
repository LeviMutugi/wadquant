"use client";

import { cn } from "@/lib/utils";

/* ── Circular Arc Gauge ─────────────────────────────────────── */

interface ArcGaugeProps {
  value: number;        // 0–1
  size?: number;
  thickness?: number;
  color?: string;
  trackColor?: string;
  label?: string;
  className?: string;
}

export function ArcGauge({
  value,
  size = 48,
  thickness = 4,
  color,
  trackColor = "#1e293b",
  label,
  className,
}: ArcGaugeProps) {
  const v = Math.max(0, Math.min(1, value));
  const resolvedColor = color ?? (v >= 0.7 ? "#34d399" : v >= 0.4 ? "#fbbf24" : "#ef4444");
  const r = (size - thickness) / 2;
  const circumference = 2 * Math.PI * r * 0.75; // 270° arc
  const offset = circumference * (1 - v);
  const center = size / 2;

  return (
    <div className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-[135deg]">
        <circle
          cx={center} cy={center} r={r}
          fill="none" stroke={trackColor} strokeWidth={thickness}
          strokeDasharray={`${circumference} ${2 * Math.PI * r}`}
          strokeLinecap="round"
        />
        <circle
          cx={center} cy={center} r={r}
          fill="none" stroke={resolvedColor} strokeWidth={thickness}
          strokeDasharray={`${circumference} ${2 * Math.PI * r}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-700 ease-out"
        />
      </svg>
      {label && (
        <span className="absolute text-[9px] font-mono font-bold" style={{ color: resolvedColor }}>
          {label}
        </span>
      )}
    </div>
  );
}

/* ── Horizontal Bar Gauge ───────────────────────────────────── */

interface BarGaugeProps {
  value: number;      // Current value
  limit: number;      // Target/limit value
  label?: string;
  width?: number;
  height?: number;
  direction?: "min" | "max"; // min = value should be >= limit; max = value should be <= limit
  className?: string;
}

export function BarGauge({
  value,
  limit,
  label,
  width = 80,
  height = 6,
  direction = "min",
  className,
}: BarGaugeProps) {
  const maxRange = Math.max(Math.abs(value), Math.abs(limit), 1) * 1.3;
  const pct = Math.min(100, Math.max(0, (Math.abs(value) / maxRange) * 100));
  const limitPct = Math.min(100, Math.max(0, (Math.abs(limit) / maxRange) * 100));

  const passed = direction === "min" ? value >= limit : value <= limit;
  const barColor = passed ? "#34d399" : "#ef4444";

  return (
    <div className={cn("inline-flex flex-col gap-0.5", className)}>
      {label && (
        <span className="text-[8px] uppercase tracking-wider text-slate-500 font-medium">
          {label}
        </span>
      )}
      <div className="relative" style={{ width, height }}>
        <div className="absolute inset-0 rounded-full bg-slate-800" />
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-all duration-500 ease-out"
          style={{ width: `${pct}%`, backgroundColor: barColor }}
        />
        {/* Limit marker */}
        <div
          className="absolute inset-y-0 w-px"
          style={{ left: `${limitPct}%`, backgroundColor: "#94a3b8" }}
        />
      </div>
    </div>
  );
}

/* ── Status Dot ─────────────────────────────────────────────── */

interface StatusDotProps {
  status: "pass" | "fail" | "warning" | "error" | "pending" | "active";
  size?: number;
  pulse?: boolean;
  className?: string;
}

const DOT_COLORS: Record<string, string> = {
  pass: "#34d399",
  fail: "#ef4444",
  warning: "#fbbf24",
  error: "#f97316",
  pending: "#475569",
  active: "#22d3ee",
};

export function StatusDot({ status, size = 8, pulse = false, className }: StatusDotProps) {
  const color = DOT_COLORS[status] ?? DOT_COLORS.pending;
  return (
    <span className={cn("relative inline-flex", className)} style={{ width: size, height: size }}>
      {pulse && (
        <span
          className="absolute inset-0 rounded-full animate-ping opacity-50"
          style={{ backgroundColor: color }}
        />
      )}
      <span
        className="relative inline-flex rounded-full"
        style={{ width: size, height: size, backgroundColor: color }}
      />
    </span>
  );
}

/* ── Budget Meter ───────────────────────────────────────────── */

interface BudgetMeterProps {
  used: number;
  total: number;
  label?: string;
  color?: string;
  className?: string;
}

export function BudgetMeter({ used, total, label, color = "#34d399", className }: BudgetMeterProps) {
  const blocks = Array.from({ length: total }, (_, i) => i < used);
  return (
    <div className={cn("inline-flex items-center gap-1", className)}>
      {label && <span className="text-[9px] text-slate-500 font-mono mr-1">{label}</span>}
      <div className="flex gap-px">
        {blocks.map((filled, i) => (
          <span
            key={i}
            className="inline-block rounded-sm transition-colors duration-300"
            style={{
              width: 6, height: 10,
              backgroundColor: filled ? color : "#1e293b",
            }}
          />
        ))}
      </div>
      <span className="text-[9px] font-mono text-slate-500">{used}/{total}</span>
    </div>
  );
}
