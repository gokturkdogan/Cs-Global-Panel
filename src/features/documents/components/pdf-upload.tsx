"use client";

import { CheckCircle2, RotateCw, TriangleAlert, Upload, X } from "lucide-react";
import { useId, useRef, useSyncExternalStore } from "react";

import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { Button } from "@/components/ui/button";
import { messages } from "@/lib/messages";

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
  readonly size?: "default" | "lg";
};

const noopSubscribe = () => () => undefined;

export function PdfUpload({
  documentEndpoint,
  expectedVersion,
  label,
  confirm,
  size = "lg",
}: PdfUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const statusId = useId();
  const { item, start, cancel, recheck } = useUpload(documentEndpoint);
  const phase: UploadPhase | null = item?.phase ?? null;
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

  return (
    <div className="grid gap-2" data-testid="pdf-upload" data-ready={hydrated ? "true" : "false"}>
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
      <div className="flex flex-wrap items-center gap-2">
        {confirm ? (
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
        )}
      </div>
      <div
        id={statusId}
        role="status"
        aria-live="polite"
        className="grid gap-1.5 text-sm"
        data-testid="pdf-upload-status"
      >
        <PhaseStatus phase={phase} />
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
            variant="ghost"
            onClick={() => start(item.file, expectedVersion)}
          >
            <RotateCw aria-hidden="true" />
            {messages.files.retryUpload}
          </Button>
        ) : null}
        {phase?.kind === "uncertain" && !phase.polling ? (
          <Button type="button" size="sm" variant="ghost" onClick={recheck}>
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
            className="h-2 w-full accent-primary"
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
          <progress
            className="h-2 w-full accent-primary"
            aria-label={messages.files.stateProcessing}
          />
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
        <span className="flex items-start gap-1.5 text-destructive wrap-anywhere">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong className="font-medium">{messages.files.stateExpired}: </strong>
            {messages.files.uploadExpired}
          </span>
        </span>
      );
    case "failed":
      return (
        <span className="flex items-start gap-1.5 text-destructive wrap-anywhere">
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
    <ol className="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-hidden="true">
      {steps.map((label, index) => (
        <li
          key={label}
          className={
            index < current
              ? "text-success-strong"
              : index === current
                ? "font-medium text-foreground"
                : "text-muted-foreground"
          }
        >
          {index + 1}. {label.replace("…", "")}
        </li>
      ))}
    </ol>
  );
}
