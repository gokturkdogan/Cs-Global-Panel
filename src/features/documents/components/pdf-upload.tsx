"use client";

import { Check, CheckCircle2, FileText, RotateCw, TriangleAlert, Upload, X } from "lucide-react";
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";

import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { useToast } from "@/components/shared/toast";
import { UploadIllustration } from "@/components/illustrations/illustrations";
import { Button } from "@/components/ui/button";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

import { formatFileSize } from "../domain/filename";

import { isBusyPhase, isCancellablePhase, useUpload, type UploadPhase } from "./upload-queue";

/**
 * PDF yükleme bileşeni (PHASE 08; müşteri paneli ve personel paneli ortak). PHASE 12.2: dosya sayfa
 * düzeyindeki sıralı kuyruğa eklenir (`UploadQueueProvider`); aynı anda tek dosya yüklenir. Gerçek
 * ilerleme `XMLHttpRequest.upload.onprogress` ile (parçalı yolda tüm parçaların toplamı); aktarım
 * bitince "Dosya doğrulanıyor" gösterilir — "Yükleme tamamlandı" YALNIZCA sunucu aktivasyonu commit edip
 * başarı döndürdükten sonra. Sahte zamanlayıcı ilerlemesi yok. İstemci ön kontrolü yalnızca kullanıcı
 * deneyimidir; güvenlik sınırı sunucudadır. Yükleme sırasında buton pasiftir (çift gönderim yok); bekleyen
 * veya gönderilmekte olan dosya iptal edilebilir, başarısız olan yeniden denenebilir.
 */

type PdfUploadProps = {
  /**
   * Evrak uç noktası (sunucuda üretilir; başvuru kimliği içermez — müşteri için bağlam + evrak):
   * `<uç nokta>/file` tek istekli yükleme, `<uç nokta>/uploads` parçalı yükleme.
   */
  readonly documentEndpoint: string;
  readonly expectedVersion: number;
  readonly label: string;
  /** Değiştirme onayı (personel): eski dosyanın geçmişte korunacağı bilgisi. */
  readonly confirm?: { readonly title: string; readonly description: string };
  readonly size?: "sm" | "default" | "lg";
  /**
   * `panel` (PHASE 13.2; D-222 sadeleşti): dosyası olmayan evrakta kesik kenarlı yükleme alanı +
   * illüstrasyon + tam genişlik düğme (metin/kural satırı yok — dar kartta taşmaz). Yalnızca görünüm; seçim yine aynı düğme ve gizli dosya alanıyla yapılır (sürükle-bırak eklenmedi).
   */
  readonly presentation?: "inline" | "panel";
  /**
   * D-223: düğmenin yanına yarı yarıya yerleşecek eş aksiyon (ör. "Formu indir"). Kesik kenarlı panel ve
   * illüstrasyon aynen kalır; yalnızca panelin düğme satırı iki eşit sütun olur. Durum satırı altta tam genişlik.
   */
  readonly companion?: ReactNode;
  /** Eş aksiyonun yeri: `start` (solda, ör. "Formu indir") veya `end` (sağda, ör. "Kaldır"). */
  readonly companionSide?: "start" | "end";
};

/** Sonuç bildirimi kimliği (aynı sonuç iki kez toast edilmez; yeni yükleme yeni `batch`). */
function resultMarker(item: { readonly batch: number; readonly phase: UploadPhase } | null) {
  if (item === null) return null;
  const { phase } = item;
  return `${item.batch}:${phase.kind}:${phase.kind === "failed" ? phase.message : ""}`;
}

const noopSubscribe = () => () => undefined;

