import * as React from "react";
import { cn } from "../../lib/utils";
import { boundsOf, project, toPath, VIEW, type RoutePoint } from "../../lib/route-geometry";

export type { RoutePoint };
export type RouteKind = "recorded" | "live" | "planned";
export type RouteSegment = { id?: string; points: RoutePoint[]; kind?: RouteKind };

export type RouteLineProps = {
  routes: RouteSegment[];
  /** Current position: chalk dot with teal pulse. */
  current?: RoutePoint;
  /** Marker style: "map" uses success start + chalk finish; "card" uses a chalk end dot only. */
  markers?: "map" | "card" | "none";
  invertY?: boolean;
  label: string;
  className?: string;
};

/** SVG route geometry shared by RoutePreview and RideCard. No tiles, no remote service. */
export function RouteLine({ routes, current, markers = "map", invertY = true, label, className }: RouteLineProps) {
  const b = boundsOf([...routes.map(r => r.points), current ? [current] : []]);
  if (!b) return null;
  const projected = routes.map(r => ({ ...r, pts: project(r.points, b, 8, invertY) }));
  const main = projected.find(r => r.kind !== "planned" && r.pts.length) ?? projected.find(r => r.pts.length);
  const cur = current ? project([current], b, 8, invertY)[0] : undefined;
  const dot = 3;
  return (
    <svg className={cn("mt-route-svg", className)} viewBox={`0 0 ${VIEW} ${VIEW}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={label}>
      {projected.map((r, i) => r.pts.length > 1 &&
        <path key={r.id ?? i} d={toPath(r.pts)} className={cn("mt-route-line", `mt-route-${r.kind ?? "recorded"}`)} />)}
      {main && main.pts.length > 0 && markers === "map" && <>
        <circle className="mt-route-start" cx={main.pts[0].x} cy={main.pts[0].y} r={dot} />
        <circle className="mt-route-finish" cx={main.pts[main.pts.length - 1].x} cy={main.pts[main.pts.length - 1].y} r={dot} />
      </>}
      {main && main.pts.length > 0 && markers === "card" &&
        <circle className="mt-route-end" cx={main.pts[main.pts.length - 1].x} cy={main.pts[main.pts.length - 1].y} r={dot} />}
      {cur && <>
        <circle className="mt-route-pulse" cx={cur.x} cy={cur.y} r={dot} />
        <circle className="mt-route-current" cx={cur.x} cy={cur.y} r={dot} />
      </>}
    </svg>
  );
}

export type RoutePreviewProps = Omit<RouteLineProps, "markers"> & React.HTMLAttributes<HTMLDivElement> & {
  emptyLabel?: string;
};

/** Dark route preview surface. Geometry only; the app supplies GPS points. */
export const RoutePreview = React.forwardRef<HTMLDivElement, RoutePreviewProps>(
  ({ routes, current, invertY, label, emptyLabel = "No route recorded yet.", className, ...props }, ref) => {
    const hasPoints = routes.some(r => r.points.length > 0) || !!current;
    return (
      <div ref={ref} className={cn("mt-map", className)} {...props}>
        {hasPoints
          ? <RouteLine routes={routes} current={current} invertY={invertY} label={label} markers="map" />
          : <div className="mt-map-empty mt-caption">{emptyLabel}</div>}
      </div>
    );
  });
RoutePreview.displayName = "RoutePreview";
