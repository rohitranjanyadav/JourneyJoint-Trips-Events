import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer ",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        systemPrimary:
          "min-h-11 rounded-[var(--radius-pill)] bg-[var(--color-primary)] px-5 text-white shadow-[0_4px_0_var(--color-primary-edge)] hover:brightness-105 active:translate-y-1 active:shadow-none",
        systemSecondary:
          "min-h-11 rounded-[var(--radius-pill)] border border-[var(--color-primary)] bg-[var(--color-surface)] px-5 text-[var(--color-primary)] hover:bg-[var(--color-bg)]",
        systemDestructive:
          "min-h-11 rounded-[var(--radius-pill)] border border-dashed border-[var(--color-text)] bg-[var(--color-surface)] px-5 text-[var(--color-text)] hover:bg-[var(--color-bg)]",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        hero: "bg-primary text-primary-foreground hover:bg-primary/90 rounded-full font-semibold shadow-lg shadow-primary/25",
        heroOutline: "border-2 border-foreground/20 bg-card text-foreground hover:bg-muted rounded-full font-semibold",
        navy: "bg-navy text-navy-foreground hover:bg-navy/90 rounded-full font-semibold",
        navyOutline: "border-2 border-navy-foreground/30 text-navy-foreground hover:bg-navy-foreground/10 rounded-full font-semibold",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading && (
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
          />
        )}
        {children}
      </Comp>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
