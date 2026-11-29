import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Slot } from "radix-ui";

const badgeVariants = cva(
  "group/badge inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border border-transparent px-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&>svg]:pointer-events-none [&>svg]:size-3.5!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary-hover",
        secondary: "bg-secondary text-secondary-foreground",
        destructive:
          "bg-destructive-soft text-destructive-strong ring-1 ring-destructive-strong/15 ring-inset",
        success: "bg-success-soft text-success-strong ring-1 ring-success-strong/15 ring-inset",
        warning: "bg-warning-soft text-warning-strong ring-1 ring-warning-strong/15 ring-inset",
        info: "bg-primary-light text-info-strong ring-1 ring-info-strong/15 ring-inset",
        neutral: "bg-muted text-muted-foreground ring-1 ring-foreground/8 ring-inset",
        processing: "bg-primary-light text-primary-dark ring-1 ring-primary-dark/15 ring-inset",
        outline: "border-border-strong text-muted-foreground [a]:hover:bg-muted",
        ghost: "hover:bg-muted",
        link: "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
