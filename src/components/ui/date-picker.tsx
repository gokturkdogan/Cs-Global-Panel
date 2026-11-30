"use client";

import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
} from "lucide-react";
import { Popover } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

import { fieldBase, fieldControl } from "./field-styles";

/**
 * Özel tarih seçici (DESIGN_SYSTEM §4.4). Değer sözleşmesi DEĞİŞMEZ: `yyyy-mm-dd` (boş = seçim yok); form
 * gönderimi gizli alanla aynı `name` üzerinden yapılır. Görünüm Türkçe (Pazartesi başlangıçlı hafta,
 * `gg.aa.yyyy`); "bugün" Europe/Istanbul takvimine göre işaretlenir.
 *
 * Erişilebilirlik (WAI-ARIA APG "Date Picker Dialog"): tetikleyici düğme + etiket; takvim `role="dialog"`
 * içinde `role="grid"`; tek sekme durağı (roving tabindex). Klavye: ←/→ gün, ↑/↓ hafta, Home/End hafta başı/
 * sonu, PageUp/PageDown ay, Shift+PageUp/PageDown yıl, Enter/Boşluk seç, Escape kapat (odak tetikleyiciye).
 */

type Ymd = { readonly y: number; readonly m: number; readonly d: number };

const parse = (value: string): Ymd | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 ? { y, m, d } : null;
};
const pad = (n: number) => String(n).padStart(2, "0");
const format = ({ y, m, d }: Ymd) => `${y}-${pad(m)}-${pad(d)}`;
const display = ({ y, m, d }: Ymd) => `${pad(d)}.${pad(m)}.${y}`;
const toUtc = ({ y, m, d }: Ymd) => Date.UTC(y, m - 1, d);
const fromUtc = (ms: number): Ymd => {
  const date = new Date(ms);
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
};
const addDays = (day: Ymd, n: number) => fromUtc(toUtc(day) + n * 86_400_000);
const addMonths = (day: Ymd, n: number): Ymd => {
  const index = day.y * 12 + (day.m - 1) + n;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { y, m, d: Math.min(day.d, last) };
};
/** Pazartesi = 0 … Pazar = 6. */
const weekday = (day: Ymd) => (new Date(toUtc(day)).getUTCDay() + 6) % 7;
const same = (a: Ymd | null, b: Ymd | null) =>
  a !== null && b !== null && a.y === b.y && a.m === b.m && a.d === b.d;

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat("tr-TR", { month: "long", timeZone: "UTC" }).format(Date.UTC(2024, i, 1)),
);
// 2024-01-01 Pazartesi.
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => ({
  short: new Intl.DateTimeFormat("tr-TR", { weekday: "short", timeZone: "UTC" }).format(
    Date.UTC(2024, 0, 1 + i),
  ),
  long: new Intl.DateTimeFormat("tr-TR", { weekday: "long", timeZone: "UTC" }).format(
    Date.UTC(2024, 0, 1 + i),
  ),
}));
const longLabel = (day: Ymd) =>
  new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "long",
    timeZone: "UTC",
  }).format(toUtc(day));

function istanbulToday(): Ymd {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return parse(parts)!;
}

type DatePickerProps = {
  readonly id: string;
  readonly name?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly min?: string;
  readonly max?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly "aria-invalid"?: boolean;
  readonly "aria-describedby"?: string;
};

