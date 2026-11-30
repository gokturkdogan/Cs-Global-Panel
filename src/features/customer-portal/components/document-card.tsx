import { Download, FilePen, FileText } from "lucide-react";

import { DocumentKindIcon } from "@/features/applications/components/document-kind-icon";
import { DocumentStatusBadge } from "@/features/applications/components/document-status-badge";
import { PdfUpload } from "@/features/documents/components/pdf-upload";
import { PdfViewerDialog } from "@/features/documents/components/pdf-viewer/pdf-viewer-dialog";
import { formatFileSize } from "@/features/documents/domain/filename";
import { RequiredBadge } from "@/features/documents/components/required-badge";
import { formatDateTime } from "@/lib/format";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

import type { CustomerDocument } from "../queries";
import { RemoveFileButton } from "./remove-file-button";

/**
 * Evrak kartı (DESIGN_SYSTEM §7; PHASE 13.2 görsel dil). Snapshot metinleri düz metin olarak (React metni,
 * satır sonları korunur). Yalnızca ACTIVE dosya gösterilir (ad, boyut, tarih, görüntüle/indir); yükleme
 * yalnızca sunucunun izin verdiği durumda (BR-44 — `canUpload`) ve oturum bağlamının uç noktasıyla.
 * PDF içeriği sayfa açılışında okunmaz; yalnızca kullanıcı "Görüntüle/İndir" dediğinde.
 * Tür ikonu (hangi belge) ile statü rozeti (durumu ne) ayrıdır.
 */
export function DocumentCard({
  document,
  index,
  context,
  canUpload,
  canRemove,
}: {
  readonly document: CustomerDocument;
  readonly index: number;
  readonly context: string;
  readonly canUpload: boolean;
  readonly canRemove: boolean;
}) {
  const file = document.activeFile;
  const fileUrl = file ? `/api/portal/${context}/files/${file.id}` : null;
  const needsFix = document.status === "REVISION_REQUIRED";
  return (
    <li
      className={cn(
        "grid min-w-0 gap-4 rounded-3xl border bg-card p-4 shadow-sm transition-shadow duration-(--duration-base) sm:p-5",
        needsFix && "border-warning/40 ring-1 ring-warning/20",
      )}
      data-testid="portal-document"
      data-document-status={document.status}
    >
      <div className="flex min-w-0 items-start gap-3">
        <DocumentKindIcon title={document.title} />
        <div className="grid min-w-0 flex-1 gap-2">
          <h3 className="min-w-0 text-base leading-6 font-semibold wrap-anywhere">
            <span className="mr-1.5 font-normal text-subtle-foreground tabular-nums">
              {index + 1}.
            </span>
            {document.title}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            <DocumentStatusBadge status={document.status} />
            <RequiredBadge isRequired={document.isRequired} />
          </div>
        </div>
      </div>
      {document.revisionMessage ? (
        <div
          role="status"
          className="grid gap-1 rounded-2xl bg-warning-soft p-4 text-base wrap-anywhere text-warning-strong ring-1 ring-warning-strong/20 ring-inset"
        >
          <p className="flex items-center gap-2 text-sm font-semibold">
            <FilePen aria-hidden="true" className="size-4 shrink-0" />
            Düzeltme talebi
          </p>
          <p className="whitespace-pre-line text-foreground">{document.revisionMessage}</p>
        </div>
      ) : null}
      {document.description ? (
        <p className="text-base wrap-anywhere whitespace-pre-line text-muted-foreground">
          {document.description}
        </p>
      ) : null}
      {document.instructions ? (
        <details className="group rounded-2xl bg-muted/60 px-4 py-1" open>
          <summary className="min-h-11 cursor-pointer content-center text-sm font-medium text-foreground">
            Nasıl yüklemeliyim?
          </summary>
          <p
            className="mb-2 text-base wrap-anywhere whitespace-pre-line text-foreground"
            data-testid="portal-instructions"
          >
            {document.instructions}
          </p>
        </details>
      ) : null}
      {file && fileUrl ? (
        <div
          className="grid gap-3 rounded-2xl border bg-background/60 p-3"
          data-testid="portal-active-file"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-destructive-soft text-destructive-strong"
            >
              <FileText className="size-5" />
            </span>
            <div className="grid min-w-0 gap-0.5">
              <p className="min-w-0 text-base font-medium wrap-anywhere" title={file.name}>
                {file.name}
              </p>
              <p className="text-sm text-muted-foreground tabular-nums">
                {formatFileSize(file.sizeBytes)} · Yüklendi:{" "}
                <time dateTime={file.uploadedAt}>{formatDateTime(file.uploadedAt)}</time>
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <PdfViewerDialog
              url={`${fileUrl}?disposition=inline`}
              downloadUrl={`${fileUrl}?disposition=attachment`}
              sizeBytes={file.sizeBytes}
              title={document.title}
              label="Görüntüle"
              size="large"
            />
            <a
              href={`${fileUrl}?disposition=attachment`}
              download=""
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border-strong bg-card px-4 text-base font-medium text-foreground shadow-xs transition-colors duration-(--duration-fast) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Download aria-hidden="true" className="size-5" />
              İndir
            </a>
          </div>
        </div>
      ) : null}
      {canRemove && file ? (
        <RemoveFileButton contextId={context} fileId={file.id} expectedVersion={document.version} />
      ) : null}
      {canUpload ? (
        <PdfUpload
          documentEndpoint={`/api/portal/${context}/documents/${document.requirementId}`}
          expectedVersion={document.version}
          label={file ? messages.files.replaceButton : messages.files.uploadButton}
          presentation={file ? "inline" : "panel"}
        />
      ) : null}
    </li>
  );
}
