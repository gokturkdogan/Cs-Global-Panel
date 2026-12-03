import { FileUp, Star } from "lucide-react";

import type { ApplicationStatus, DocumentStatus } from "@/config/statuses";
import { DocumentKindIcon } from "@/features/applications/components/document-kind-icon";
import { DocumentStatusBadge } from "@/features/applications/components/document-status-badge";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

import { ReviewActions } from "@/features/workflow/components/review-actions";

import { canRemoveFile, reviewTarget } from "../domain/document-status";
import { canUploadDocument } from "../domain/upload-rules";
import type { StaffActiveFile } from "../queries";
import { PdfUpload } from "./pdf-upload";
import { TemplateLink } from "./template-link";
import { ReviewMarkIcon, UploadedFile, reviewBorderClass, reviewMarkOf } from "./uploaded-file";

/**
 * Personel evrak kartı (PHASE 08 §25; D-166). İki hesap aynı arayüzü görür (OD-24). Yalnızca aktif dosya
 * (ad + inceleme işareti + indirme) ve izinli aksiyonlar; versiyon, dosya/inceleme geçmişi ve uygulama içi
 * görüntüleyici yoktur. PDF yalnızca "İndir" ile `/api/files/<id>` üzerinden okunur.
 */
export function StaffDocumentCard({
  requirement,
  applicationStatus,
  activeFile,
}: {
  readonly requirement: {
    readonly id: string;
    readonly title: string;
    readonly description: string | null;
    readonly instructions: string | null;
    readonly isRequired: boolean;
    readonly status: DocumentStatus;
    readonly version: number;
  };
  readonly applicationStatus: ApplicationStatus;
  readonly activeFile: StaffActiveFile | null;
}) {
  const canUpload = canUploadDocument("STAFF", applicationStatus, requirement.status);
  const documentEndpoint = `/api/documents/${requirement.id}`;
  const mark = activeFile ? reviewMarkOf(requirement.status) : null;

  return (
    <li
      className={cn(
        "relative grid min-w-0 content-start gap-3 rounded-xl border bg-card p-4 transition-colors duration-(--duration-fast)",
        mark ? reviewBorderClass(mark) : "hover:border-border-strong",
      )}
      data-testid="staff-document"
      data-document-status={requirement.status}
      data-review-mark={mark ?? undefined}
    >
      {/* Sağ üst köşe: dosya varsa inceleme işareti, yoksa zorunluluk yıldızı. */}
      {activeFile ? (
        <ReviewMarkIcon
          status={requirement.status}
          size="compact"
          className="absolute top-3 right-3"
        />
      ) : requirement.isRequired ? (
        <span
          role="img"
          aria-label="Zorunlu evrak"
          className="absolute top-3 right-3 inline-flex size-5 items-center justify-center rounded-full bg-primary/10"
        >
          <Star aria-hidden="true" className="size-3 fill-primary text-primary" />
        </span>
      ) : null}
      <div className="flex min-w-0 items-start gap-3">
        <DocumentKindIcon title={requirement.title} />
        <div className="grid min-w-0 flex-1 gap-1.5 pt-0.5">
          <h3 className="min-w-0 pr-7 text-[0.9375rem] leading-6 font-semibold wrap-anywhere">
            {requirement.title}
          </h3>
          {/* Dosya varken durum köşedeki işaretle gösterilir. */}
          {!activeFile && requirement.status !== "NOT_UPLOADED" && (
            <div className="flex flex-wrap gap-1.5">
              <DocumentStatusBadge status={requirement.status} />
            </div>
          )}
        </div>
      </div>
      {requirement.instructions ? (
        <p className="text-sm wrap-anywhere whitespace-pre-line text-muted-foreground">
          {requirement.instructions}
        </p>
      ) : null}
      {requirement.description ? (
        <p className="text-sm wrap-anywhere whitespace-pre-line text-muted-foreground">
          {requirement.description}
        </p>
      ) : null}
      <TemplateLink title={requirement.title} size="compact" />

      {activeFile ? (
        <UploadedFile
          filename={activeFile.filename}
          downloadHref={`/api/files/${activeFile.id}?disposition=attachment`}
          size="compact"
          testId="staff-active-file"
        />
      ) : (
        <p className="flex items-center gap-2 text-sm text-subtle-foreground">
          <FileUp aria-hidden="true" className="size-4" />
          {messages.files.noFile}
        </p>
      )}

      {activeFile || canUpload ? (
        <div className="flex flex-wrap items-start gap-2">
          {activeFile ? (
            <ReviewActions
              requirementId={requirement.id}
              fileId={activeFile.id}
              expectedVersion={requirement.version}
              canApprove={reviewTarget(applicationStatus, requirement.status, "APPROVED") !== null}
              canRequestRevision={
                reviewTarget(applicationStatus, requirement.status, "REVISION_REQUIRED") !== null
              }
              canRemove={canRemoveFile("STAFF", applicationStatus, requirement.status)}
            />
          ) : null}

          {canUpload ? (
            <PdfUpload
              documentEndpoint={documentEndpoint}
              expectedVersion={requirement.version}
              size="sm"
              label={activeFile ? messages.files.replaceButton : messages.files.uploadOnBehalf}
              {...(activeFile
                ? {
                    confirm: {
                      title: messages.files.replaceConfirmTitle,
                      description:
                        requirement.status === "APPROVED"
                          ? `${messages.files.replaceConfirmDescription} ${messages.files.replaceConfirmApprovedNote}`
                          : messages.files.replaceConfirmDescription,
                    },
                  }
                : {})}
            />
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
