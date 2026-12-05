"use client";

import { ChevronRight, Copy, Sparkles, X } from "lucide-react";
import { Dialog } from "radix-ui";

import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";
import { messages } from "@/lib/messages";

/** Sohbet balonu + parıltı çizimi — düğme kapağı (yerel satır içi SVG, marka renkleri). */
function PromptArt({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 6h36a5 5 0 0 1 5 5v14a5 5 0 0 1-5 5H22l-7 6v-6H8a5 5 0 0 1-5-5V11a5 5 0 0 1 5-5z"
        className="fill-info-soft stroke-info"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="10" y="13" width="26" height="3" rx="1.5" className="fill-info/60" />
      <rect x="10" y="20" width="18" height="3" rx="1.5" className="fill-info/35" />
      <path
        d="M54 8l1.8 4.2L60 14l-4.2 1.8L54 20l-1.8-4.2L48 14l4.2-1.8z"
        className="fill-processing"
      />
      <path
        d="M58 24l.9 2.1L61 27l-2.1.9L58 30l-.9-2.1L55 27l2.1-.9z"
        className="fill-processing/60"
      />
    </svg>
  );
}

/**
 * D-195: dilekçe adımı için örnek ChatGPT komutu — salt okunur (düzenlenemez), "Kopyala" ile panoya.
 * Komut yer tutucu içerir; gerçek müşteri verisi otomatik eklenmez (üçüncü taraf araca kişisel veri
 * gönderimi personelin bilinçli kararıdır).
 */
export function PromptDialog({
  title,
  prompt,
}: {
  readonly title: string;
  readonly prompt: string;
}) {
  const toast = useToast();
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="group flex w-full items-center gap-2.5 rounded-lg border bg-muted/40 p-1.5 pr-2.5 text-left transition-colors duration-(--duration-fast) hover:border-border-strong hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="grid h-13 w-20 shrink-0 place-items-center overflow-hidden rounded-md bg-card shadow-xs">
            <PromptArt className="h-10.5 w-auto transition-transform duration-(--duration-fast) group-hover:scale-105" />
          </span>
          <span className="grid min-w-0 flex-1">
            <span className="text-[0.6875rem] font-semibold group-hover:underline">
              Örnek ChatGPT komutu
            </span>
            <span className="truncate text-[0.625rem] text-muted-foreground">
              Kopyalayıp kullanın
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
        <Dialog.Content className="dialog-panel fixed top-1/2 left-1/2 z-50 grid max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6">
          <Dialog.Title className="flex items-center gap-2 pr-8 text-lg leading-7 font-semibold">
            <Sparkles aria-hidden="true" className="size-5 text-processing-strong" />
            {title}
          </Dialog.Title>
          <Dialog.Description className="text-sm text-muted-foreground">
            Komutu kopyalayıp ChatGPT&apos;ye yapıştırın; köşeli parantezli alanları danışanın
            bilgileriyle doldurun.
          </Dialog.Description>
          <pre
            className="max-h-80 overflow-auto rounded-lg border bg-muted/40 p-3 font-sans text-sm whitespace-pre-wrap text-foreground select-text"
            data-testid="petition-prompt"
          >
            {prompt}
          </pre>
          <Button
            type="button"
            variant="outline"
            className="h-10 w-fit"
            onClick={async () =>
              (await copyText(prompt))
                ? toast("success", messages.reservations.promptCopied)
                : toast("danger", messages.applications.copyFailed)
            }
          >
            <Copy aria-hidden="true" />
            Komutu kopyala
          </Button>
          <Dialog.Close asChild>
            <Button
              variant="ghost"
              size="icon-lg"
              className="absolute top-2.5 right-2"
              aria-label="Kapat"
            >
              <X aria-hidden="true" className="size-5" />
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
