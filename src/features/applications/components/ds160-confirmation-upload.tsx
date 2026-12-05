"use client";

import { Download, FileText, LoaderCircle, ScanSearch, Trash2, Upload } from "lucide-react";
import { useEffect, useRef } from "react";

import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import {
  isBusyPhase,
  useUpload,
  type UploadPhase,
} from "@/features/documents/components/upload-queue";
import { removeFileAction } from "@/features/workflow/actions";
import { messages } from "@/lib/messages";

/**
 * DS-160 onay belgesi — tek, compact satır (D-174): dosya adı + indirme, "Kaldır" ve "Değiştir" aynı
 * satırda, içerik genişliğinde (bölümün tamamını kaplamaz). Yükleme bildirimleri (başladı/tamamlandı/
 * hata) artık satır içi kart değil toast'tadır; aşama gerçek kuyruktan okunur (sahte ilerleme yoktur —
 * `upload-queue.tsx`). Kaldırma yalnızca bu bileşende; sunucu `canRemoveFile`'ın `provider === "STAFF"`
 * dalıyla yeniden doğrular (D-174).
 */
export function Ds160ConfirmationUpload({
  documentEndpoint,
  expectedVersion,
  file,
  testIdPrefix = "ds160-confirmation",
}: {
  readonly documentEndpoint: string;
  readonly expectedVersion: number;
  readonly file: { readonly id: string; readonly filename: string } | null;
  /** D-185: aynı bileşen randevu onay belgesi için de kullanılır. */
  readonly testIdPrefix?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const { item, start } = useUpload(documentEndpoint);
  const phase = item?.phase ?? null;
  const working = phase !== null && isBusyPhase(phase);
  const lastNotified = useRef<string | null>(null);

  useEffect(() => {
    if (phase === null) return;
    const marker = `${phase.kind}:${phase.kind === "failed" ? phase.message : ""}`;
    if (lastNotified.current === marker) return;
    lastNotified.current = marker;
    if (phase.kind === "failed") toast("danger", phase.message);
    else if (phase.kind === "expired") toast("danger", messages.files.uploadExpired);
    else if (phase.kind === "cancelled") toast("danger", messages.files.uploadCancelled);
    else if (phase.kind === "uncertain") toast("danger", messages.files.uploadUncertain);
    else if (phase.kind === "done") toast("success", messages.files.uploadedToast);
  }, [phase, toast]);

  const uploadLabel = working ? "Yükleniyor…" : file ? messages.files.replaceButton : "Yükle";

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid={`${testIdPrefix}-upload`}>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="pdf-upload-input"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) start(picked, expectedVersion);
        }}
      />
      {file ? (
        <a
          href={`/api/files/${file.id}?disposition=attachment`}
          download=""
          rel="noopener noreferrer"
          title={`${file.filename} — ${messages.files.download}`}
          className="group inline-flex min-h-9 max-w-64 min-w-0 items-center gap-2 rounded-lg border bg-card px-2.5 shadow-xs transition-colors duration-(--duration-fast) hover:border-border-strong hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          data-testid={`${testIdPrefix}-file`}
        >
          <FileText aria-hidden="true" className="size-4 shrink-0 text-destructive-strong" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium group-hover:underline">
            {file.filename}
          </span>
          <Download aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        </a>
      ) : null}

      {file === null ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={working}
          onClick={() => inputRef.current?.click()}
        >
          <Upload aria-hidden="true" />
          {uploadLabel}
        </Button>
      ) : (
        <ConfirmDialog
          trigger={
            <Button type="button" size="sm" variant="outline" disabled={working}>
              <Upload aria-hidden="true" />
              {uploadLabel}
            </Button>
          }
          title={messages.files.replaceConfirmTitle}
          description={<p>{messages.files.replaceConfirmDescription}</p>}
          confirmLabel={messages.files.replaceButton}
          onConfirm={async () => {
            inputRef.current?.click();
            return true;
          }}
        />
      )}

      {file ? (
        <ConfirmDialog
          trigger={
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-destructive-strong hover:bg-destructive-soft"
              disabled={working}
            >
              <Trash2 aria-hidden="true" />
              {messages.workflow.removeButton}
            </Button>
          }
          title={messages.workflow.removeConfirmTitle}
          description={<p>{messages.workflow.removeConfirmStaffDescription}</p>}
          confirmLabel={messages.workflow.removeButton}
          destructive
          onConfirm={async () => {
            const result = await removeFileAction({ fileId: file.id, expectedVersion });
            toast(
              result.ok ? "success" : "danger",
              result.ok ? messages.files.removedToast : result.error.message,
            );
            return true;
          }}
        />
      ) : null}
      {phase !== null && working ? <LiveStatus phase={phase} /> : null}
    </div>
  );
}

/**
 * D-195: yükleme sürerken anlık durum (hazırlanıyor → yükleniyor %N → PDF taranıyor ve kontrol ediliyor);
 * yükleme bitince kaybolur — sonuç (başarı/hata) yalnızca toast'ta. Gerçek kuyruk aşamasından okunur.
 */
function LiveStatus({ phase }: { readonly phase: UploadPhase }) {
  const label =
    phase.kind === "uploading"
      ? `${messages.files.liveUploading} %${phase.percent}`
      : phase.kind === "processing"
        ? messages.files.liveProcessing
        : messages.files.liveChecking;
  return (
    <div
      role="status"
      aria-live="polite"
      className="cs-enter grid basis-full gap-1.5 rounded-lg bg-muted/60 px-3 py-2"
      data-testid="upload-live-status"
    >
      <span className="flex items-center gap-2 text-xs font-medium text-foreground tabular-nums">
        {phase.kind === "processing" ? (
          <ScanSearch aria-hidden="true" className="size-4 shrink-0 text-primary" />
        ) : (
          <LoaderCircle aria-hidden="true" className="size-4 shrink-0 animate-spin text-primary" />
        )}
        {label}
      </span>
      {phase.kind === "uploading" ? (
        <progress className="cs-progress" max={100} value={phase.percent} aria-label={label} />
      ) : (
        <progress className="cs-progress" aria-label={label} />
      )}
    </div>
  );
}
