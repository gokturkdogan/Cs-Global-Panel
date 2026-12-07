import {
  Ban,
  BadgeCheck,
  CalendarCheck,
  CalendarClock,
  CalendarCog,
  CalendarHeart,
  Check,
  PhoneCall,
  Presentation,
  TicketsPlane,
  ClipboardPen,
  FilePen,
  FileSearch,
  FileUp,
  FolderPlus,
  Receipt,
  UserRoundPlus,
  type LucideIcon,
} from "lucide-react";

import { TONE, type Tone } from "@/components/ui/tone";
import type { ApplicationStatus } from "@/config/statuses";
import {
  processProgress,
  type JourneyAudience,
  type ProcessStepLabel,
} from "@/features/customer-portal/domain/progress";
import { cn } from "@/lib/utils";

/**
 * Başvuru yolculuğu göstergesi (PHASE 13.2 — DESIGN_SYSTEM §0.7). Personel detayı ve müşteri portalı AYNI
 * bileşeni ve AYNI ilerleme modelini (BR §11.1 — `processProgress`) kullanır; bileşen hiçbir hesap üretmez:
 * - Aşama durumları yalnızca mevcut statüden; geri dönülen/yeniden açılan başvuru da mevcut statüsünün
 *   satırına göre çizilir (geçmişte tamamlanmış ama artık geçerli olmayan aşama "tamamlandı" görünmez).
 * - `REVISION_REQUIRED`: 2. aşama aktif + amber "Düzeltme bekleniyor" (model kuralı).
 * - `DOCUMENTS_APPROVED` (eski kayıtlar): 1–3 tamam, 4 "Sırada" (aktif aşama yok — sahte ilerleme yok).
 * - `CANCELLED`: aşama göstergesi yerine bilgi kartı (iptal "tamamlandı" gibi görünmez).
 * Salt görseldir: tıklanamaz, statü değiştirmez. Aktif aşama `aria-current="step"`; durum metinle verilir.
 */
const STEP_ICON: Record<ProcessStepLabel, LucideIcon> = {
  "Kayıt Oluşturuldu": FolderPlus,
  "Evrak Yükleme": FileUp,
  "Evrak İnceleme": FileSearch,
  "DS-160": ClipboardPen,
  "Randevu Hesabı": UserRoundPlus,
  "Vize Harcı": Receipt,
  "Randevu Tarihi": CalendarClock,
  "Randevu Alma": CalendarCheck,
  "Hazırlık Planlaması": CalendarCog,
  Prova: Presentation,
  Rezervasyonlar: TicketsPlane,
  "Randevu Günü": CalendarHeart,
  "Geri Bildirim": PhoneCall,
  Tamamlandı: BadgeCheck,
};

type Layout = "portal" | "staff";

/** D-219: portal müşteri aşamalarını (11), personel tüm iş akışını (14) gösterir. */
const AUDIENCE: Record<Layout, JourneyAudience> = { portal: "customer", staff: "staff" };

/**
 * Yatay düzene geçiş: personel (14 aşama) `md`'den itibaren yatay. D-222: portal (11 aşama) üst bilgi kartında,
 * yalnızca `xl`'den itibaren yatay (aşama başına ≥ ~100px — "Rezervasyonlar" gibi tek kelimelik adlar sığar);
 * daha darda kompakt dikey zaman çizelgesi (taşma/üst üste binme yok).
 */
const HORIZONTAL = {
  portal: {
    list: "xl:grid-cols-11 xl:gap-1",
    item: "xl:flex-col xl:items-center xl:gap-2 xl:pb-0 xl:text-center",
    vertical: "xl:hidden",
    horizontal: "hidden xl:block",
  },
  staff: {
    list: "md:grid-cols-14 md:gap-1",
    item: "md:flex-col md:items-center md:gap-1.5 md:pb-0 md:text-center",
    vertical: "md:hidden",
    horizontal: "hidden md:block",
  },
} as const;

/**
 * Boyut: portal (müşteri) kompakt dikey çizelge — yalnızca aktif aşamanın altında durum metni görünür,
 * diğerlerinin durumu ekran okuyucuya metinle verilir (D-220); personel detayı kompakt — durum renk + ikon +
 * `aria-current` ile anlaşılır, adım altı metin yok (D-164 ek 9).
 */
