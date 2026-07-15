"use client";

import { useMemo } from "react";

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  fillOpacity?: number;
  strokeWidth?: number;
  showDot?: boolean;
  showMinMax?: boolean;
  className?: string;
}

function smoothPath(points: [number, number][]): string {
  if (points.length < 2) return "";
  let d = `M ${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const cx = (x0 + x1) / 2;
    d += ` C ${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  return d;
}

export function Sparkline({
  data,
  width = 120,
  height = 32,
  color = "#34d399",
  fillOpacity = 0.15,
  strokeWidth = 1.5,
  showDot = true,
  showMinMax = false,
  className,
}: SparklineProps) {
  const { path, fillPath, points, minIdx, maxIdx } = useMemo(() => {
    if (!data.length) return { path: "", fillPath: "", points: [] as [number, number][], minIdx: 0, maxIdx: 0 };

    const pad = 2;
    const w = width - pad * 2;
    const h = height - pad * 2;
    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;

    let mnIdx = 0;
    let mxIdx = 0;

    const pts: [number, number][] = data.map((v, i) => {
      if (v < data[mnIdx]) mnIdx = i;
      if (v > data[mxIdx]) mxIdx = i;
      const x = pad + (i / Math.max(data.length - 1, 1)) * w;
      const y = pad + h - ((v - min) / range) * h;
      return [x, y];
    });

    const linePath = smoothPath(pts);
    const lastPt = pts[pts.length - 1];
    const fill = linePath
      ? `${linePath} L ${lastPt[0]},${height - pad} L ${pts[0][0]},${height - pad} Z`
      : "";

    return { path: linePath, fillPath: fill, points: pts, minIdx: mnIdx, maxIdx: mxIdx };
  }, [data, width, height]);

  if (!data.length) {
    return (
      <svg width={width} height={height} className={className}>
        <line x1={4} y1={height / 2} x2={width - 4} y2={height / 2} stroke="#334155" strokeWidth={1} strokeDasharray="3 3" />
      </svg>
    );
  }

  const lastPt = points[points.length - 1];
  const gradientId = `spark-grad-${color.replace("#", "")}`;

  return (
    <svg width={width} height={height} className={className} viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={fillOpacity} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      {fillPath && (
        <path d={fillPath} fill={`url(#${gradientId})`} />
      )}
      <path d={path} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      {showDot && lastPt && (
        <>
          <circle cx={lastPt[0]} cy={lastPt[1]} r={3} fill={color} opacity={0.3} className="animate-ping" />
          <circle cx={lastPt[0]} cy={lastPt[1]} r={2} fill={color} />
        </>
      )}
      {showMinMax && points.length > 2 && (
        <>
          <circle cx={points[minIdx][0]} cy={points[minIdx][1]} r={1.5} fill="#ef4444" opacity={0.7} />
          <circle cx={points[maxIdx][0]} cy={points[maxIdx][1]} r={1.5} fill="#22d3ee" opacity={0.7} />
        </>
      )}
    </svg>
  );
}
