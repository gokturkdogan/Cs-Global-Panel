import type { HTMLAttributes } from "react";

import { TONE, type Tone } from "@/components/ui/tone";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Segment = {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly tone: Tone;
};

/**
 * Segmentli çubuk + gösterge (PHASE 13.2). Yalnızca verilen gerçek sayıları çizer; `total` 0 ise hiçbir şey
 * çizmez (NaN/sıfıra bölme yok). Genişlikler SVG nitelikleriyle (satır içi stil yok — nonce'lu CSP).
 * Çubuk dekoratiftir (`aria-hidden`); aynı bilgi görünür gösterge listesinde metin olarak bulunur.
 * `bar` sarmalayıcıya ek nitelik (ör. `role="progressbar"`) çağıran tarafça verilebilir.
 */
export function SegmentedBar({
  label,
  total,
  segments,
  legend = true,
  className,
  barProps,
}: {
  readonly label: string;
  readonly total: number;
  readonly segments: readonly Segment[];
  readonly legend?: boolean;
  readonly className?: string;
  readonly barProps?: HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string>;
}) {
  if (total <= 0) return null;
  const visible = segments.filter((segment) => segment.value > 0);
  const drawn = visible.map((segment, index) => {
    const before = visible.slice(0, index).reduce((sum, item) => sum + item.value, 0);
    return {
      ...segment,
      start: (before * 100) / total,
      width: (segment.value * 100) / total,
    };
  });
  return (
    <div className={cn("grid gap-3", className)}>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" {...barProps}>
        <svg aria-hidden="true" className="block h-full w-full">
          {drawn.map((segment) => (
            <rect
              key={segment.key}
              x={`${segment.start}%`}
              width={`${segment.width}%`}
              height="100%"
              className={TONE[segment.tone].fill}
            />
          ))}
          {drawn.slice(1).map((segment) => (
            <rect
              key={`gap-${segment.key}`}
              x={`${segment.start}%`}
              width="2"
              height="100%"
              transform="translate(-1 0)"
              className="fill-card"
            />
          ))}
        </svg>
      </div>
      {legend ? (
        <ul aria-label={label} className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
          {segments.map((segment) => (
            <li
              key={segment.key}
              className="inline-flex items-center gap-1.5 text-muted-foreground"
            >
              <span
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-full", TONE[segment.tone].dot)}
              />
              {segment.label}
              <span className="font-semibold text-foreground tabular-nums">
                {formatCount(segment.value)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
