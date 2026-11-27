import * as React from "react";
import { cn } from "../../lib/utils";

export type SkeletonProps = React.HTMLAttributes<HTMLSpanElement> & { shape?: "line" | "card" };

/** Garage/border placeholder. Decorative; pair with a LoadingRegion or Spinner label. */
export function Skeleton({ shape = "line", className, ...props }: SkeletonProps) {
  return <span aria-hidden="true" className={cn("mt-skeleton", shape === "card" && "mt-skeleton-card", className)} {...props} />;
}

export type SpinnerProps = { label?: string; showLabel?: boolean; className?: string };

/** Orange-stroke spinner announced through a polite status region. */
export function Spinner({ label = "Loading", showLabel = false, className }: SpinnerProps) {
  return (
    <span role="status" className={cn("mt-loading", className)}>
      <svg className="mt-spinner" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" strokeDasharray="44 20" />
      </svg>
      {showLabel ? <span className="mt-caption">{label}</span> : <span className="mt-sr-only">{label}</span>}
    </span>
  );
}

export type LoadingRegionProps = { loading: boolean; label?: string; skeleton: React.ReactNode; children: React.ReactNode };

/** Shows skeletons while loading with aria-busy; never use it to hide an error. */
export function LoadingRegion({ loading, label = "Loading", skeleton, children }: LoadingRegionProps) {
  return (
    <div aria-busy={loading || undefined}>
      {loading ? <><span role="status" className="mt-sr-only">{label}</span>{skeleton}</> : children}
    </div>
  );
}
