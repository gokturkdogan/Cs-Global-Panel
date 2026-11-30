import { ArrowDown, FilePen, FileUp, Send } from "lucide-react";

import { CompletedIllustration } from "@/components/illustrations/illustrations";
import { TONE, type Tone } from "@/components/ui/tone";
import type { ApplicationStatus } from "@/config/statuses";
import { cn } from "@/lib/utils";

import type { DocumentCompletion } from "../domain/progress";

/**
 * "Şimdi ne yapmalıyım?" (PHASE 13.2): müşterinin yapacağı mevcut işlemi tek cümleyle gösterir ve ilgili
 * bölüme sayfa içi bağlantı verir. Yalnızca mevcut veriden türetilir (statü, sunucunun hesapladığı gönderim
 * engelleri, evrak sayıları); yeni kural, işlem veya statü değişikliği yoktur. Gösterilecek işlem yoksa
 * (incelemede/işlemde/iptal) hiçbir şey çizmez — o durumların bilgisi zaten durum mesajındadır.
 */
export function NextStepCard({
  status,
  completion,
  canSubmit,
}: {
  readonly status: ApplicationStatus;
  readonly completion: DocumentCompletion;
  readonly canSubmit: boolean;
}) {
  if (status === "COMPLETED") {
    return (
      <section
        aria-labelledby="next-step-title"
        className="flex items-center gap-4 rounded-3xl border border-success/25 bg-success-soft/60 p-5"
      >
        <CompletedIllustration className="w-24" />
        <div className="grid gap-1">
          <h2 id="next-step-title" className="text-lg font-semibold tracking-tight">
            Süreciniz tamamlandı
          </h2>
          <p className="text-base text-muted-foreground">
            Yapmanız gereken başka bir işlem bulunmuyor.
          </p>
        </div>
      </section>
    );
  }
  if (status !== "AWAITING_DOCUMENTS" && status !== "REVISION_REQUIRED") return null;

  let tone: Tone;
  let Icon = FileUp;
  let title: string;
  let text: string;
  let target = "#documents-title";
  let linkLabel = "Evraklarıma git";
  if (completion.revisionCount > 0) {
    tone = "warning";
    Icon = FilePen;
    title = "Düzeltme gereken evraklarınız var";
    text = `${completion.revisionCount} evrak için açıklamayı okuyun ve yeni dosya yükleyin; ardından yeniden incelemeye gönderin.`;
  } else if (!canSubmit) {
    tone = "info";
    title = "Sıradaki adımınız: evraklarınızı yükleyin";
    text =
      completion.requiredMissing > 0
        ? `${completion.requiredMissing} zorunlu evrak yüklemeniz gerekiyor. Her evrak için tek PDF yükleyin.`
        : "Gönderim öncesi evraklarınızı kontrol edin.";
  } else {
    tone = "success";
    Icon = Send;
    title = "Evraklarınız gönderime hazır";
    text = "Zorunlu evraklarınız tamam. İncelemeye gönderdiğinizde danışmanlarımız inceleyecektir.";
    target = "#submit-title";
    linkLabel = "Gönderim adımına git";
  }
  return (
    <section
      aria-labelledby="next-step-title"
      className={cn("grid gap-3 rounded-3xl p-5 ring-1 ring-inset sm:p-6", TONE[tone].soft)}
      data-testid="next-step"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-card shadow-xs"
        >
          <Icon className="size-5" />
        </span>
        <div className="grid gap-1">
          <h2 id="next-step-title" className="text-lg leading-7 font-semibold tracking-tight">
            {title}
          </h2>
          <p className="text-base text-foreground">{text}</p>
        </div>
      </div>
      <a
        href={target}
        className="inline-flex min-h-11 w-fit items-center gap-2 rounded-xl bg-card px-4 text-base font-medium text-foreground shadow-xs ring-1 ring-foreground/10 transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {linkLabel}
        <ArrowDown aria-hidden="true" className="size-4" />
      </a>
    </section>
  );
}
