import { cn } from "../../lib/utils";
import { Logo } from "./logo";
import { Button } from "./button";
import tokens from "../../generated/tokens";

export type EmptyStateProps = {
  title: string;
  description?: string;
  /** One primary action. Omit when the rider cannot act here. */
  actionLabel?: string;
  onAction?: () => void;
  actionLoading?: boolean;
  headingLevel?: "h2" | "h3";
  className?: string;
};

/** Muted Logo mark, H2 and one primary action (source §4 empty states). */
export function EmptyState({ title, description, actionLabel, onAction, actionLoading, headingLevel = "h2", className }: EmptyStateProps) {
  const Heading = headingLevel;
  return (
    <section className={cn("mt-empty", className)} aria-label={title}>
      <span aria-hidden="true"><Logo wordmark={false} size={parseInt(tokens.foundation.component["empty-mark"])} /></span>
      <Heading>{title}</Heading>
      {description && <p className="mt-caption">{description}</p>}
      {actionLabel && onAction && <Button onClick={onAction} loading={actionLoading}>{actionLabel}</Button>}
    </section>
  );
}
EmptyState.displayName = "EmptyState";
