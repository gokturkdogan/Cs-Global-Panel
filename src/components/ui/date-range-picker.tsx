"use client";

import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Popover } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

import {
  addDays,
  addMonths,
  compareDay,
  displayYmd,
  formatYmd,
  istanbulToday,
  lastDayOfMonth,
  longDayLabel,
  monthWeeks,
  MONTHS,
  parseYmd,
  sameDay,
  weekday,
  WEEKDAYS,
  type Ymd,
} from "./calendar-utils";

/**
 * Tarih aralığı seçici (DESIGN_SYSTEM §4.4). Değer sözleşmesi: `{ from, to }` — her biri `yyyy-mm-dd` veya
 * boş. Hazır aralıklar (Bugün, Son 7 gün …) tek tıkla uygulanır; takvimde ilk tıklama başlangıcı, ikinci
 * tıklama bitişi seçer (ters sırada seçilirse yer değiştirir) ve aralık hemen uygulanır. Masaüstünde iki ay,
 * mobilde tek ay görünür. "Bugün" Europe/Istanbul takvimine göredir; `max` sonrası günler seçilemez.
 *
 * Erişilebilirlik: tetikleyici düğme (`aria-haspopup="dialog"`); takvim `role="grid"`, tek sekme durağı
 * (roving tabindex): ←/→ gün, ↑/↓ hafta, Home/End hafta başı/sonu, PageUp/PageDown ay, Enter/Boşluk seç,
 * Escape kapat (odak tetikleyiciye döner). Aralıktaki günler `aria-selected` ile bildirilir.
 */

export type DateRangeValue = { readonly from: string; readonly to: string };

type Preset = { readonly label: string; readonly range: (today: Ymd) => readonly [Ymd, Ymd] };

const PRESETS: readonly Preset[] = [
  { label: "Bugün", range: (t) => [t, t] },
  { label: "Dün", range: (t) => [addDays(t, -1), addDays(t, -1)] },
  { label: "Son 7 gün", range: (t) => [addDays(t, -6), t] },
  { label: "Son 30 gün", range: (t) => [addDays(t, -29), t] },
  { label: "Bu ay", range: (t) => [{ y: t.y, m: t.m, d: 1 }, t] },
  {
    label: "Geçen ay",
    range: (t) => {
      const previous = addMonths({ y: t.y, m: t.m, d: 1 }, -1);
      return [previous, lastDayOfMonth(previous)];
    },
  },
  { label: "Bu yıl", range: (t) => [{ y: t.y, m: 1, d: 1 }, t] },
];

const firstOfMonth = (day: Ymd): Ymd => ({ y: day.y, m: day.m, d: 1 });
const monthIndex = (day: Ymd) => day.y * 12 + day.m;

/** Seçili aralığın kısa gösterimi (aynı gün → tek tarih). */
export function formatDateRange({ from, to }: DateRangeValue): string | null {
  const start = parseYmd(from);
  const end = parseYmd(to);
  if (start && end) {
    return sameDay(start, end) ? displayYmd(start) : `${displayYmd(start)} – ${displayYmd(end)}`;
  }
  if (start) return `${displayYmd(start)} sonrası`;
  if (end) return `${displayYmd(end)} öncesi`;
  return null;
}

/** Tetikleyici için kısa gösterim: aynı yıl içinde yıl yalnızca sonda ("01.11 – 30.11.2026"). */
function formatDateRangeShort({ from, to }: DateRangeValue): string | null {
  const start = parseYmd(from);
  const end = parseYmd(to);
  if (start && end && !sameDay(start, end) && start.y === end.y) {
    return `${displayYmd(start).slice(0, 5)} – ${displayYmd(end)}`;
  }
  return formatDateRange({ from, to });
}

type DateRangePickerProps = {
  readonly id: string;
  readonly value: DateRangeValue;
  readonly onValueChange: (value: DateRangeValue) => void;
  /** Seçilebilecek son gün (`yyyy-mm-dd`); verilmezse bugün (Europe/Istanbul). */
  readonly max?: string;
  readonly label?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly className?: string;
};

