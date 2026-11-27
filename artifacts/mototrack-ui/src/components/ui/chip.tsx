import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../lib/utils";
const chipVariants = cva("mt-chip", {
  variants: { variant: { live: "mt-chip-live", neutral: "mt-chip-neutral", warning: "mt-chip-warning" } },
  defaultVariants: { variant: "neutral" },
});
export type ChipProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof chipVariants>;
export function Chip({ variant, className, onClick, disabled, children, ...props }: ChipProps) {
  const classes = cn(chipVariants({ variant, className }));
  if (onClick) return <button type="button" className={classes} onClick={onClick} disabled={disabled} {...props}>{children}</button>;
  return <span className={classes} aria-label={props["aria-label"]}>{children}</span>;
}