export function PdfUpload({
  documentEndpoint,
  expectedVersion,
  label,
  confirm,
  size = "lg",
  presentation = "inline",
  companion,
  companionSide = "start",
}: PdfUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const statusId = useId();
  const { item, start, cancel, recheck } = useUpload(documentEndpoint);
  const phase: UploadPhase | null = item?.phase ?? null;
  const toast = useToast();
  // D-225: sonuç (başarı/hata) personeldeki gibi yalnızca toast'ta — kalıcı "Yükleme tamamlandı" kutusu yok.
  // Bileşen sonuç hâlinde bağlanırsa (ör. dosya gelince kart yeniden çizildi) aynı sonuç tekrar bildirilmez.
  const notified = useRef<string | null>(resultMarker(item));
  useEffect(() => {
    if (item === null) return;
    const marker = resultMarker(item);
    if (notified.current === marker) return;
    notified.current = marker;
    const { phase: current } = item;
    if (current.kind === "done") toast("success", messages.files.uploadedToast);
    else if (current.kind === "failed") toast("danger", current.message);
    else if (current.kind === "expired") toast("danger", messages.files.uploadExpired);
    else if (current.kind === "cancelled") toast("danger", messages.files.uploadCancelled);
    else if (current.kind === "uncertain") toast("danger", messages.files.uploadUncertain);
  }, [item, toast]);
  // Hydration tamamlanmadan seçilen dosya olayı kaybolmasın: buton yalnızca istemci hazırken etkin.
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const working = phase !== null && isBusyPhase(phase);

  function openPicker() {
    if (!working) inputRef.current?.click();
  }

  const trigger = (
    <Button
      type="button"
      size={size}
      variant="outline"
      disabled={working || !hydrated}
      aria-describedby={statusId}
      onClick={confirm ? undefined : openPicker}
    >
      <Upload aria-hidden="true" />
      {label}
    </Button>
  );

  const picker = confirm ? (
    <ConfirmDialog
      trigger={trigger}
      title={confirm.title}
      description={<p>{confirm.description}</p>}
      confirmLabel={messages.files.replaceButton}
      onConfirm={async () => {
        openPicker();
        return true;
      }}
    />
  ) : (
    trigger
  );

  return (
    <div className="grid gap-2.5" data-testid="pdf-upload" data-ready={hydrated ? "true" : "false"}>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="pdf-upload-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) start(file, expectedVersion);
        }}
      />
      {presentation === "panel" && item === null ? (
        <div className="grid min-w-0 justify-items-center gap-3 rounded-xl border-2 border-dashed border-primary/25 bg-primary-light/50 p-3 transition-colors duration-(--duration-base) has-[a:hover]:border-primary/50 has-[button:hover]:border-primary/50 has-[button:focus-visible]:border-primary">
          <UploadIllustration className="w-12" />
          {companion ? (
            <div className="grid w-full grid-cols-2 gap-2 *:min-w-0 [&_button]:w-full [&_button]:px-3">
              {companion}
              {picker}
            </div>
          ) : (
            <div className="w-full [&_button]:w-full">{picker}</div>
          )}
        </div>
      ) : companion ? (
        <div className="grid grid-cols-2 gap-2 *:min-w-0 [&_button]:w-full [&_button]:px-3">
          {companionSide === "start" ? companion : null}
          {picker}
          {companionSide === "end" ? companion : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">{picker}</div>
      )}
      <div
        id={statusId}
        role="status"
        aria-live="polite"
        className="empty:hidden"
        data-testid="pdf-upload-status"
      >
        {item !== null && phase !== null && working && phase.kind !== "uncertain" ? (
          <div
            className={cn(
              "cs-enter flex items-start gap-3 rounded-xl border p-3 text-sm",
              phase.kind === "failed" || phase.kind === "expired"
                ? "border-destructive/25 bg-destructive-soft/50"
                : phase.kind === "done"
                  ? "border-success/25 bg-success-soft/50"
                  : "bg-card",
            )}
          >
            <span
              aria-hidden="true"
              className="relative inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-destructive-soft text-destructive-strong"
            >
              <FileText className="size-5" />
              <span className="absolute -bottom-1 rounded-sm bg-destructive px-1 text-[0.5625rem] leading-3.5 font-bold text-white">
                PDF
              </span>
            </span>
            <div className="grid min-w-0 flex-1 gap-1.5">
              <div className="flex min-w-0 items-baseline justify-between gap-3">
                <span className="truncate font-medium text-foreground" title={item.file.name}>
                  {item.file.name}
                </span>
                <span className="shrink-0 text-xs text-subtle-foreground tabular-nums">
                  {formatFileSize(item.file.size)}
                </span>
              </div>
              <PhaseStatus phase={phase} />
            </div>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2 empty:hidden" data-testid="pdf-upload-actions">
        {phase !== null && isCancellablePhase(phase) ? (
          <Button type="button" size="sm" variant="ghost" onClick={cancel}>
            <X aria-hidden="true" />
            {messages.files.cancelUpload}
          </Button>
        ) : null}
        {item !== null &&
        (phase?.kind === "failed" || phase?.kind === "cancelled" || phase?.kind === "expired") ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => start(item.file, expectedVersion)}
          >
            <RotateCw aria-hidden="true" />
            {messages.files.retryUpload}
          </Button>
        ) : null}
        {phase?.kind === "uncertain" && !phase.polling ? (
          <Button type="button" size="sm" variant="outline" onClick={recheck}>
            <RotateCw aria-hidden="true" />
            {messages.files.recheckUpload}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function PhaseStatus({ phase }: { readonly phase: UploadPhase | null }) {
  if (phase === null) return null;
  switch (phase.kind) {
    case "queued":
      return <span className="text-muted-foreground">{messages.files.stateQueued}</span>;
    case "checking":
      return <span className="text-muted-foreground">{messages.files.stateChecking}</span>;
    case "uploading":
      return (
        <>
          <span className="text-foreground tabular-nums">
            {messages.files.stateUploading} — %{phase.percent}
          </span>
          <progress
            className="cs-progress"
            max={100}
            value={phase.percent}
            aria-label={messages.files.stateUploading}
          />
          <UploadSteps current={0} />
        </>
      );
    case "processing":
      return (
        <>
          <span className="text-foreground">{messages.files.stateProcessing}</span>
          <progress className="cs-progress" aria-label={messages.files.stateProcessing} />
          <span className="text-xs text-muted-foreground">
            {messages.files.stateProcessingHint}
          </span>
          <UploadSteps current={1} />
        </>
      );
    case "uncertain":
      return (
        <span className="flex items-start gap-1.5 text-foreground wrap-anywhere">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong className="font-medium">{messages.files.stateUncertain}: </strong>
            {messages.files.uploadUncertain}
          </span>
        </span>
      );
    case "done":
      return (
        <span className="flex items-center gap-1.5 font-medium text-success-strong">
          <CheckCircle2 aria-hidden="true" className="size-4" />
          {messages.files.stateDone}
        </span>
      );
    case "cancelled":
      return <span className="text-muted-foreground">{messages.files.stateCancelled}</span>;
    case "expired":
      return (
        <span className="flex items-start gap-1.5 text-destructive-strong wrap-anywhere">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong className="font-medium">{messages.files.stateExpired}: </strong>
            {messages.files.uploadExpired}
          </span>
        </span>
      );
    case "failed":
      return (
        <span className="flex items-start gap-1.5 text-destructive-strong wrap-anywhere">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong className="font-medium">{messages.files.stateFailed}: </strong>
            {phase.message}
          </span>
        </span>
      );
  }
}

/**
 * Yükleme aşamaları (PHASE 11, 11.C; PHASE 12.2 metinleri): Yükleniyor → Dosya doğrulanıyor →
 * Yükleme tamamlandı.
 * Yalnızca gerçek olaylarla ilerler (aktarım bitti / sunucu yanıtı); süre tahmini veya sahte yüzde yok.
 */
function UploadSteps({ current }: { readonly current: 0 | 1 }) {
  const steps = [
    messages.files.stateUploading,
    messages.files.stateProcessing,
    messages.files.stateDone,
  ];
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" aria-hidden="true">
      {steps.map((label, index) => (
        <li
          key={label}
          className={cn(
            "inline-flex items-center gap-1",
            index < current
              ? "text-success-strong"
              : index === current
                ? "font-medium text-foreground"
                : "text-subtle-foreground",
          )}
        >
          <span
            className={cn(
              "inline-flex size-4 items-center justify-center rounded-full text-[0.625rem] font-semibold",
              index < current
                ? "bg-success text-white"
                : index === current
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-subtle-foreground",
            )}
          >
            {index < current ? <Check className="size-2.5" strokeWidth={3} /> : index + 1}
          </span>
          {label.replace("…", "")}
          {index < steps.length - 1 ? <span className="ml-1 text-border-strong">—</span> : null}
        </li>
      ))}
    </ol>
  );
}
