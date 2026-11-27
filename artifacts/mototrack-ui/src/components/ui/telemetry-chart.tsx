import * as React from "react";
import { cn } from "../../lib/utils";

export type TelemetryPoint = { x: number; y: number };
export type TelemetryChartProps = {
  data: TelemetryPoint[];
  /** Accessible title, e.g. "Speed". */
  title: string;
  xUnit: string;
  yUnit: string;
  variant?: "line" | "area";
  gridLines?: number;
  formatX?: (v: number) => string;
  formatY?: (v: number) => string;
  /** Pin the y-axis to zero (speed). Elevation usually fits its own range. */
  zeroBased?: boolean;
  emptyLabel?: string;
  className?: string;
};

const W = 100;
const H = 50;

/** Teal SVG telemetry series with a muted grid and mono axes. Values are rendered as supplied; no calculation. */
export function TelemetryChart({
  data, title, xUnit, yUnit, variant = "line", gridLines = 4,
  formatX = v => String(Math.round(v)), formatY = v => String(Math.round(v)),
  zeroBased = false, emptyLabel = "No telemetry for this ride.", className,
}: TelemetryChartProps) {
  const pts = React.useMemo(() => data.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)), [data]);
  if (pts.length < 2) return <figure className={cn("mt-chart", className)}><figcaption className="mt-label">{title}</figcaption><p className="mt-caption">{emptyLabel}</p></figure>;
  const xs = pts.map(p => p.x); const ys = pts.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = zeroBased ? Math.min(0, ...ys) : Math.min(...ys), maxY = Math.max(...ys);
  const sx = (v: number) => ((v - minX) / (maxX - minX || 1)) * W;
  const sy = (v: number) => H - ((v - minY) / (maxY - minY || 1)) * H;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(2)} ${sy(p.y).toFixed(2)}`).join(" ");
  const area = `${line} L${W} ${H} L0 ${H} Z`;
  const ticks = Array.from({ length: gridLines + 1 }, (_, i) => i / gridLines);
  const summary = `${title}: ${formatY(Math.min(...ys))} to ${formatY(maxY)} ${yUnit} over ${formatX(minX)} to ${formatX(maxX)} ${xUnit}.`;
  return (
    <figure className={cn("mt-chart", className)}>
      <figcaption className="mt-label">{title} <span className="mt-caption">({yUnit})</span></figcaption>
      <div className="mt-chart-body">
        <div className="mt-chart-axis mt-chart-yaxis" aria-hidden="true">
          {[...ticks].reverse().map(t => <span key={t}>{formatY(minY + (maxY - minY) * t)}</span>)}
        </div>
        <svg className="mt-chart-plot" width="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={summary}>
          {ticks.map(t => <line key={t} className="mt-chart-grid" x1={0} x2={W} y1={t * H} y2={t * H} />)}
          {variant === "area" && <path className="mt-chart-area" d={area} />}
          <path className="mt-chart-line" d={line} />
        </svg>
        <span />
        <div className="mt-chart-axis" aria-hidden="true">
          <span>{formatX(minX)} {xUnit}</span><span>{formatX((minX + maxX) / 2)} {xUnit}</span><span>{formatX(maxX)} {xUnit}</span>
        </div>
      </div>
    </figure>
  );
}
