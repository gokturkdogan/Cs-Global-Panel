"use client";

import { Tooltip as TooltipPrimitive } from "radix-ui";
import type { ReactNode } from "react";

/**
 * Kısa açıklama ipucu (DESIGN_SYSTEM §4.7). Yalnızca görünür etiketi olmayan ikon düğmelerinde kullanılır;
 * düğmenin erişilebilir adı yine `aria-label` ile verilir (ipucu ek görsel açıklamadır). Klavye odağında
 * ve fareyle açılır, Escape ile kapanır.
 */
export function Tooltip({
  label,
  children,
  side = "top",
}: {
  readonly label: string;
  readonly children: ReactNode;
  readonly side?: "top" | "bottom" | "left" | "right";
}) {
  return (
    <TooltipPrimitive.Provider delayDuration={300} skipDelayDuration={150}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            sideOffset={6}
            collisionPadding={8}
            className="menu-panel z-(--z-popover) max-w-64 rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md"
          >
            {label}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
