import * as React from "react";

import { cn } from "@/lib/utils";

import { fieldBase, fieldControl } from "./field-styles";

/** Tek satırlı alan (DESIGN_SYSTEM §4.1): ortak kenar/odak/hata/disabled/read-only görünümü. */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        fieldBase,
        fieldControl,
        "py-2 read-only:bg-muted/60 file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
