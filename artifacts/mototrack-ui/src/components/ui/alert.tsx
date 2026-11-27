import * as React from "react";
import { Info, CircleCheck, TriangleAlert, CircleAlert, X } from "lucide-react";
import { cn } from "../../lib/utils";
import { Button } from "./button";

export type AlertVariant = "info" | "success" | "warning" | "danger";
const icons = { info: Info, success: CircleCheck, warning: TriangleAlert, danger: CircleAlert };

export type AlertProps = {
  variant?: AlertVariant;
  title: string;
  children?: React.ReactNode;
  /** Retry or other action. Shown as a neutral button. */
  actionLabel?: string;
  onAction?: () => void;
  actionLoading?: boolean;
  onDismiss?: () => void;
  className?: string;
};

/** Garage surface, border 1, semantic icon. No colored left-border bar. Danger/warning use role=alert. */
export function Alert({ variant = "info", title, children, actionLabel, onAction, actionLoading, onDismiss, className }: AlertProps) {
  const Icon = icons[variant];
  const urgent = variant === "danger" || variant === "warning";
  return (
    <div role={urgent ? "alert" : "status"} className={cn("mt-alert", `mt-alert-${variant}`, className)}>
      <Icon className="mt-alert-icon" aria-hidden="true" />
      <div className="mt-alert-body">
        <p className="mt-alert-title">{title}</p>
        {children && <div className="mt-caption">{children}</div>}
        {actionLabel && onAction && <div className="mt-alert-actions"><Button variant="secondary" onClick={onAction} loading={actionLoading}>{actionLabel}</Button></div>}
      </div>
      {onDismiss && <button type="button" className="mt-alert-dismiss" onClick={onDismiss} aria-label={`Dismiss: ${title}`}><X className="mt-alert-icon" aria-hidden="true" /></button>}
    </div>
  );
}