const SIZE = {
  portal: {
    item: "gap-3 pb-3.5",
    node: "size-9",
    icon: "size-[1.125rem]",
    vLine: "top-10 bottom-0.5 left-[1.0625rem]",
    hLine: "top-[1.0625rem] right-[calc(50%+1.5rem)] left-[calc(-50%+1.5rem)]",
    text: "gap-0.5 pt-2 xl:pt-0",
    label: "text-[0.9375rem] leading-5 font-semibold xl:text-[0.8125rem] xl:leading-4",
    stateText: "current",
  },
  // D-200: personel detayı daha kompakt — küçük düğüm/ikon, küçük etiket (oranlar korunur).
  staff: {
    item: "gap-4 pb-6",
    node: "size-7",
    icon: "size-3.5",
    vLine: "top-8 bottom-1 left-[0.875rem]",
    hLine: "top-3.5 right-[calc(50%+1.25rem)] left-[calc(-50%+1.25rem)]",
    text: "gap-0 pt-0.5",
    label: "text-[0.6875rem] leading-tight font-medium",
    stateText: "none",
  },
} as const;

export type JourneySummary =
  | { readonly kind: "cancelled" }
  | {
      readonly kind: "steps";
      readonly done: number;
      readonly total: number;
      /** Aktif ya da sıradaki aşama adı (tümü bittiyse null). */
      readonly focus: string | null;
      readonly focusIsCurrent: boolean;
      readonly revision: boolean;
    };

/** Özet metin verisi — yalnızca `processProgress` çıktısından (yeni hesap yok). */
export function journeySummary(
  status: ApplicationStatus,
  audience: JourneyAudience = "staff",
): JourneySummary {
  const progress = processProgress(status, audience);
  if (progress.kind === "cancelled") return { kind: "cancelled" };
  const done = progress.steps.filter((step) => step.state === "done").length;
  const current = progress.steps.find((step) => step.state === "current");
  const next = progress.steps.find((step) => step.state === "upcoming");
  return {
    kind: "steps",
    done,
    total: progress.steps.length,
    focus: current?.label ?? next?.label ?? null,
    focusIsCurrent: current !== undefined,
    revision: progress.revision,
  };
}

/** D-183: Vize Harcı alt statüsü — aktif adımın ikon rengi ve altındaki küçük rozet (yalnızca personel). */
export type JourneySubStatus = { readonly label: string; readonly tone: Tone };

const SUB_STATUS_NODE: Partial<Record<Tone, string>> = {
  warning: "bg-warning text-white",
  info: "bg-info text-white",
  success: "bg-success text-white",
};