export function DateRangePicker({
  id,
  value,
  onValueChange,
  max,
  label = "Tarih",
  placeholder = "Tüm tarihler",
  disabled,
  className,
}: DateRangePickerProps) {
  const start = parseYmd(value.from);
  const end = parseYmd(value.to);
  const [open, setOpen] = React.useState(false);
  const [today, setToday] = React.useState<Ymd>(istanbulToday);
  const maxDay = (max ? parseYmd(max) : null) ?? today;
  /** Sağdaki (en yeni) ay; masaüstünde solunda bir önceki ay da çizilir. */
  const [view, setView] = React.useState<Ymd>(() => firstOfMonth(end ?? today));
  const [focus, setFocus] = React.useState<Ymd>(() => end ?? today);
  const [anchor, setAnchor] = React.useState<Ymd | null>(null);
  const [hover, setHover] = React.useState<Ymd | null>(null);
  const gridsRef = React.useRef<HTMLDivElement>(null);
  const shown = formatDateRange(value);
  const shownShort = formatDateRangeShort(value);
  const titleId = `${id}-range-title`;

  const blocked = (day: Ymd) => compareDay(day, maxDay) > 0;

  React.useEffect(() => {
    if (!open) return;
    gridsRef.current?.querySelector<HTMLButtonElement>('button[data-focus="true"]')?.focus();
  }, [open, focus]);

  function onOpenChange(next: boolean) {
    if (next) {
      const now = istanbulToday();
      setToday(now);
      setView(firstOfMonth(end ?? now));
      setFocus(end ?? now);
    }
    setAnchor(null);
    setHover(null);
    setOpen(next);
  }

  function commit(a: Ymd, b: Ymd) {
    const [from, to] = compareDay(a, b) <= 0 ? [a, b] : [b, a];
    onValueChange({ from: formatYmd(from), to: formatYmd(to) });
    setAnchor(null);
    setHover(null);
    setOpen(false);
  }

  function pick(day: Ymd) {
    if (blocked(day)) return;
    if (anchor === null) {
      setAnchor(day);
      setHover(day);
      setFocus(day);
      return;
    }
    commit(anchor, day);
  }

  function moveFocus(next: Ymd) {
    setFocus(next);
    // Görünen iki ayın (masaüstü) / sağdaki ayın (mobil) dışına çıkılırsa görünüm kayar.
    const delta = monthIndex(next) - monthIndex(view);
    const wide = window.matchMedia("(min-width: 48rem)").matches;
    if (delta > 0 || delta < (wide ? -1 : 0)) setView(firstOfMonth(next));
    if (anchor !== null) setHover(next);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const moves: Record<string, () => Ymd> = {
      ArrowLeft: () => addDays(focus, -1),
      ArrowRight: () => addDays(focus, 1),
      ArrowUp: () => addDays(focus, -7),
      ArrowDown: () => addDays(focus, 7),
      Home: () => addDays(focus, -weekday(focus)),
      End: () => addDays(focus, 6 - weekday(focus)),
      PageUp: () => addMonths(focus, -1),
      PageDown: () => addMonths(focus, 1),
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      moveFocus(move());
    }
  }

  // Çizilecek aralık: seçim sürerken başlangıç + üzerine gelinen gün; değilse uygulanmış değer.
  const [rangeStart, rangeEnd] =
    anchor !== null
      ? compareDay(anchor, hover ?? anchor) <= 0
        ? [anchor, hover ?? anchor]
        : [hover ?? anchor, anchor]
      : [start, end ?? start];

  const activePreset = PRESETS.find((preset) => {
    const [a, b] = preset.range(today);
    return sameDay(a, start) && sameDay(b, end);
  });

  const months = [addMonths(view, -1), view];

  return (
    <div className={cn("relative", className)}>
      <Popover.Root open={open} onOpenChange={onOpenChange}>
        <Popover.Trigger asChild disabled={disabled}>
          <button
            type="button"
            id={id}
            aria-haspopup="dialog"
            data-active={shown !== null || undefined}
            className={cn(
              "inline-flex h-10 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-card px-3 text-left text-sm shadow-xs transition-[color,background-color,border-color,box-shadow] duration-(--duration-fast) outline-none hover:border-border-strong focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-50 data-active:border-primary data-active:bg-primary data-active:text-primary-foreground data-active:hover:border-primary-hover data-active:hover:bg-primary-hover data-active:[&_span]:text-primary-foreground data-active:[&_svg]:text-primary-foreground data-[state=open]:border-ring",
              shown !== null && !disabled ? "pr-9" : "",
            )}
          >
            <CalendarRange
              aria-hidden="true"
              className={cn("size-4 shrink-0", shown ? "text-primary" : "text-subtle-foreground")}
            />
            <span className="shrink-0 text-muted-foreground">{label}</span>
            <span
              className={cn(
                "min-w-0 flex-1 truncate font-medium tabular-nums",
                shown ? "text-foreground" : "text-subtle-foreground",
              )}
            >
              {shownShort ?? placeholder}
            </span>
            {shown === null ? (
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground" />
            ) : null}
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            role="dialog"
            aria-labelledby={titleId}
            align="start"
            sideOffset={6}
            collisionPadding={8}
            onOpenAutoFocus={(event) => event.preventDefault()}
            className="menu-panel z-(--z-popover) max-h-(--radix-popover-content-available-height) w-[min(21rem,calc(100vw-1rem))] overflow-x-hidden overflow-y-auto overscroll-contain rounded-2xl border bg-popover text-popover-foreground shadow-lg md:w-auto"
            data-testid="date-range-picker"
          >
            <h2 id={titleId} className="sr-only">
              Tarih aralığı seç
            </h2>
            <div className="flex flex-col md:flex-row">
              <ul
                aria-label="Hazır aralıklar"
                className="flex gap-1.5 overflow-x-auto border-b bg-muted/40 p-2 md:w-36 md:flex-col md:gap-0.5 md:overflow-visible md:border-r md:border-b-0 md:p-2"
              >
                {PRESETS.map((preset) => {
                  const active = preset === activePreset;
                  return (
                    <li key={preset.label} className="shrink-0">
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          const [a, b] = preset.range(today);
                          commit(a, b);
                        }}
                        className={cn(
                          "w-full rounded-lg px-3 py-1.5 text-left text-sm whitespace-nowrap transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          active
                            ? "bg-primary font-medium text-primary-foreground"
                            : "text-foreground hover:bg-card md:hover:bg-muted",
                        )}
                      >
                        {preset.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="grid gap-2 p-3">
                <div
                  ref={gridsRef}
                  className="relative flex gap-6"
                  onKeyDown={onKeyDown}
                  onMouseLeave={() => anchor !== null && setHover(anchor)}
                >
                  <button
                    type="button"
                    aria-label="Önceki ay"
                    onClick={() => setView(addMonths(view, -1))}
                    className={NAV_BUTTON + " left-0"}
                  >
                    <ChevronLeft aria-hidden="true" className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Sonraki ay"
                    onClick={() => setView(addMonths(view, 1))}
                    className={NAV_BUTTON + " right-0"}
                  >
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </button>
                  {months.map((month, index) => (
                    <MonthGrid
                      key={formatYmd(month)}
                      id={`${id}-month-${index}`}
                      month={month}
                      className={index === 0 ? "hidden md:block" : undefined}
                      focus={focus}
                      today={today}
                      rangeStart={rangeStart}
                      rangeEnd={rangeEnd}
                      blocked={blocked}
                      onPick={pick}
                      onHover={(day) => {
                        if (anchor !== null && !blocked(day)) setHover(day);
                      }}
                    />
                  ))}
                </div>
                <div className="flex min-h-9 items-center justify-between gap-3 border-t pt-2 text-sm">
                  <p aria-live="polite" className="text-muted-foreground tabular-nums">
                    {anchor !== null ? (
                      <>
                        <span className="font-medium text-foreground">{displayYmd(anchor)}</span> —
                        bitiş gününü seçin
                      </>
                    ) : shown !== null ? (
                      <span className="font-medium text-foreground">{shown}</span>
                    ) : (
                      "Başlangıç gününü seçin"
                    )}
                  </p>
                  {shown !== null || anchor !== null ? (
                    <button
                      type="button"
                      onClick={() => {
                        onValueChange({ from: "", to: "" });
                        setAnchor(null);
                        setHover(null);
                        setOpen(false);
                      }}
                      className="rounded-md px-2 py-1 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      Temizle
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {shown !== null && !disabled ? (
        <button
          type="button"
          aria-label="Tarih filtresini temizle"
          onClick={() => onValueChange({ from: "", to: "" })}
          className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-primary-foreground/80 hover:bg-white/15 hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

const NAV_BUTTON =
  "absolute top-0 z-[1] inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

function MonthGrid({
  id,
  month,
  className,
  focus,
  today,
  rangeStart,
  rangeEnd,
  blocked,
  onPick,
  onHover,
}: {
  readonly id: string;
  readonly month: Ymd;
  readonly className?: string;
  readonly focus: Ymd;
  readonly today: Ymd;
  readonly rangeStart: Ymd | null;
  readonly rangeEnd: Ymd | null;
  readonly blocked: (day: Ymd) => boolean;
  readonly onPick: (day: Ymd) => void;
  readonly onHover: (day: Ymd) => void;
}) {
  const labelId = `${id}-label`;
  const weeks = monthWeeks(month).filter((week) => week.some((day) => day.m === month.m));
  const inRange = (day: Ymd) =>
    rangeStart !== null &&
    rangeEnd !== null &&
    compareDay(day, rangeStart) >= 0 &&
    compareDay(day, rangeEnd) <= 0;

  return (
    <div className={className}>
      <p id={labelId} className="mb-2 flex h-8 items-center justify-center text-sm font-semibold">
        {MONTHS[month.m - 1]} {month.y}
      </p>
      <table role="grid" aria-labelledby={labelId} className="border-collapse">
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th
                key={day.long}
                scope="col"
                abbr={day.long}
                className="pb-1 text-center text-[0.6875rem] font-medium text-subtle-foreground"
              >
                {day.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={formatYmd(week[0]!)}>
              {week.map((day, column) => {
                if (day.m !== month.m) {
                  return <td key={formatYmd(day)} role="gridcell" className="p-0" />;
                }
                const isStart = sameDay(day, rangeStart);
                const isEnd = sameDay(day, rangeEnd);
                const within = inRange(day);
                const edge = isStart || isEnd;
                const disabled = blocked(day);
                const isToday = sameDay(day, today);
                const focused = sameDay(day, focus);
                const firstOfRow = column === 0 || day.d === 1;
                const lastOfRow = column === 6 || day.d === lastDayOfMonth(day).d;
                return (
                  <td
                    key={formatYmd(day)}
                    role="gridcell"
                    aria-selected={within}
                    className={cn(
                      "p-0 py-0.5 text-center",
                      within && "bg-primary-light",
                      within && (isStart || firstOfRow) && "rounded-l-lg",
                      within && (isEnd || lastOfRow) && "rounded-r-lg",
                    )}
                  >
                    <button
                      type="button"
                      tabIndex={focused ? 0 : -1}
                      data-focus={focused || undefined}
                      aria-label={longDayLabel(day)}
                      aria-current={isToday ? "date" : undefined}
                      aria-disabled={disabled || undefined}
                      onClick={() => onPick(day)}
                      onMouseEnter={() => onHover(day)}
                      onFocus={() => onHover(day)}
                      className={cn(
                        "inline-flex size-10 items-center justify-center rounded-lg text-sm tabular-nums transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:size-9",
                        edge
                          ? "bg-primary font-semibold text-primary-foreground shadow-xs hover:bg-primary-hover"
                          : within
                            ? "text-primary-dark hover:bg-primary/15"
                            : "text-foreground hover:bg-muted",
                        isToday &&
                          !edge &&
                          "font-semibold text-primary ring-1 ring-primary/40 ring-inset",
                        disabled && "cursor-not-allowed opacity-35 hover:bg-transparent",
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
    </div>
  );
}
