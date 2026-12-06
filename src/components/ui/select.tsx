"use client";

import { getNonce } from "get-nonce";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import * as React from "react";
import { useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

import { fieldBase, fieldControl } from "./field-styles";

/**
 * Özel seçim alanı (DESIGN_SYSTEM §4.3) — Radix Select üzerinde: tetikleyici `role="combobox"`, klavye
 * gezinmesi (↑/↓, Home/End, harfle arama), odak yönetimi, Escape ve çakışmadan kaçınan konumlama hazır gelir.
 * `<label htmlFor>` tetikleyiciye bağlanır; hata `aria-invalid` + `aria-describedby` ile iletilir.
 */

const TRIGGER_LAYOUT =
  "flex cursor-pointer items-center justify-between gap-2 text-left data-placeholder:text-subtle-foreground data-[state=open]:border-ring [&>span]:min-w-0 [&>span]:truncate";

function SelectTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      className={cn(fieldBase, fieldControl, TRIGGER_LAYOUT, className)}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        position="popper"
        sideOffset={4}
        collisionPadding={8}
        className={cn(
          "menu-panel relative z-(--z-popover) max-h-[min(var(--radix-select-content-available-height),22rem)] min-w-(--radix-select-trigger-width) max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg",
          className,
        )}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="flex h-6 items-center justify-center text-subtle-foreground">
          <ChevronUp aria-hidden="true" className="size-4" />
        </SelectPrimitive.ScrollUpButton>
        {/*
         * Radix liste alanı kaydırma çubuğunu gizleyen bir `<style>` ekler. CSP `style-src` nonce'lu stil
         * gerektirir (`unsafe-inline` yok — D-064): belgenin nonce'u `CspNonce` ile `get-nonce`'a verilir
         * (D-071) ve buradan aktarılır.
         */}
        <SelectPrimitive.Viewport nonce={getNonce()} className="grid gap-0.5 p-1.5">
          {children}
        </SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex h-6 items-center justify-center text-subtle-foreground">
          <ChevronDown aria-hidden="true" className="size-4" />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "relative flex min-h-9 cursor-pointer items-center rounded-lg py-2 pr-9 pl-2.5 text-sm outline-none select-none transition-colors duration-(--duration-fast) data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-muted data-[state=checked]:bg-primary data-[state=checked]:font-medium data-[state=checked]:text-primary-foreground data-[state=checked]:data-highlighted:bg-primary-hover data-[state=checked]:[&_svg]:text-primary-foreground",
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="absolute right-2.5 inline-flex items-center text-primary-foreground">
        <Check aria-hidden="true" className="size-4" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

export type SelectOption = {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
  /** Etiketin önündeki dekoratif işaret (ikon / renk noktası); seçiliyken tetikleyicide de görünür. */
  readonly icon?: React.ReactNode;
};

/** Seçenek içeriği: işaret + etiket (erişilebilir ad yalnızca etikettir; işaret `aria-hidden` olmalı). */
function OptionLabel({ option }: { readonly option: SelectOption | undefined }) {
  if (!option) return null;
  return option.icon ? (
    <span className="flex min-w-0 items-center gap-2">
      {option.icon}
      <span className="truncate">{option.label}</span>
    </span>
  ) : (
    option.label
  );
}

/** Radix öğe değeri boş olamaz; "Tümü" gibi boş değerli seçenek bu iç değere eşlenir. */
const EMPTY = "__empty__";
const toItem = (value: string) => (value === "" ? EMPTY : value);
const fromItem = (value: string) => (value === EMPTY ? "" : value);

type SelectFieldProps = {
  readonly id: string;
  readonly options: readonly SelectOption[];
  /** Kontrollü kullanım. */
  readonly value?: string;
  readonly onValueChange?: (value: string) => void;
  /** Kontrolsüz kullanım (form): ilk değer; `name` ile gizli alana yazılır. */
  readonly defaultValue?: string;
  /** Form alanı adı: değer (boş seçenek dahil) birebir gizli `input` ile gönderilir. */
  readonly name?: string;
  readonly placeholder?: string;
  /** Tetikleyicide değerden önce gösterilen sabit içerik (ör. ikon + "Durum"). */
  readonly leading?: React.ReactNode;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly "aria-invalid"?: boolean;
  readonly "aria-describedby"?: string;
  readonly "aria-label"?: string;
  readonly triggerRef?: React.Ref<HTMLButtonElement>;
  readonly testId?: string;
};

/**
 * Basit seçenek listesi için hazır alan. Seçilen değer DOM'da gizli alanla (yalnızca `name` verilirse) ve
 * `onValueChange` ile birebir aktarılır — boş değerli seçenek ("Tümü") yine `""` gönderir.
 */
export function SelectField({
  id,
  options,
  value,
  onValueChange,
  defaultValue,
  name,
  placeholder = "Seçin",
  leading,
  disabled,
  className,
  triggerRef,
  testId,
  ...aria
}: SelectFieldProps) {
  const [inner, setInner] = React.useState(defaultValue ?? "");
  const hydrated = useSyncExternalStore(noopSubscribe, clientSnapshot, serverSnapshot);
  const current = value ?? inner;
  const hasEmptyOption = options.some((option) => option.value === "");
  const radixValue = current === "" && !hasEmptyOption ? undefined : toItem(current);
  const hidden = name ? <input type="hidden" name={name} value={current} /> : null;
  if (!hydrated) {
    // Sunucu HTML'i ve hidrasyon: Radix Select satır içi `style` öznitelikleri üretir (`pointer-events`,
    // gizli native select) — nonce'lu CSP (`style-src`, D-064) HTML'deki style özniteliklerini engeller.
    // Bu yüzden ilk çizim stilsiz, görsel olarak aynı yer tutucudur; Radix yalnızca istemcide (CSSOM ile
    // atanan stiller CSP kapsamında değildir) devreye girer.
    const selected = options.find((option) => option.value === current);
    return (
      <>
        <button
          type="button"
          aria-haspopup="listbox"
          id={id}
          disabled={disabled}
          aria-describedby={aria["aria-describedby"]}
          aria-label={aria["aria-label"]}
          data-testid={testId}
          data-placeholder={selected ? undefined : ""}
          className={cn(
            fieldBase,
            fieldControl,
            TRIGGER_LAYOUT,
            aria["aria-invalid"] ? "border-destructive" : "",
            className,
          )}
        >
          <span className={leading ? "flex min-w-0 flex-1 items-center gap-2" : undefined}>
            {leading}
            {selected ? <OptionLabel option={selected} /> : placeholder}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground" />
        </button>
        {hidden}
      </>
    );
  }
  return (
    <>
      <SelectPrimitive.Root
        value={radixValue ?? ""}
        onValueChange={(next) => {
          const plain = fromItem(next);
          if (value === undefined) setInner(plain);
          onValueChange?.(plain);
        }}
        disabled={disabled}
      >
        <SelectTrigger
          ref={triggerRef}
          id={id}
          className={className}
          aria-invalid={aria["aria-invalid"]}
          aria-describedby={aria["aria-describedby"]}
          aria-label={aria["aria-label"]}
          data-testid={testId}
        >
          {leading ? (
            <span className="flex min-w-0 flex-1 items-center gap-2">
              {leading}
              <SelectPrimitive.Value placeholder={placeholder} />
            </span>
          ) : (
            <SelectPrimitive.Value placeholder={placeholder} />
          )}
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={toItem(option.value)} disabled={option.disabled}>
              <OptionLabel option={option} />
            </SelectItem>
          ))}
        </SelectContent>
      </SelectPrimitive.Root>
      {hidden}
    </>
  );
}

const noopSubscribe = () => () => undefined;
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export { SelectContent, SelectItem, SelectTrigger };
