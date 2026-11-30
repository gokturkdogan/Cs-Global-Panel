import { CloudAlert } from "lucide-react";

import { messages } from "@/lib/messages";

import { RetryButton } from "./retry-button";

type ErrorStateProps = {
  readonly title?: string;
  readonly description?: string;
  readonly onRetry?: () => void;
};

/** Veri yüklenemedi durumu (boş durumdan ayrı): Türkçe genel mesaj + "Tekrar dene". İç ayrıntı yok. */
export function ErrorState({
  title = messages.dashboard.loadFailedTitle,
  description = messages.dashboard.loadFailedDescription,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      data-state="error"
      className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-destructive/25 bg-card px-4 py-10 text-center shadow-sm"
    >
      <span
        aria-hidden="true"
        className="mb-1 inline-flex size-12 items-center justify-center rounded-2xl bg-destructive-soft text-destructive-strong"
      >
        <CloudAlert className="size-6" />
      </span>
      <p className="text-base font-semibold text-foreground">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{description}</p>
      <div className="mt-2">
        <RetryButton onRetry={onRetry} />
      </div>
    </div>
  );
}
