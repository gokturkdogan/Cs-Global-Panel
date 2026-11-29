import * as React from "react";

import { cn } from "@/lib/utils";

import { fieldBase } from "./field-styles";

/** Çok satırlı düz metin alanı (Input ile aynı kenarlık/odak/hata stilleri). */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(fieldBase, "min-h-24 px-3 py-2 leading-relaxed", className)}
      {...props}
    />
  );
}

export { Textarea };
