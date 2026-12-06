"use client";

import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { fieldBase, fieldControl } from "./field-styles";
import type { SelectOption } from "./select";

/**
 * Çoklu seçim alanı (D-214) — Radix DropdownMenu `CheckboxItem` üzerinde: menü açık kalır, öğeler tek tek
 * işaretlenir (klavye: ↑/↓, Boşluk/Enter, Escape). Tetikleyici `SelectField` ile aynı görünüm; boş seçim =
 * `allLabel`. Menü içeriği yalnızca açılınca istemcide çizilir (CSSOM stilleri CSP kapsamında değildir).
 */
export function MultiSelectField({
  id,
  options,
  value,
  onValueChange,
  allLabel,
  manyLabel,
  leading,
  className,
}: {
  readonly id: string;
  readonly options: readonly SelectOption[];
  readonly value: readonly string[];
  readonly onValueChange: (next: string[]) => void;
  /** Hiçbiri seçili değilken (tümü) gösterilen metin ve menüdeki "tümünü temizle" öğesi. */
  readonly allLabel: string;
  /** Birden çok seçimde tetikleyici metni (ör. `3 durum`). */
  readonly manyLabel: (count: number) => string;
  readonly leading?: ReactNode;
  readonly className?: string;
}) {
  const selected = options.filter((option) => value.includes(option.value));
  const single = selected.length === 1 ? selected[0] : undefined;
  const toggle = (optionValue: string, checked: boolean) =>
    onValueChange(checked ? [...value, optionValue] : value.filter((item) => item !== optionValue));

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          id={id}
          className={cn(
            fieldBase,
            fieldControl,
            "flex cursor-pointer items-center justify-between gap-2 text-left data-[state=open]:border-ring",
            className,
          )}
        >
          <span className="flex min-w-0 flex-1 items-center gap-2">
            {leading}
            {single ? (
              <span className="flex min-w-0 items-center gap-2">
                {single.icon}
                <span className="truncate">{single.label}</span>
              </span>
            ) : (
              <span className="truncate">
                {selected.length === 0 ? allLabel : manyLabel(selected.length)}
              </span>
            )}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          className="menu-panel z-(--z-popover) grid max-h-[min(var(--radix-dropdown-menu-content-available-height),24rem)] min-w-(--radix-dropdown-menu-trigger-width) gap-0.5 overflow-y-auto rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg"
        >
          <DropdownMenu.Item
            className="flex min-h-9 cursor-pointer items-center rounded-lg px-2.5 py-2 text-sm text-muted-foreground outline-none select-none data-highlighted:bg-muted"
            onSelect={(event) => {
              event.preventDefault();
              onValueChange([]);
            }}
          >
            {allLabel}
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          {options.map((option) => (
            <DropdownMenu.CheckboxItem
              key={option.value}
              checked={value.includes(option.value)}
              onCheckedChange={(checked) => toggle(option.value, checked === true)}
              onSelect={(event) => event.preventDefault()}
              className="relative flex min-h-9 cursor-pointer items-center rounded-lg py-2 pr-9 pl-2.5 text-sm outline-none select-none data-highlighted:bg-muted data-[state=checked]:bg-primary data-[state=checked]:font-medium data-[state=checked]:text-primary-foreground data-[state=checked]:data-highlighted:bg-primary-hover data-[state=checked]:[&_svg]:text-primary-foreground"
            >
              <span className="flex min-w-0 items-center gap-2">
                {option.icon}
                <span className="truncate">{option.label}</span>
              </span>
              <DropdownMenu.ItemIndicator className="absolute right-2.5 inline-flex items-center text-primary-foreground">
                <Check aria-hidden="true" className="size-4" />
              </DropdownMenu.ItemIndicator>
            </DropdownMenu.CheckboxItem>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
