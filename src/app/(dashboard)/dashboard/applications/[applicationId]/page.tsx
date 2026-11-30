import { FolderCheck, Info, MessageSquareText, Route } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ErrorState } from "@/components/dashboard/error-state";
import { PageHeader } from "@/components/dashboard/page-header";
import { MAX_PDF_SIZE_BYTES } from "@/config/constants";
import { AccessLinkCard } from "@/features/applications/components/access-link-card";
import { ApplicationStatusBadge } from "@/features/applications/components/application-status-badge";
import { CustomerInfoCard } from "@/features/applications/components/customer-info-card";
import { staffActions } from "@/features/applications/domain/application-status";
import {
  APPLICATION_STATUS_PRESENTATION,
  APPLICATION_STATUS_STAFF_HINT,
} from "@/features/applications/domain/status-labels";
import { TRANSITION_HISTORY_LABELS } from "@/features/applications/domain/transition-labels";
import { getApplicationDetail, type ApplicationDetail } from "@/features/applications/queries";
import { DeletionDangerZone } from "@/features/deletion/components/deletion-danger-zone";
import { DeletionProgressCard } from "@/features/deletion/components/deletion-progress-card";
import { getDeletionProgress, type DeletionProgress } from "@/features/deletion/queries";
import { StaffDocumentCard } from "@/features/documents/components/staff-document-card";
import {
  UploadQueueProvider,
  UploadQueueSummary,
} from "@/features/documents/components/upload-queue";
import { StaffDocumentProgress } from "@/features/applications/components/requirement-summary";
import {
  JourneyCancelled,
  JourneyMeter,
  JourneyTrack,
} from "@/features/applications/components/application-journey";
import {
  APPLICATION_STATUS_ICON,
  StatusTile,
} from "@/features/applications/components/status-visuals";
import { Breadcrumb } from "@/components/dashboard/breadcrumb";
import { InitialsAvatar } from "@/components/shared/initials-avatar";
import { TONE } from "@/components/ui/tone";
import { getApplicationFileVersions } from "@/features/documents/queries";
import { InternalNotesSection } from "@/features/internal-notes/components/internal-notes-section";
import { listInternalNotes, type InternalNoteList } from "@/features/internal-notes/queries";
import { CommentForm } from "@/features/workflow/components/comment-form";
import { WorkflowPanel } from "@/features/workflow/components/workflow-panel";
import { getWorkflowDetail, type WorkflowDetail } from "@/features/workflow/queries";
import { messages } from "@/lib/messages";
import { formatDateTime } from "@/lib/format";
import { requireStaff } from "@/server/auth/staff";
import { getDb } from "@/server/db/client";
import { pgErrorCode } from "@/server/db/errors";

export const metadata: Metadata = { title: "Başvuru Detayı | CS Global" };

type PageProps = { params: Promise<{ applicationId: string }> };
const MAX_PDF_MB = MAX_PDF_SIZE_BYTES / (1024 * 1024);

/**
 * Başvuru detayı. Geçersiz/bilinmeyen kimlik → 404. Silme sürecindeki başvuru (BR-153): yalnızca silme
 * ilerlemesi gösterilir — müşteri bilgileri, evraklar, notlar ve normal aksiyonlar okunmaz/sunulmaz.
 */
