import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type EmptyStateProps = {
  /** Küçük ikon (sade boş durumlar). */
  readonly icon?: LucideIcon;
  /** SVG illüstrasyon (PHASE 13.2 — anlamlı boş durumlar); verilirse ikonun yerine geçer. */
  readonly illustration?: ReactNode;
  readonly title: string;
  readonly description?: string;
  readonly action?: ReactNode;
};

/**
 * Boş durum: dekoratif illüstrasyon/ikon + başlık + açıklama + (varsa) gerçek aksiyon. Hata durumundan ayrıdır.
 */
export function EmptyState({
  icon: Icon,
  illustration,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div
      data-state="empty"
      className="cs-enter flex flex-col items-center justify-center gap-2 px-4 py-10 text-center"
    >
      {illustration ? (
        <div className="mb-2">{illustration}</div>
      ) : Icon ? (
        <span
          aria-hidden="true"
          className="mb-1 inline-flex size-12 items-center justify-center rounded-2xl bg-primary-light text-primary"
        >
          <Icon className="size-5" />
        </span>
      ) : null}
      <p className="text-base font-semibold tracking-tight text-foreground">{title}</p>
      {description ? <p className="max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
