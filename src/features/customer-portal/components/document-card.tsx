import { FilePen, Star } from "lucide-react";

import { findDocumentTemplate } from "@/config/service-catalog";
import { DocumentKindIcon } from "@/features/applications/components/document-kind-icon";
import { DocumentStatusBadge } from "@/features/applications/components/document-status-badge";
import { PdfUpload } from "@/features/documents/components/pdf-upload";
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
 * Evrak kartı (D-221: personel evrak kartıyla aynı görsel dil — sağ üst köşede dosya varsa inceleme
 * işareti, yoksa zorunluluk yıldızı; numaralandırma ve ayrı "Zorunlu/Yüklenmedi" rozeti yok). Snapshot
 * metinleri düz metin olarak (React metni, satır sonları korunur). D-222: dar ızgara hücresine göre kompakt
 * (personel kartı ölçüleri; talimat açılır kutu değil düz metin; taşma yok — `min-w-0` + `wrap-anywhere`). Yalnızca ACTIVE dosya gösterilir (ad +
 * inceleme işareti + indirme — D-166); yükleme yalnızca sunucunun izin verdiği durumda (BR-44 —
 * `canUpload`) ve oturum bağlamının uç noktasıyla. PDF içeriği sayfa açılışında okunmaz; yalnızca kullanıcı
 * "İndir" dediğinde.
 */
export function DocumentCard({
  document,
  context,
  canUpload,
  canRemove,
}: {
  readonly document: CustomerDocument;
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
        "relative grid min-w-0 content-start gap-3 rounded-xl border bg-card p-4 shadow-xs transition-shadow duration-(--duration-base)",
        mark ? reviewBorderClass(mark) : needsFix && "border-warning/40 ring-1 ring-warning/20",
      )}
      data-testid="portal-document"
      data-document-status={document.status}
      data-review-mark={mark ?? undefined}
    >
      {/* Sağ üst köşe: dosya varsa inceleme işareti, yoksa zorunluluk yıldızı (personel kartıyla aynı). */}
      {file ? (
        <ReviewMarkIcon
          status={document.status}
          size="compact"
          className="absolute top-3 right-3"
        />
      ) : document.isRequired ? (
        <span
          role="img"
          aria-label="Zorunlu evrak"
          className="absolute top-3 right-3 inline-flex size-5 items-center justify-center rounded-full bg-primary/10"
        >
          <Star aria-hidden="true" className="size-3 fill-primary text-primary" />
        </span>
      ) : null}
      <div className="flex min-w-0 items-start gap-3">
        <DocumentKindIcon title={document.title} />
        <div className="grid min-w-0 flex-1 gap-1.5 pt-0.5">
          <h3 className="min-w-0 pr-7 text-[0.9375rem] leading-6 font-semibold wrap-anywhere">
            {document.title}
          </h3>
          {/* Dosya varken durum köşedeki işaretle gösterilir; "Yüklenmedi" için rozet yok. */}
          {!file && document.status !== "NOT_UPLOADED" ? (
            <div className="flex flex-wrap gap-1.5">
              <DocumentStatusBadge status={document.status} />
            </div>
          ) : null}
        </div>
      </div>
      {document.revisionMessage ? (
        <div
          role="status"
          className="grid min-w-0 gap-1 rounded-lg bg-warning-soft p-3 text-sm wrap-anywhere text-warning-strong ring-1 ring-warning-strong/20 ring-inset"
        >
          <p className="flex items-center gap-2 text-sm font-semibold">
            <FilePen aria-hidden="true" className="size-4 shrink-0" />
            Düzeltme talebi
          </p>
          <p className="whitespace-pre-line text-foreground">{document.revisionMessage}</p>
        </div>
      ) : null}
      {document.description ? (
        <p className="min-w-0 text-sm wrap-anywhere whitespace-pre-line text-muted-foreground">
          {document.description}
        </p>
      ) : null}
      {document.instructions ? (
        <p
          className="min-w-0 text-sm wrap-anywhere whitespace-pre-line text-muted-foreground"
          data-testid="portal-instructions"
        >
          {document.instructions}
        </p>
      ) : null}
      {/* Dosya varken şablon ayrı satırda; dosya yokken yükleme düğmesiyle yarı yarıya (D-223). */}
      {canUpload && file ? <TemplateLink title={document.title} size="large" /> : null}
      {file && fileUrl ? (
        <UploadedFile
          filename={file.name}
          downloadHref={`${fileUrl}?disposition=attachment`}
          size="large"
          testId="portal-active-file"
        />
      ) : null}
      {file ? (
        // D-225: "Değiştir" ve "Kaldır" personeldeki gibi yan yana (yarı yarıya).
        canUpload ? (
          <PdfUpload
            documentEndpoint={`/api/portal/${context}/documents/${document.requirementId}`}
            expectedVersion={document.version}
            label={messages.files.replaceButton}
            presentation="inline"
            companionSide="end"
            companion={
              canRemove ? (
                <RemoveFileButton
                  contextId={context}
                  fileId={file.id}
                  expectedVersion={document.version}
                />
              ) : undefined
            }
          />
        ) : canRemove ? (
          <RemoveFileButton
            contextId={context}
            fileId={file.id}
            expectedVersion={document.version}
          />
        ) : null
      ) : canUpload ? (
        <PdfUpload
          documentEndpoint={`/api/portal/${context}/documents/${document.requirementId}`}
          expectedVersion={document.version}
          label={messages.files.uploadButton}
          presentation="panel"
          companion={
            findDocumentTemplate(document.title) !== null ? (
              <TemplateLink
                title={document.title}
                size="large"
                className="w-full justify-center bg-card px-3 text-center"
              />
            ) : undefined
          }
        />
      ) : null}
    </li>
  );
}
