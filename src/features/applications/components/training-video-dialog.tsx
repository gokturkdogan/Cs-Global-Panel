"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";

import {
  TrainingVideoBannerIllustration,
  TrainingVideoIllustration,
} from "@/components/illustrations/illustrations";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Personel eğitim videosu dosya yolu (repo içi statik dosya — `public/videos/staff/`). Dosya henüz
 * eklenmedi; eklenince bu yoldan otomatik oynatılır, kod değişikliği gerekmez.
 */
const TRAINING_VIDEO_SRC = "/videos/staff/ds160-egitim.mp4";

/**
 * DS-160 personel eğitim videosu (D-172): ince kenarlıklı tek buton/item — üstte kutunun oranına özel
 * çizilmiş kapak (`TrainingVideoBannerIllustration`; oynatma simgesi çizimin içinde, ayrı bir rozet yok),
 * hemen altında başlık. Tıklanınca modalda `<video>` açılır (otomatik oynatma yok). Video dosyası henüz
 * repoda değil — yükleme hatası yakalanıp yerine illüstrasyonlu bir "yakında" mesajı gösterilir; dosya
 * `TRAINING_VIDEO_SRC` yoluna eklendiğinde başka bir değişiklik gerekmeden oynatma çalışır.
 */
export function TrainingVideoDialog() {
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
          className="group grid w-full gap-1.5 rounded-xl border p-2 text-center transition-colors duration-(--duration-fast) hover:border-border-strong hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          data-testid="training-video-trigger"
        >
          {/* Bu kutunun (geniş/kısa) oranına özel çizilmiş kapak — oynatma simgesi çizimin içinde;
              ayrıca bir ikon/rozet gerekmez, kırpma yapılmadığı için şekiller yarım kalmaz. */}
          <span className="grid aspect-[4.5/1] w-full items-center overflow-hidden rounded-lg bg-processing-soft">
            <TrainingVideoBannerIllustration className="w-full transition-transform duration-(--duration-fast) group-hover:scale-105" />
          </span>
          <h3 className="text-sm font-semibold group-hover:underline">DS-160 Eğitim Videosu</h3>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
        <Dialog.Content className="dialog-panel fixed top-1/2 left-1/2 z-50 grid w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 gap-3 rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6">
          <Dialog.Title className="pr-8 text-lg leading-7 font-semibold text-foreground">
            DS-160 Eğitim Videosu
          </Dialog.Title>
          <Dialog.Description className="sr-only">
            DS-160 formunun CEAC üzerinde nasıl doldurulacağını anlatan personel eğitim videosu.
          </Dialog.Description>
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
                key={TRAINING_VIDEO_SRC}
                src={TRAINING_VIDEO_SRC}
                controls
                playsInline
                preload="metadata"
                className="size-full"
                data-testid="training-video-player"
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
