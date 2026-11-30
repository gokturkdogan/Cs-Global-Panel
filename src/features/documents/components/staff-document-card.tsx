import { ChevronRight, Download, FileText, FileUp, History, Star } from "lucide-react";

import type { ApplicationStatus, DocumentStatus } from "@/config/statuses";
import { DocumentKindIcon } from "@/features/applications/components/document-kind-icon";
import { DocumentStatusBadge } from "@/features/applications/components/document-status-badge";
import { formatDateTime } from "@/lib/format";
import { messages } from "@/lib/messages";

import { ReviewActions } from "@/features/workflow/components/review-actions";
import type { StaffReview } from "@/features/workflow/queries";

import { canRemoveFile, reviewTarget } from "../domain/document-status";
import { formatFileSize } from "../domain/filename";
import { canUploadDocument } from "../domain/upload-rules";
import type { StaffFileVersion } from "../queries";
import { PdfUpload } from "./pdf-upload";
import { PdfViewerDialog } from "./pdf-viewer/pdf-viewer-dialog";

/**
 * Personel evrak kartı (PHASE 08 §25). İki hesap aynı arayüzü görür (OD-24). Dosya listesi ve geçmiş
 * DB metadata'sından gelir; PDF yalnızca "Görüntüle/İndir" tıklandığında `/api/files/<id>` ile okunur
 * (PHASE 11: görüntüleme uygulama içi aralıklı görüntüleyiciyle — D-136).
 * Kalıcı silme, onay/ret/düzeltme ve yorum aksiyonları bu fazda yoktur (PHASE 09/10).
 */
