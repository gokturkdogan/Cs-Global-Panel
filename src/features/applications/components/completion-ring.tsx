import { cn } from "@/lib/utils";

const RADIUS = 26;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Kompakt SVG ilerleme halkası (PHASE 13.2). Dekoratiftir (`aria-hidden`): aynı değer yanında metin olarak ve
 * erişilebilir `progressbar` üzerinde bulunur. Değer verilen gerçek yüzdedir; dolgu nitelikle çizilir
 * (satır içi stil yok — CSP).
 */
export function CompletionRing({
  percent,
  caption,
  className,
}: {
  readonly percent: number;
  readonly caption: string;
  readonly className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = CIRCUMFERENCE * (1 - clamped / 100);
  return (
    <div aria-hidden="true" className={cn("relative size-24 shrink-0", className)}>
      <svg viewBox="0 0 64 64" className="size-full -rotate-90">
        <circle cx="32" cy="32" r={RADIUS} strokeWidth="6" fill="none" className="stroke-muted" />
        <circle
          cx="32"
          cy="32"
          r={RADIUS}
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={offset}
          className={cn(
            "cs-ring-value",
            clamped === 100
              ? "stroke-success"
              : clamped === 0
                ? "stroke-transparent"
                : "stroke-primary",
          )}
        />
      </svg>
      <span className="absolute inset-0 grid place-content-center text-center leading-none">
        <span className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
          %{clamped}
        </span>
        <span className="mt-1 text-[0.6875rem] text-subtle-foreground">{caption}</span>
      </span>
    </div>
  );
}
