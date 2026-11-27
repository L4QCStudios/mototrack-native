import * as React from "react";
import { cn } from "../../lib/utils";
import { Card } from "./card";
import { RouteLine, type RoutePoint } from "./route-preview";

export type RideStat = { label: string; value: string };

export type RideCardProps = {
  title: string;
  date: string;
  route?: RoutePoint[];
  /** Exactly three stats; the first is primary (teal). Include units in the label, e.g. "Distance km". */
  stats: [RideStat, RideStat, RideStat];
  onOpen?: () => void;
  className?: string;
  children?: React.ReactNode;
};

export function RideCard({ title, date, route, stats, onOpen, className, children }: RideCardProps) {
  const body = <>
    <div>
      <h3 className="mt-ride-title">{title}</h3>
      <p className="mt-caption" style={{ margin: 0 }}>{date}</p>
    </div>
    {route && route.length > 1 &&
      <div className="mt-ride-route"><RouteLine routes={[{ points: route, kind: "recorded" }]} markers="card" label={`Route for ${title}`} /></div>}
    <dl className="mt-ride-stats">
      {stats.map((s, i) =>
        <div key={s.label} className={cn("mt-ride-stat", i === 0 && "mt-ride-stat-primary")}>
          <dt>{s.label}</dt><dd>{s.value}</dd>
        </div>)}
    </dl>
    {children}
  </>;
  return (
    <Card className={className}>
      {onOpen
        ? <button type="button" className="mt-ride-card" onClick={onOpen} aria-label={`Open ride ${title}, ${date}`}>{body}</button>
        : <article className="mt-ride-card">{body}</article>}
    </Card>
  );
}