export function DatePicker({
  id,
  name,
  value,
  defaultValue,
  onValueChange,
  min,
  max,
  placeholder = "gg.aa.yyyy",
  disabled,
  className,
  ...aria
}: DatePickerProps) {
  const [inner, setInner] = React.useState(defaultValue ?? "");
  const current = value ?? inner;
  const selected = parse(current);
  const minDay = min ? parse(min) : null;
  const maxDay = max ? parse(max) : null;
  const [open, setOpen] = React.useState(false);
  const [focus, setFocus] = React.useState<Ymd>(() => selected ?? istanbulToday());
  /** Yıl görünümü (PHASE 13.2): başlığa tıklayınca 12 yıllık ızgara; seçimle gün görünümüne döner. */
  const [yearMode, setYearMode] = React.useState(false);
  const gridRef = React.useRef<HTMLTableElement>(null);
  const labelId = `${id}-calendar-label`;

  const commit = (next: string) => {
    if (value === undefined) setInner(next);
    onValueChange?.(next);
  };
  const outOfRange = (day: Ymd) =>
    (minDay !== null && toUtc(day) < toUtc(minDay)) ||
    (maxDay !== null && toUtc(day) > toUtc(maxDay));

  React.useEffect(() => {
    if (!open || yearMode) return;
    const button = gridRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]');
    button?.focus();
  }, [open, focus, yearMode]);

  const yearStart = focus.y - (((focus.y % 12) + 12) % 12);
  const years = Array.from({ length: 12 }, (_, index) => yearStart + index);
  const yearBlocked = (year: number) =>
    (minDay !== null && year < minDay.y) || (maxDay !== null && year > maxDay.y);

  const first: Ymd = { y: focus.y, m: focus.m, d: 1 };
  const start = addDays(first, -weekday(first));
  const weeks = Array.from({ length: 6 }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)),
  );
  const today = istanbulToday();

  function onKeyDown(event: React.KeyboardEvent) {
    const moves: Record<string, () => Ymd> = {
      ArrowLeft: () => addDays(focus, -1),
      ArrowRight: () => addDays(focus, 1),
      ArrowUp: () => addDays(focus, -7),
      ArrowDown: () => addDays(focus, 7),
      Home: () => addDays(focus, -weekday(focus)),
      End: () => addDays(focus, 6 - weekday(focus)),
      PageUp: () => addMonths(focus, event.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focus, event.shiftKey ? 12 : 1),
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      setFocus(move());
    }
  }

  const nav = (label: string, icon: React.ReactNode, months: number) => (
    <button
      type="button"
      aria-label={label}
      onClick={() => setFocus(addMonths(focus, months))}
      className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {icon}
    </button>
  );

  return (
    <div className={cn("relative", className)}>
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          if (next) setFocus(selected ?? today);
          setYearMode(false);
          setOpen(next);
        }}
      >
        <Popover.Trigger asChild disabled={disabled}>
          <button
            type="button"
            id={id}
            aria-describedby={aria["aria-describedby"]}
            aria-haspopup="dialog"
            data-invalid={aria["aria-invalid"] || undefined}
            className={cn(
              fieldBase,
              fieldControl,
              "flex items-center gap-2 text-left data-invalid:border-destructive data-[state=open]:border-ring data-[state=open]:ring-3 data-[state=open]:ring-ring/20",
              selected ? "pr-10" : "",
            )}
          >
            <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground" />
            <span className={cn("truncate tabular-nums", selected ? "" : "text-subtle-foreground")}>
              {selected ? display(selected) : placeholder}
            </span>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelId}
            align="start"
            sideOffset={4}
            collisionPadding={8}
            onOpenAutoFocus={(event) => event.preventDefault()}
            className="menu-panel z-(--z-popover) w-[min(18.5rem,calc(100vw-1rem))] rounded-2xl border bg-popover p-3 text-popover-foreground shadow-lg"
          >
            <div className="mb-2 flex items-center justify-between gap-1">
              <div className="flex">
                {nav("Önceki yıl", <ChevronsLeft aria-hidden="true" className="size-4" />, -12)}
                {nav("Önceki ay", <ChevronLeft aria-hidden="true" className="size-4" />, -1)}
              </div>
              <button
                type="button"
                aria-expanded={yearMode}
                aria-label={`${MONTHS[focus.m - 1]} ${focus.y} — yıl seç`}
                onClick={() => setYearMode((value) => !value)}
                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm font-semibold transition-colors duration-(--duration-fast) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span id={labelId} aria-live="polite">
                  {MONTHS[focus.m - 1]} {focus.y}
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    "size-3.5 text-subtle-foreground transition-transform duration-(--duration-fast)",
                    yearMode && "rotate-180",
                  )}
                />
              </button>
              <div className="flex">
                {nav("Sonraki ay", <ChevronRight aria-hidden="true" className="size-4" />, 1)}
                {nav("Sonraki yıl", <ChevronsRight aria-hidden="true" className="size-4" />, 12)}
              </div>
            </div>
            {yearMode ? (
              <div className="grid gap-2" data-testid="date-picker-years">
                <div className="flex items-center justify-between text-xs text-subtle-foreground">
                  {nav(
                    "Önceki 12 yıl",
                    <ChevronLeft aria-hidden="true" className="size-4" />,
                    -144,
                  )}
                  <span className="tabular-nums">
                    {years[0]} – {years[years.length - 1]}
                  </span>
                  {nav(
                    "Sonraki 12 yıl",
                    <ChevronRight aria-hidden="true" className="size-4" />,
                    144,
                  )}
                </div>
                <ul className="grid grid-cols-3 gap-1">
                  {years.map((year) => {
                    const blocked = yearBlocked(year);
                    const current = year === focus.y;
                    return (
                      <li key={year}>
                        <button
                          type="button"
                          aria-pressed={current}
                          aria-disabled={blocked || undefined}
                          onClick={() => {
                            if (blocked) return;
                            setFocus({ y: year, m: focus.m, d: 1 });
                            setYearMode(false);
                          }}
                          className={cn(
                            "inline-flex h-10 w-full items-center justify-center rounded-md text-sm tabular-nums transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                            current
                              ? "bg-primary font-semibold text-primary-foreground"
                              : year === today.y
                                ? "font-semibold text-primary ring-1 ring-primary/30 ring-inset hover:bg-muted"
                                : "hover:bg-muted",
                            blocked && "cursor-not-allowed opacity-40 hover:bg-transparent",
                          )}
                        >
                          {year}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            <table
              ref={gridRef}
              role="grid"
              aria-labelledby={labelId}
              hidden={yearMode}
              className="w-full border-collapse"
              onKeyDown={onKeyDown}
            >
              <thead>
                <tr>
                  {WEEKDAYS.map((day) => (
                    <th
                      key={day.long}
                      scope="col"
                      abbr={day.long}
                      className="pb-1 text-center text-xs font-medium text-subtle-foreground"
                    >
                      {day.short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week) => (
                  <tr key={format(week[0]!)}>
                    {week.map((day) => {
                      const inMonth = day.m === focus.m;
                      const isSelected = same(day, selected);
                      const isToday = same(day, today);
                      const blocked = outOfRange(day);
                      return (
                        <td
                          key={format(day)}
                          role="gridcell"
                          aria-selected={isSelected}
                          className="p-0.5 text-center"
                        >
                          <button
                            type="button"
                            tabIndex={same(day, focus) ? 0 : -1}
                            aria-label={longLabel(day)}
                            aria-current={isToday ? "date" : undefined}
                            aria-disabled={blocked || undefined}
                            onClick={() => {
                              if (blocked) return;
                              commit(format(day));
                              setOpen(false);
                            }}
                            className={cn(
                              "inline-flex size-9 items-center justify-center rounded-md text-sm tabular-nums transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                              inMonth ? "text-foreground" : "text-subtle-foreground",
                              isSelected
                                ? "bg-primary font-semibold text-primary-foreground hover:bg-primary-hover"
                                : "hover:bg-muted",
                              isToday && !isSelected
                                ? "font-semibold text-primary ring-1 ring-primary/30 ring-inset"
                                : "",
                              blocked ? "cursor-not-allowed opacity-40 hover:bg-transparent" : "",
                            )}
                          >
                            {day.d}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2 flex items-center justify-between border-t pt-2">
              <button
                type="button"
                onClick={() => {
                  if (outOfRange(today)) return;
                  commit(format(today));
                  setOpen(false);
                }}
                className="rounded-md px-2 py-1 text-sm font-medium text-primary hover:bg-primary-light focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                Bugün
              </button>
              {selected ? (
                <button
                  type="button"
                  onClick={() => {
                    commit("");
                    setOpen(false);
                  }}
                  className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  Temizle
                </button>
              ) : null}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {selected && !disabled ? (
        <button
          type="button"
          aria-label="Tarihi temizle"
          onClick={() => commit("")}
          className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-subtle-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      ) : null}
      {name ? <input type="hidden" name={name} value={current} /> : null}
    </div>
  );
}
