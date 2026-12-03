import { FilePen } from "lucide-react";

import { DocumentKindIcon } from "@/features/applications/components/document-kind-icon";
import { DocumentStatusBadge } from "@/features/applications/components/document-status-badge";
import { PdfUpload } from "@/features/documents/components/pdf-upload";
import { RequiredBadge } from "@/features/documents/components/required-badge";
import { TemplateLink } from "@/features/documents/components/template-link";
import {
  ReviewMarkIcon,
  UploadedFile,
  reviewBorderClass,
  reviewMarkOf,
} from "@/features/documents/components/uploaded-file";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

import type { CustomerDocument } from "../queries";
import { RemoveFileButton } from "./remove-file-button";

/**
 * Evrak kartı (DESIGN_SYSTEM §7; PHASE 13.2 görsel dil). Snapshot metinleri düz metin olarak (React metni,
 * satır sonları korunur). Yalnızca ACTIVE dosya gösterilir (ad + inceleme işareti + indirme — D-166); yükleme
 * yalnızca sunucunun izin verdiği durumda (BR-44 — `canUpload`) ve oturum bağlamının uç noktasıyla.
 * PDF içeriği sayfa açılışında okunmaz; yalnızca kullanıcı "İndir" dediğinde.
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
  const mark = file ? reviewMarkOf(document.status) : null;
  const needsFix = document.status === "REVISION_REQUIRED";
  return (
    <li
      className={cn(
        "relative grid min-w-0 gap-4 rounded-3xl border bg-card p-4 shadow-sm transition-shadow duration-(--duration-base) sm:p-5",
        mark ? reviewBorderClass(mark) : needsFix && "border-warning/40 ring-1 ring-warning/20",
      )}
      data-testid="portal-document"
      data-document-status={document.status}
      data-review-mark={mark ?? undefined}
    >
      {file ? (
        <ReviewMarkIcon
          status={document.status}
          size="large"
          className="absolute top-4 right-4 sm:top-5 sm:right-5"
        />
      ) : null}
      <div className="flex min-w-0 items-start gap-3">
        <DocumentKindIcon title={document.title} />
        <div className="grid min-w-0 flex-1 gap-2">
          <h3 className="min-w-0 pr-8 text-base leading-6 font-semibold wrap-anywhere">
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
      {canUpload ? <TemplateLink title={document.title} size="large" /> : null}
      {file && fileUrl ? (
        <UploadedFile
          filename={file.name}
          downloadHref={`${fileUrl}?disposition=attachment`}
          size="large"
          testId="portal-active-file"
        />
      ) : null}
      {file ? (
        (canUpload || canRemove) && (
          <div className="flex flex-wrap items-start gap-2">
            {canUpload ? (
              <PdfUpload
                documentEndpoint={`/api/portal/${context}/documents/${document.requirementId}`}
                expectedVersion={document.version}
                label={messages.files.replaceButton}
                presentation="inline"
              />
            ) : null}
            {canRemove ? (
              <RemoveFileButton
                contextId={context}
                fileId={file.id}
                expectedVersion={document.version}
              />
            ) : null}
          </div>
        )
      ) : canUpload ? (
        <PdfUpload
          documentEndpoint={`/api/portal/${context}/documents/${document.requirementId}`}
          expectedVersion={document.version}
          label={messages.files.uploadButton}
          presentation="panel"
        />
      ) : null}
    </li>
  );
}
