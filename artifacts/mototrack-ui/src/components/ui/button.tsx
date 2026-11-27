import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { cn } from "../../lib/utils";

const buttonVariants = cva("mt-button", {
  variants: {
    variant: { default: "mt-button-primary", outline: "mt-button-secondary",
      secondary: "mt-button-neutral", destructive: "mt-button-destructive", ghost: "mt-button-ghost", link: "mt-button-link" },
    size: { default: "", sm: "", lg: "", icon: "" },
  },
  defaultVariants: { variant: "default", size: "default" },
});
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
  onClickCapture?: React.MouseEventHandler<HTMLElement>;
}
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    const blocked = disabled || loading;
    const classes = cn(buttonVariants({ variant, size, className }));
    if (asChild) return <Slot {...props} ref={ref} className={classes}
      aria-disabled={blocked || undefined} aria-busy={loading || undefined}
      tabIndex={blocked ? -1 : props.tabIndex}
      onClickCapture={event => {
        if (blocked) { event.preventDefault(); event.stopPropagation(); }
        else props.onClickCapture?.(event);
      }}>{children}</Slot>;
    return <button type="button" {...props} ref={ref} className={classes}
      disabled={blocked} aria-busy={loading || undefined}>
      {loading ? <LoaderCircle aria-hidden /> : null}{children}
    </button>;
  },
);
Button.displayName = "Button";
export { Button, buttonVariants };