export function StaffDocumentCard({
  requirement,
  applicationStatus,
  versions,
  reviews,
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
  readonly versions: readonly StaffFileVersion[];
  readonly reviews: readonly StaffReview[];
}) {
  const active = versions.find((item) => item.isActive) ?? null;
  const canUpload = canUploadDocument("STAFF", applicationStatus, requirement.status);
  const documentEndpoint = `/api/documents/${requirement.id}`;

  return (
    <li
      className={`relative grid min-w-0 content-start gap-3 rounded-xl border p-4 transition-colors duration-(--duration-fast) hover:border-border-strong ${requirement.status === "REVISION_REQUIRED" ? "border-warning/40 bg-warning-soft/40" : "bg-card"}`}
      data-testid="staff-document"
      data-document-status={requirement.status}
    >
      {requirement.isRequired && (
        <span
          role="img"
          aria-label="Zorunlu evrak"
          className="absolute top-3 right-3 inline-flex size-5 items-center justify-center rounded-full bg-primary/10"
        >
          <Star aria-hidden="true" className="size-3 fill-primary text-primary" />
        </span>
      )}
      <div className="flex min-w-0 items-start gap-3">
        <DocumentKindIcon title={requirement.title} />
        <div className="grid min-w-0 flex-1 gap-1.5 pt-0.5">
          <h3 className="min-w-0 pr-7 text-[0.9375rem] leading-6 font-semibold wrap-anywhere">
            {requirement.title}
          </h3>
          {requirement.status !== "NOT_UPLOADED" && (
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

      {active ? (
        <div
          className="grid gap-2 rounded-xl border bg-card px-3 py-3 shadow-xs"
          data-testid="staff-active-file"
        >
          <div className="grid gap-2">
            <p className="flex min-w-0 items-center gap-2.5 text-sm font-medium">
              <span
                aria-hidden="true"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-destructive-soft text-destructive-strong"
              >
                <FileText className="size-4" />
              </span>
              <span className="min-w-0 wrap-anywhere" title={active.filename}>
                {active.filename}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <PdfViewerDialog
                url={`/api/files/${active.id}?disposition=inline`}
                downloadUrl={`/api/files/${active.id}?disposition=attachment`}
                sizeBytes={active.sizeBytes}
                title={`${requirement.title} — v${active.versionNumber}`}
                size="compact"
              />
              <FileLink
                href={`/api/files/${active.id}?disposition=attachment`}
                kind="download"
                compact
              />
            </div>
          </div>
          <dl className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-subtle-foreground">
            <div className="flex gap-1">
              <dt>Versiyon:</dt>
              <dd className="tabular-nums">v{active.versionNumber}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Boyut:</dt>
              <dd className="tabular-nums">{formatFileSize(active.sizeBytes)}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Yükleyen:</dt>
              <dd className="wrap-anywhere">{active.uploadedBy}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Tarih:</dt>
              <dd className="tabular-nums">
                <time dateTime={active.activatedAt}>{formatDateTime(active.activatedAt)}</time>
              </dd>
            </div>
          </dl>
          <p className="text-xs text-subtle-foreground">{messages.files.structuralNote}</p>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm text-subtle-foreground">
          <FileUp aria-hidden="true" className="size-4" />
          {messages.files.noFile}
        </p>
      )}

      {active || canUpload ? (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          {active ? (
            <ReviewActions
              requirementId={requirement.id}
              fileId={active.id}
              fileVersion={active.versionNumber}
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
              label={active ? messages.files.replaceButton : messages.files.uploadOnBehalf}
              {...(active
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

      <div className="flex flex-wrap items-start gap-x-5 empty:hidden">
        {reviews.length > 0 ? (
          <details className="group open:basis-full" data-testid="staff-review-history">
            <summary className={DISCLOSURE}>
              <ChevronRight aria-hidden="true" className={DISCLOSURE_ICON} />
              İnceleme Geçmişi ({reviews.length})
            </summary>
            <ol className="mt-1 ml-2 grid gap-2 border-l pl-4">
              {reviews.map((review) => (
                <li
                  key={review.id}
                  className="grid gap-1 border-b pb-2 text-sm last:border-b-0 last:pb-0"
                  data-testid="staff-review"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span>
                      <strong>
                        {review.decision === "APPROVED" ? "Onaylandı" : "Düzeltme istendi"}
                      </strong>
                      {review.fileVersion ? ` · v${review.fileVersion}` : ""} · {review.reviewer}
                    </span>
                    <time
                      dateTime={review.createdAt}
                      className="text-xs text-muted-foreground tabular-nums"
                    >
                      {formatDateTime(review.createdAt)}
                    </time>
                  </div>
                  {review.customerMessage ? (
                    <p className="text-xs wrap-anywhere whitespace-pre-line text-muted-foreground">
                      Müşteriye: {review.customerMessage}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </details>
        ) : null}

        {versions.length > 0 ? (
          <details className="group open:basis-full" data-testid="staff-file-history">
            <summary className={DISCLOSURE}>
              <ChevronRight aria-hidden="true" className={DISCLOSURE_ICON} />
              <History aria-hidden="true" className="size-4 text-subtle-foreground" />
              {messages.files.history} ({versions.length})
            </summary>
            <ol className="mt-1 ml-2 grid gap-2 border-l pl-4">
              {versions.map((version) => (
                <li
                  key={version.id}
                  className="grid gap-1 border-b pb-2 text-sm last:border-b-0 last:pb-0"
                  data-testid="staff-file-version"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="min-w-0 wrap-anywhere">
                      <strong className="tabular-nums">v{version.versionNumber}</strong> —{" "}
                      {version.uploadedByCustomer
                        ? "Müşteri yükledi"
                        : `Personel (${version.uploadedBy})`}
                      {version.isActive ? (
                        <span className="ml-2 rounded-md bg-primary-light px-1.5 py-0.5 text-xs font-medium text-primary-dark">
                          Aktif
                        </span>
                      ) : (
                        <span className="ml-2 text-xs text-muted-foreground">
                          {version.removed ? "Kaldırıldı" : "Önceki versiyon"}
                        </span>
                      )}
                    </span>
                    <time
                      dateTime={version.activatedAt}
                      className="text-xs text-muted-foreground tabular-nums"
                    >
                      {formatDateTime(version.activatedAt)}
                    </time>
                  </div>
                  <span className="text-xs text-muted-foreground wrap-anywhere">
                    {version.filename} · {formatFileSize(version.sizeBytes)}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <PdfViewerDialog
                      url={`/api/files/${version.id}?disposition=inline`}
                      downloadUrl={`/api/files/${version.id}?disposition=attachment`}
                      sizeBytes={version.sizeBytes}
                      title={`${requirement.title} — v${version.versionNumber}`}
                      size="compact"
                    />
                    <FileLink
                      href={`/api/files/${version.id}?disposition=attachment`}
                      kind="download"
                      compact
                    />
                  </div>
                </li>
              ))}
            </ol>
          </details>
        ) : null}
      </div>
    </li>
  );
}

/** Geçmiş açılır başlığı: sade metin + dönen ok (kutu yok), ≥ 44px dokunma alanı mobilde. */
const DISCLOSURE =
  "flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-md pr-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-8 [&::-webkit-details-marker]:hidden";
const DISCLOSURE_ICON =
  "size-4 shrink-0 transition-transform duration-(--duration-fast) group-open:rotate-90";

/** İndirme bağlantısı (ön-getirme yok: düz `<a download>`; Next.js `Link` değil). */
function FileLink({
  href,
  compact,
}: {
  readonly href: string;
  readonly kind: "download";
  readonly compact?: boolean;
}) {
  return (
    <a
      href={href}
      download=""
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-card px-3 font-medium text-foreground shadow-xs transition-colors duration-(--duration-fast) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${compact ? "min-h-8 text-[0.8125rem]" : "min-h-10 text-sm"}`}
    >
      <Download aria-hidden="true" className="size-4" />
      {messages.files.download}
    </a>
  );
}