export function JourneyTrack({
  status,
  layout,
  subStatus,
}: {
  readonly status: ApplicationStatus;
  readonly layout: Layout;
  readonly subStatus?: JourneySubStatus | null;
}) {
  const progress = processProgress(status, AUDIENCE[layout]);
  if (progress.kind === "cancelled") return null;
  const h = HORIZONTAL[layout];
  const size = SIZE[layout];
  return (
    <ol className={cn("grid", h.list)} data-testid="process-steps">
      {progress.steps.map((step, index) => {
        const Icon = STEP_ICON[step.label];
        const revisionHere = progress.revision && step.state === "current";
        const sub = step.state === "current" ? (subStatus ?? null) : null;
        const previous = progress.steps[index - 1];
        const last = index === progress.steps.length - 1;
        const reached = step.state !== "upcoming";
        return (
          <li
            key={step.label}
            aria-current={step.state === "current" ? "step" : undefined}
            data-state={step.state}
            className={cn("relative flex min-w-0 items-start last:pb-0", size.item, h.item)}
          >
            {/* Dikey bağlantı (dar ekran): bu düğümden bir sonrakine. */}
            {last ? null : (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute w-0.5 rounded-full",
                  size.vLine,
                  h.vertical,
                  progress.steps[index + 1]!.state !== "upcoming"
                    ? "bg-success"
                    : "bg-[repeating-linear-gradient(to_bottom,var(--border-strong)_0_4px,transparent_4px_8px)]",
                )}
              />
            )}
            {/* Yatay bağlantı (geniş ekran): önceki düğümden bu düğüme. */}
            {previous ? (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute h-0.5 rounded-full",
                  size.hLine,
                  h.horizontal,
                  reached
                    ? step.state === "done"
                      ? "bg-success"
                      : revisionHere
                        ? "bg-linear-to-r from-success to-warning"
                        : "bg-linear-to-r from-success to-primary"
                    : "bg-[repeating-linear-gradient(to_right,var(--border-strong)_0_4px,transparent_4px_8px)]",
                )}
              />
            ) : null}
            <span
              aria-hidden="true"
              className={cn(
                "relative z-[1] inline-flex shrink-0 items-center justify-center rounded-full transition-[background-color,box-shadow] duration-(--duration-slow)",
                step.state === "done" && "bg-success text-white shadow-xs",
                step.state === "current" &&
                  (revisionHere
                    ? "cs-step-warning bg-warning text-white"
                    : sub
                      ? (SUB_STATUS_NODE[sub.tone] ?? "bg-primary text-primary-foreground")
                      : "cs-step-current bg-primary text-primary-foreground"),
                step.state === "upcoming" &&
                  "border-2 border-dashed border-border-strong bg-card text-subtle-foreground",
                size.node,
              )}
            >
              {step.state === "done" ? (
                <Check className={size.icon} strokeWidth={2.5} />
              ) : revisionHere ? (
                <FilePen className={size.icon} />
              ) : (
                <Icon className={size.icon} />
              )}
            </span>
            <span className={cn("grid min-w-0", size.text)}>
              <span
                className={cn(
                  size.label,
                  step.state === "upcoming" ? "text-muted-foreground" : "text-foreground",
                  size.stateText === "none" && revisionHere && "text-warning-strong",
                )}
              >
                {step.label}
              </span>
              {sub ? (
                <span
                  className={cn(
                    "mt-0.5 w-fit rounded-full px-1.5 text-[0.625rem] leading-4 font-medium whitespace-nowrap ring-1 ring-inset md:mx-auto",
                    TONE[sub.tone].soft,
                  )}
                  data-testid="visa-fee-sub-status"
                >
                  {sub.label}
                </span>
              ) : null}
              {size.stateText !== "none" ? (
                <span
                  className={cn(
                    "text-sm",
                    // D-220: portalda yalnızca aktif aşamanın durumu görünür; diğerleri ekran okuyucu için.
                    step.state !== "current" && "sr-only",
                    step.state === "done" && "text-success-strong",
                    step.state === "current" &&
                      (revisionHere
                        ? "font-medium text-warning-strong"
                        : "font-medium text-primary"),
                    step.state === "upcoming" && "text-subtle-foreground",
                  )}
                >
                  {step.state === "done"
                    ? "Tamamlandı"
                    : step.state === "current"
                      ? revisionHere
                        ? "Düzeltme bekleniyor"
                        : "Devam ediyor"
                      : "Sırada"}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Aşama özeti şeridi: "5 aşamadan 2'si tamamlandı" + ince çubuk. Çubuk YALNIZCA tamamlanan aşama sayısını
 * çizer (yarım/tahmini değer yok) ve dekoratiftir; metin aynı bilgiyi taşır. `progressbar` rolü kullanılmaz:
 * müşteri portalındaki tek ilerleme çubuğu evrak yükleme ilerlemesidir (karışmasın diye).
 */
export function JourneyMeter({
  status,
  compact = false,
}: {
  readonly status: ApplicationStatus;
  /** Personel detayı: yalnızca "N/14 aşama tamamlandı" + ince çubuk (D-164 ek 9). Tam hâli portal (D-219). */
  readonly compact?: boolean;
}) {
  const summary = journeySummary(status, compact ? "staff" : "customer");
  if (summary.kind === "cancelled") return null;
  const percent = (summary.done * 100) / summary.total;
  const bar = (
    <div
      aria-hidden="true"
      className={cn("overflow-hidden rounded-full bg-muted", compact ? "h-1" : "h-1.5")}
    >
      <svg className="block h-full w-full">
        <rect
          width={`${percent}%`}
          height="100%"
          rx={compact ? "2" : "3"}
          className="fill-success"
        />
      </svg>
    </div>
  );
  if (compact) {
    return (
      <div className="grid gap-1.5">
        <p className="text-xs text-subtle-foreground tabular-nums">
          {summary.done}/{summary.total} aşama tamamlandı
        </p>
        {bar}
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <p className="text-muted-foreground">
          {summary.focus === null ? (
            <span className="font-medium text-success-strong">Tüm aşamalar tamamlandı</span>
          ) : (
            <>
              {summary.focusIsCurrent ? "Şu anki aşama: " : "Sıradaki aşama: "}
              <span
                className={cn(
                  "font-semibold",
                  summary.revision ? "text-warning-strong" : "text-foreground",
                )}
              >
                {summary.focus}
              </span>
            </>
          )}
        </p>
        <p className="text-subtle-foreground tabular-nums">
          {summary.total} aşamadan {summary.done} tamamlandı
        </p>
      </div>
      {bar}
    </div>
  );
}

/** İptal edilmiş başvuru: aşama göstergesi yerine nötr bilgi (BR §11.1). */
export function JourneyCancelled({ children }: { readonly children: React.ReactNode }) {
  return (
    <div
      className="flex items-start gap-3 rounded-xl border border-destructive/20 bg-destructive-soft/60 p-4"
      data-testid="process-cancelled"
    >
      <span
        aria-hidden="true"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-destructive-strong ring-1 ring-destructive/20"
      >
        <Ban className="size-5" />
      </span>
      <div className="grid gap-0.5 pt-0.5 text-base text-foreground">{children}</div>
    </div>
  );
}
