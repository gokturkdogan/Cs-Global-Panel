"use client";

import { ChevronRight, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";

import { TrainingVideoIllustration } from "@/components/illustrations/illustrations";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Oynatıcı ekranı çizimi — düğme kapağı (yerel satır içi SVG, marka renkleri). */
function VideoArt({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
      <rect
        x="2"
        y="2"
        width="60"
        height="36"
        rx="6"
        className="fill-processing-soft stroke-processing"
        strokeWidth="2"
      />
      <rect x="8" y="30" width="48" height="3" rx="1.5" className="fill-processing/25" />
      <rect x="8" y="30" width="20" height="3" rx="1.5" className="fill-processing" />
      <circle cx="32" cy="17" r="9" className="fill-processing" />
      <path d="M29.5 12.5v9l7-4.5z" className="fill-white" />
    </svg>
  );
}

/**
 * D-195: adım başına kısa personel eğitim videosu — küçük "Eğitim videosu" düğmesi + modalda `<video>`
 * (otomatik oynatma yok). Dosya `public/videos/staff/` altında yoksa "Video yakında eklenecek." gösterilir;
 * dosya eklenince kod değişikliği gerekmeden oynar.
 */
export function StepVideoDialog({ title, src }: { readonly title: string; readonly src: string }) {
  const [missing, setMissing] = useState(false);
  return (
    <Dialog.Root
      onOpenChange={(open) => {
        if (!open) setMissing(false);
      }}
    >
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="group flex w-full items-center gap-2.5 rounded-lg border bg-muted/40 p-1.5 pr-2.5 text-left transition-colors duration-(--duration-fast) hover:border-border-strong hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="grid h-13 w-20 shrink-0 place-items-center overflow-hidden rounded-md bg-card shadow-xs">
            <VideoArt className="h-10.5 w-auto transition-transform duration-(--duration-fast) group-hover:scale-105" />
          </span>
          <span className="grid min-w-0 flex-1">
            <span className="text-[0.6875rem] font-semibold group-hover:underline">
              Eğitim videosunu izle
            </span>
            <span className="truncate text-[0.625rem] text-muted-foreground">
              Adım adım kısa anlatım
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
        <Dialog.Content className="dialog-panel fixed top-1/2 left-1/2 z-50 grid w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 gap-3 rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6">
          <Dialog.Title className="pr-8 text-lg leading-7 font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="sr-only">Personel eğitim videosu.</Dialog.Description>
          <div
            className={cn(
              "grid aspect-video items-center justify-center overflow-hidden rounded-xl",
              missing ? "bg-processing-soft/40" : "bg-ink",
            )}
          >
            {missing ? (
              <div className="grid justify-items-center gap-2 px-6 text-center">
                <TrainingVideoIllustration className="w-24" />
                <p className="text-sm text-muted-foreground">Video yakında eklenecek.</p>
              </div>
            ) : (
              <video
                key={src}
                src={src}
                controls
                playsInline
                preload="metadata"
                className="size-full"
                onError={() => setMissing(true)}
              />
            )}
          </div>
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