export default async function ApplicationDetailPage({ params }: PageProps) {
  await requireStaff();
  const { applicationId } = await params;
  if (!z.uuid().safeParse(applicationId).success) notFound();

  let application: ApplicationDetail | null;
  let fileVersions: Awaited<ReturnType<typeof getApplicationFileVersions>> = new Map();
  let workflow: WorkflowDetail | null = null;
  let notes: InternalNoteList = { items: [], total: 0, nextCursor: null };
  let deletion: DeletionProgress | null = null;
  try {
    application = await getApplicationDetail(getDb(), applicationId);
    if (application === null) {
      // Silme sürecindeki başvuru: yalnızca ilerleme okunur (müşteri verisi, evrak, not okunmaz).
      deletion = await getDeletionProgress(getDb(), applicationId);
    } else {
      fileVersions = await getApplicationFileVersions(getDb(), applicationId);
      workflow = await getWorkflowDetail(getDb(), applicationId);
      notes = await listInternalNotes(getDb(), applicationId);
    }
  } catch (error) {
    console.error("[applications] Detay okunamadı", { code: pgErrorCode(error) ?? "unknown" });
    return (
      <div className="grid gap-6">
        <PageHeader
          title="Başvuru"
          breadcrumb={[
            { label: "Panel", href: "/dashboard" },
            { label: "Başvurular", href: "/dashboard/applications" },
            { label: "Başvuru" },
          ]}
        />
        <ErrorState />
      </div>
    );
  }
  if (application === null && deletion !== null) {
    return (
      <div className="grid gap-6">
        <PageHeader
          title={deletion.applicationNumber}
          description={messages.deletion.progressTitle}
          breadcrumb={[
            { label: "Panel", href: "/dashboard" },
            { label: "Başvurular", href: "/dashboard/applications" },
            { label: deletion.applicationNumber },
          ]}
        />
        <DeletionProgressCard progress={deletion} />
      </div>
    );
  }
  if (application === null || workflow === null) notFound();

  // İzinli aksiyonlar ve engeller aynı domain kurallarından (sunucu kilit altında yeniden doğrular).
  const actions = staffActions(application.status, workflow.facts);
  const approvedDocuments = workflow.facts
    .filter((fact) => fact.status === "APPROVED" && fact.activeFileId !== null)
    .map((fact) => ({
      requirementId: fact.requirementId,
      title: fact.title,
      fileId: fact.activeFileId!,
      fileVersion: fact.activeFileVersion,
    }));

  const statusPresentation = APPLICATION_STATUS_PRESENTATION[application.status];
  const customerName = `${application.firstName} ${application.lastName}`;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Breadcrumb
        items={[
          { label: "Panel", href: "/dashboard" },
          { label: "Başvurular", href: "/dashboard/applications" },
          { label: application.applicationNumber },
        ]}
      />

      <section
        aria-labelledby="application-title"
        className="cs-tint-surface cs-enter grid gap-5 rounded-2xl border p-5 shadow-sm sm:p-6"
      >
        <div className="flex min-w-0 flex-wrap items-start gap-4">
          <StatusTile
            icon={APPLICATION_STATUS_ICON[application.status]}
            tone={statusPresentation.tone}
            className="size-14 rounded-2xl [&>svg]:size-7"
          />
          <div className="grid min-w-0 flex-1 gap-1">
            <p className="text-xs font-semibold tracking-[0.08em] text-subtle-foreground uppercase">
              Başvuru
            </p>
            <h1
              id="application-title"
              className="text-lg leading-7 font-semibold tracking-tight wrap-anywhere text-foreground tabular-nums sm:text-[1.75rem] sm:leading-9 sm:whitespace-nowrap"
            >
              {application.applicationNumber}
            </h1>
            <p className="text-base wrap-anywhere text-muted-foreground">
              <span className="font-medium text-foreground">{customerName}</span> ·{" "}
              {application.serviceName}
            </p>
          </div>
          <span className="hidden sm:inline-flex">
            <ApplicationStatusBadge status={application.status} />
          </span>
        </div>
        <dl
          className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border lg:grid-cols-[max-content_repeat(4,minmax(0,1fr))]"
          data-testid="application-summary"
        >
          <div className="hidden gap-1 bg-card px-4 py-3 sm:grid">
            <dt className="text-xs text-subtle-foreground">Başvuru numarası</dt>
            {/* PHASE 11: numara tire noktasında bölünmez (tek satır, tabular). */}
            <dd className="font-semibold whitespace-nowrap tabular-nums">
              {application.applicationNumber}
            </dd>
          </div>
          <div className="col-span-2 grid gap-1 bg-card px-4 py-3 sm:col-span-1">
            <dt className="text-xs text-subtle-foreground">Durum</dt>
            <dd className={`font-semibold ${TONE[statusPresentation.tone].text}`}>
              {statusPresentation.label}
            </dd>
          </div>
          <div className="col-span-2 grid gap-1 bg-card px-4 py-3 sm:col-span-1">
            <dt className="text-xs text-subtle-foreground">Hizmet (başvuru anındaki ad)</dt>
            <dd className="font-medium wrap-anywhere">{application.serviceName}</dd>
          </div>
          <div className="grid gap-1 bg-card px-4 py-3">
            <dt className="text-xs text-subtle-foreground">Oluşturulma</dt>
            <dd className="tabular-nums">
              <time dateTime={application.createdAt}>{formatDateTime(application.createdAt)}</time>
            </dd>
          </div>
          <div className="grid gap-1 bg-card px-4 py-3 sm:col-span-2 lg:col-span-1">
            <dt className="text-xs text-subtle-foreground">Son güncelleme</dt>
            <dd className="tabular-nums">
              <time dateTime={application.updatedAt}>{formatDateTime(application.updatedAt)}</time>
            </dd>
          </div>
        </dl>
      </section>

      <section
        aria-labelledby="workflow-title"
        className="grid gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="inline-flex size-9 items-center justify-center rounded-xl bg-primary-light text-primary"
            >
              <Route className="size-[1.125rem]" />
            </span>
            <h2 id="workflow-title" className="text-base leading-6 font-semibold tracking-tight">
              Başvuru süreci ve işlemler
            </h2>
          </div>
          <ApplicationStatusBadge status={application.status} />
        </div>
        {application.status === "CANCELLED" ? (
          <JourneyCancelled>
            <p className="font-medium">Başvuru iptal edildi.</p>
            <p className="text-sm text-muted-foreground">
              {APPLICATION_STATUS_STAFF_HINT.CANCELLED}
            </p>
          </JourneyCancelled>
        ) : (
          <>
            <JourneyMeter status={application.status} />
            <JourneyTrack status={application.status} layout="staff" />
            <p className="flex items-start gap-2 rounded-xl bg-muted/60 px-4 py-3 text-sm text-foreground">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
              {APPLICATION_STATUS_STAFF_HINT[application.status]}
            </p>
          </>
        )}
        <div className="grid gap-3 border-t pt-5">
          <h3 className="text-sm font-semibold text-foreground">Kullanılabilir işlemler</h3>
          {actions.length > 0 ? (
            <WorkflowPanel
              applicationId={application.id}
              version={application.version}
              actions={actions}
              approvedDocuments={approvedDocuments}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Bu durumda yapılabilecek işlem yok.</p>
          )}
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
        <div className="grid min-w-0 gap-6">
          <section
            aria-labelledby="documents-title"
            className="grid gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-strong"
              >
                <FolderCheck className="size-[1.125rem]" />
              </span>
              <div className="grid gap-1">
                <h2
                  id="documents-title"
                  className="text-base leading-6 font-semibold tracking-tight"
                >
                  Evrak gereksinimleri
                </h2>
                <p className="text-sm text-muted-foreground">
                  Başvuru anında kopyalanan liste (hizmet kataloğundaki sonraki değişikliklerden
                  etkilenmez). Yalnızca PDF, dosya başına en fazla {MAX_PDF_MB} MB, evrak başına tek
                  aktif dosya; önceki versiyonlar geçmişte korunur. Evrak kararları (onay/düzeltme)
                  yalnızca &ldquo;İncelemede&rdquo; durumunda ve ekranda görünen dosya versiyonu
                  için verilir.
                </p>
              </div>
            </div>
            <StaffDocumentProgress requirements={application.requirements} />
            <UploadQueueProvider>
              <UploadQueueSummary />
              <ol
                className="-mx-5 -mb-5 divide-y border-t sm:-mx-6 sm:-mb-6"
                data-testid="application-requirements"
              >
                {application.requirements.map((requirement, index) => (
                  <StaffDocumentCard
                    key={requirement.id}
                    index={index}
                    requirement={requirement}
                    applicationStatus={application.status}
                    versions={fileVersions.get(requirement.id) ?? []}
                    reviews={workflow.reviewsByRequirement.get(requirement.id) ?? []}
                  />
                ))}
              </ol>
            </UploadQueueProvider>
          </section>

          <section
            aria-labelledby="history-title"
            className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="history-title" className="text-base leading-6 font-semibold tracking-tight">
                Başvuru geçmişi
              </h2>
              <Link
                prefetch={false}
                href={`/dashboard/audit-logs?applicationId=${application.id}`}
                className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                data-testid="application-audit-link"
              >
                {messages.auditLogs.applicationHistoryLink}
              </Link>
            </div>
            <ol className="grid" data-testid="application-history">
              {workflow.history.map((entry, index) => {
                const status = entry.toStatus as keyof typeof APPLICATION_STATUS_PRESENTATION;
                const presentation = APPLICATION_STATUS_PRESENTATION[status];
                const Icon = APPLICATION_STATUS_ICON[status];
                const last = index === workflow.history.length - 1;
                return (
                  <li key={entry.id} className="relative flex gap-3 pb-5 text-sm last:pb-0">
                    {last ? null : (
                      <span
                        aria-hidden="true"
                        className="absolute top-9 bottom-1 left-[1.0625rem] w-px bg-border-strong"
                      />
                    )}
                    <StatusTile icon={Icon} tone={presentation.tone} />
                    <div className="grid min-w-0 flex-1 gap-0.5 pt-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <span>
                          {TRANSITION_HISTORY_LABELS[
                            entry.transitionCode as keyof typeof TRANSITION_HISTORY_LABELS
                          ] ?? entry.transitionCode}{" "}
                          → <strong className="font-semibold">{presentation.label}</strong>
                        </span>
                        <time
                          dateTime={entry.createdAt}
                          className="text-xs text-subtle-foreground tabular-nums"
                        >
                          {formatDateTime(entry.createdAt)}
                        </time>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {entry.actor}
                        {entry.onBehalfOfCustomer ? " (müşteri adına)" : ""}
                      </span>
                      {entry.reason ? (
                        <p className="mt-1 rounded-lg bg-muted/60 px-3 py-2 text-xs wrap-anywhere whitespace-pre-line text-muted-foreground">
                          Gerekçe (personel içi): {entry.reason}
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section
            aria-labelledby="comments-title"
            className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
          >
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="inline-flex size-9 items-center justify-center rounded-xl bg-processing-soft text-processing-strong"
              >
                <MessageSquareText className="size-[1.125rem]" />
              </span>
              <h2 id="comments-title" className="text-base leading-6 font-semibold tracking-tight">
                {messages.workflow.commentsTitle}
              </h2>
            </div>
            {workflow.comments.length === 0 ? (
              <p className="text-sm text-muted-foreground">{messages.workflow.noComments}</p>
            ) : (
              <ol className="grid gap-3" data-testid="staff-comments">
                {workflow.comments.map((comment) => (
                  <li key={comment.id} className="flex gap-3 text-sm">
                    <InitialsAvatar name={comment.author} className="size-8 text-xs" />
                    <div className="grid min-w-0 flex-1 gap-1 rounded-2xl rounded-tl-sm bg-muted/60 px-4 py-3">
                      <p className="wrap-anywhere whitespace-pre-line">{comment.body}</p>
                      <p className="text-xs text-subtle-foreground">
                        {comment.author}
                        {comment.documentTitle ? ` · ${comment.documentTitle}` : ""} ·{" "}
                        <time dateTime={comment.createdAt}>
                          {formatDateTime(comment.createdAt)}
                        </time>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <CommentForm applicationId={application.id} />
          </section>
        </div>
        <aside aria-label="Müşteri ve yönetim" className="grid min-w-0 gap-6">
          <CustomerInfoCard
            applicationId={application.id}
            version={application.version}
            customer={{
              firstName: application.firstName,
              lastName: application.lastName,
              phone: application.phoneDisplay,
              email: application.email,
            }}
          />
          <AccessLinkCard
            applicationId={application.id}
            applicationNumber={application.applicationNumber}
            customerName={customerName}
            activeLink={application.activeLink}
            lastRevokedAt={application.lastRevokedAt}
          />
          <InternalNotesSection applicationId={application.id} notes={notes} />

          <DeletionDangerZone
            applicationId={application.id}
            applicationNumber={application.applicationNumber}
            version={application.version}
          />
        </aside>
      </div>
    </div>
  );
}
