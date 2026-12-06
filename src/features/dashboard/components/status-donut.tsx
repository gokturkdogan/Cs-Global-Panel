"use client";

import { PieChart } from "lucide-react";
import { useState, type PointerEvent } from "react";

import type { Tone } from "@/components/ui/tone";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@/config/statuses";
import { APPLICATION_STATUS_PRESENTATION } from "@/features/applications/domain/status-labels";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

import { SectionCard } from "./section-card";

type Counts = Readonly<Record<ApplicationStatus, number>>;

const RADIUS = 70;
const STROKE = 20;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** Dilimler arası yüzey boşluğu (dataviz: 2 px). */
const GAP = 2;

const percent = (value: number, total: number) => `%${Math.round((value / total) * 100)}`;

type Hover = { readonly status: ApplicationStatus; readonly x: number; readonly y: number };

/** D-212: halka/nokta rengi statü rozetinin tonu; nötr ton halkada görünür olsun diye bir kademe koyu. */
const RING: Record<Tone, string> = {
  neutral: "stroke-subtle-foreground",
  info: "stroke-info",
  processing: "stroke-processing",
  success: "stroke-success",
  warning: "stroke-warning",
  destructive: "stroke-destructive",
};
const SWATCH: Record<Tone, string> = {
  neutral: "fill-subtle-foreground",
  info: "fill-info",
  processing: "fill-processing",
  success: "fill-success",
  warning: "fill-warning",
  destructive: "fill-destructive",
};

/**
 * Genel Bakış statü dağılımı (D-211/D-212): TÜM statüler, süreç sırasıyla; her statü bir dilim ve rengi
 * uygulamadaki statü rozetinin rengi (ör. düzeltme sarı, tamamlandı yeşil, iptal kırmızı). Ortada toplam
 * (= tüm başvurular). Dilimin üzerine gelince imleci izleyen küçük tooltip: statü adı + sayı + oran.
 * Yanda başvurusu olan statülerin lejantı (renk + ad + sayı + oran) — kimlik yalnızca renge bırakılmaz.
 */
export function StatusDonut({ counts }: { readonly counts: Counts }) {
  const [hover, setHover] = useState<Hover | null>(null);
  const slices = APPLICATION_STATUSES.map((status) => ({
    status,
    tone: APPLICATION_STATUS_PRESENTATION[status].tone,
    value: counts[status],
  })).filter((slice) => slice.value > 0);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const gap = slices.length > 1 ? GAP : 0;
  const segments = slices.map((slice, index) => {
    const offset = slices
      .slice(0, index)
      .reduce((sum, item) => sum + (item.value / total) * CIRCUMFERENCE, 0);
    const length = (slice.value / total) * CIRCUMFERENCE;
    return { ...slice, offset, length: Math.max(length - gap, 0.5) };
  });

  const track = (status: ApplicationStatus) => (event: PointerEvent<SVGCircleElement>) => {
    const box = event.currentTarget.ownerSVGElement?.parentElement?.getBoundingClientRect();
    if (!box) return;
    setHover({ status, x: event.clientX - box.left, y: event.clientY - box.top });
  };
  const hovered = hover ? segments.find((segment) => segment.status === hover.status) : undefined;

  return (
    <SectionCard
      id="status-donut-title"
      title="Statü dağılımı"
      description="Tüm başvuruların statülere göre dağılımı"
      icon={
        <span
          aria-hidden="true"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary"
        >
          <PieChart className="size-[1.125rem]" />
        </span>
      }
    >
      <div
        className="grid items-center gap-6 px-5 pb-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:px-6"
        data-testid="status-donut"
      >
        <figure className="relative mx-auto size-48 shrink-0" onPointerLeave={() => setHover(null)}>
          <svg
            viewBox="0 0 180 180"
            className="size-full"
            role="img"
            aria-label={`Statü dağılımı: toplam ${formatCount(total)} başvuru`}
          >
            <circle
              cx="90"
              cy="90"
              r={RADIUS}
              fill="none"
              strokeWidth={STROKE}
              className="stroke-muted"
            />
            <g transform="rotate(-90 90 90)">
              {segments.map((segment) => (
                <circle
                  key={segment.status}
                  cx="90"
                  cy="90"
                  r={RADIUS}
                  fill="none"
                  strokeWidth={hover?.status === segment.status ? STROKE + 4 : STROKE}
                  strokeDasharray={`${segment.length} ${CIRCUMFERENCE - segment.length}`}
                  strokeDashoffset={-segment.offset}
                  className={cn(
                    "cursor-pointer transition-[stroke-width,opacity] duration-(--duration-fast)",
                    RING[segment.tone],
                    hover !== null && hover.status !== segment.status && "opacity-55",
                  )}
                  onPointerEnter={track(segment.status)}
                  onPointerMove={track(segment.status)}
                  data-testid={`donut-${segment.status}`}
                />
              ))}
            </g>
          </svg>
          <figcaption className="pointer-events-none absolute inset-0 grid place-content-center text-center">
            <span className="text-3xl leading-9 font-semibold tracking-tight tabular-nums">
              {formatCount(total)}
            </span>
            <span className="text-xs text-muted-foreground">başvuru</span>
          </figcaption>
          {hover && hovered ? (
            <div
              role="tooltip"
              className="pointer-events-none absolute z-10 grid min-w-32 -translate-x-1/2 -translate-y-[calc(100%+10px)] gap-0.5 rounded-lg border bg-card px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md"
              ref={(node) => {
                // CSP satır içi `style` özniteliğine izin vermez; konum CSSOM ile verilir.
                if (node) {
                  node.style.left = `${hover.x}px`;
                  node.style.top = `${hover.y}px`;
                }
              }}
              data-testid="donut-tooltip"
            >
              <span className="flex items-center gap-1.5 font-medium">
                <svg aria-hidden="true" viewBox="0 0 10 10" className="size-2.5 shrink-0">
                  <circle cx="5" cy="5" r="5" className={SWATCH[hovered.tone]} />
                </svg>
                {APPLICATION_STATUS_PRESENTATION[hovered.status].label}
              </span>
              <span className="text-muted-foreground tabular-nums">
                <span className="font-semibold text-foreground">{formatCount(hovered.value)}</span>{" "}
                başvuru · {percent(hovered.value, total)}
              </span>
            </div>
          ) : null}
        </figure>

        {segments.length > 0 ? (
          <ul className="grid gap-x-6 gap-y-1.5 md:grid-cols-2" data-testid="status-donut-legend">
            {segments.map((segment) => (
              <li key={segment.status} className="flex min-w-0 items-center gap-2 text-sm">
                <svg aria-hidden="true" viewBox="0 0 10 10" className="size-2.5 shrink-0">
                  <circle cx="5" cy="5" r="5" className={SWATCH[segment.tone]} />
                </svg>
                <span className="min-w-0 flex-1 truncate">
                  {APPLICATION_STATUS_PRESENTATION[segment.status].label}
                </span>
                <span className="font-semibold tabular-nums">{formatCount(segment.value)}</span>
                <span className="w-9 text-right text-xs text-subtle-foreground tabular-nums">
                  {percent(segment.value, total)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Henüz başvuru yok.</p>
        )}
      </div>
    </SectionCard>
  );
}
