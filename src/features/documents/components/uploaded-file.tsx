import { Check, Download, FileText, Hourglass, X, type LucideIcon } from "lucide-react";

import { TONE, type Tone } from "@/components/ui/tone";
import type { DocumentStatus } from "@/config/statuses";
import { DOCUMENT_STATUS_PRESENTATION } from "@/features/applications/domain/document-status-labels";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

export type ReviewMark = "approved" | "pending" | "rejected";

const MARK: Record<
  ReviewMark,
  { readonly icon: LucideIcon; readonly tone: Tone; readonly border: string }
> = {
  approved: { icon: Check, tone: "success", border: "border-2 border-success bg-success-soft/30" },
  pending: {
    icon: Hourglass,
    tone: "warning",
    border: "border-2 border-warning bg-warning-soft/30",
  },
  rejected: {
    icon: X,
    tone: "destructive",
    border: "border-2 border-destructive bg-destructive-soft/30",
  },
};

const ICON_BORDER: Partial<Record<Tone, string>> = {
  success: "border-success",
  warning: "border-warning",
  destructive: "border-destructive",
};

/** Yüklenmiş dosyanın inceleme işareti (D-166): onay ✓ / bekliyor ⧗ / düzeltme ✗. */
export function reviewMarkOf(status: DocumentStatus): ReviewMark {
  if (status === "APPROVED") return "approved";
  if (status === "REVISION_REQUIRED") return "rejected";
  return "pending";
}

/** Kartın duruma göre ince kenarlığı (yeşil / sarı / kırmızı). */
export function reviewBorderClass(mark: ReviewMark): string {
  return MARK[mark].border;
}

/** Kartın sağ üst köşesindeki durum işareti; statü etiketiyle adlandırılır (renk tek başına anlam taşımaz). */
export function ReviewMarkIcon({
  status,
  size,
  className,
}: {
  readonly status: DocumentStatus;
  readonly size: "compact" | "large";
  readonly className?: string;
}) {
  const { icon: Icon, tone } = MARK[reviewMarkOf(status)];
  const label = DOCUMENT_STATUS_PRESENTATION[status].label;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center justify-center rounded-full border-2 shadow-xs",
        TONE[tone].tile,
        ICON_BORDER[tone],
        size === "large" ? "size-8" : "size-7",
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        strokeWidth={2.75}
        className={size === "large" ? "size-[1.125rem]" : "size-4"}
      />
    </span>
  );
}

/** Karar durumu metni (kalıcı gösterim; bildirim değil): "Onaylandı" yeşil, "Düzeltme istendi" kırmızı. */
export function ReviewStatusText({ status }: { readonly status: DocumentStatus }) {
  const mark = reviewMarkOf(status);
  if (mark === "pending") return null;
  const { tone } = MARK[mark];
  return (
    <p
      className={cn(
        "text-sm font-semibold",
        mark === "approved" ? "text-success-strong" : "text-destructive-strong",
      )}
      data-testid="review-status-text"
      data-tone={tone}
    >
      {mark === "approved" ? "Onaylandı" : "Düzeltme istendi"}
    </p>
  );
}

/**
 * Yüklenmiş (ACTIVE) dosya satırı — personel ve müşteri kartlarında ortak (D-166): satırın tamamı indirme
 * bağlantısıdır (dosya adı + indirme ikonu). Versiyon, boyut, tarih, geçmiş ve görüntüleyici yoktur.
 * Düz `<a download>` (ön-getirme yok — D-137).
 */
export function UploadedFile({
  filename,
  downloadHref,
  size,
  testId,
}: {
  readonly filename: string;
  readonly downloadHref: string;
  readonly size: "compact" | "large";
  readonly testId: string;
}) {
  const large = size === "large";
  return (
    <a
      href={downloadHref}
      download=""
      rel="noopener noreferrer"
      title={`${filename} — ${messages.files.download}`}
      className={cn(
        "group flex min-w-0 items-center gap-2.5 rounded-xl border bg-card shadow-xs transition-colors duration-(--duration-fast) hover:border-border-strong hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        large ? "min-h-12 p-3" : "min-h-10 px-3 py-2",
      )}
      data-testid={testId}
    >
      <FileText
        aria-hidden="true"
        className={cn("shrink-0 text-destructive-strong", large ? "size-5" : "size-4")}
      />
      <span
        className={cn(
          "min-w-0 flex-1 truncate font-medium group-hover:underline",
          large ? "text-base" : "text-sm",
        )}
      >
        {filename}
        <span className="sr-only"> — {messages.files.download}</span>
      </span>
      <Download
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
      />
    </a>
  );
}
