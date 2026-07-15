"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface AnimatedCounterProps {
  value: number;
  duration?: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
  format?: "number" | "percent" | "compact";
}

function easeOutExpo(t: number): number {
  return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function formatValue(v: number, decimals: number, format: string, suffix: string, prefix: string): string {
  let str: string;
  if (format === "percent") {
    str = `${v.toFixed(decimals)}%`;
  } else if (format === "compact" && Math.abs(v) >= 1000) {
    str = `${(v / 1000).toFixed(1)}k`;
  } else {
    str = decimals > 0 ? v.toFixed(decimals) : Math.round(v).toLocaleString();
  }
  return `${prefix}${str}${suffix}`;
}

export function AnimatedCounter({
  value,
  duration = 600,
  decimals = 0,
  suffix = "",
  prefix = "",
  className,
  format = "number",
}: AnimatedCounterProps) {
  const [display, setDisplay] = useState(formatValue(value, decimals, format, suffix, prefix));
  const prevValue = useRef(value);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const from = prevValue.current;
    const to = value;
    prevValue.current = value;

    if (from === to) {
      setDisplay(formatValue(to, decimals, format, suffix, prefix));
      return;
    }

    const startTime = performance.now();

    function tick(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = easeOutExpo(progress);
      const current = from + (to - from) * eased;
      setDisplay(formatValue(current, decimals, format, suffix, prefix));
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value, duration, decimals, format, suffix, prefix]);

  return (
    <span className={cn("tabular-nums font-mono", className)}>
      {display}
    </span>
  );
}
