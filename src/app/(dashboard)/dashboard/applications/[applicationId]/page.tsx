import { FolderCheck, Info, MessageSquareText, Route, Star } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ErrorState } from "@/components/dashboard/error-state";
import { PageHeader } from "@/components/dashboard/page-header";
import { AccessLinkCard } from "@/features/applications/components/access-link-card";
import { ApplicationStatusBadge } from "@/features/applications/components/application-status-badge";
import { CustomerInfoCard } from "@/features/applications/components/customer-info-card";
import { staffActions } from "@/features/applications/domain/application-status";
import {
  APPLICATION_STATUS_PRESENTATION,
  APPLICATION_STATUS_STAFF_HINT,
} from "@/features/applications/domain/status-labels";
import { getApplicationDetail, type ApplicationDetail } from "@/features/applications/queries";
import { revealAccessLink } from "@/features/applications/service";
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
import { getAccessTokenEnv, type AccessTokenEnv } from "@/server/env";

export const metadata: Metadata = { title: "Başvuru Detayı | CS Global" };

type PageProps = { params: Promise<{ applicationId: string }> };

/**
 * Başvuru detayı. Geçersiz/bilinmeyen kimlik → 404. Silme sürecindeki başvuru (BR-153): yalnızca silme
 * ilerlemesi gösterilir — müşteri bilgileri, evraklar, notlar ve normal aksiyonlar okunmaz/sunulmaz.
 */
/**
 * OD-34: aktif müşteri bağlantısı detayda sürekli görünür — sunucuda çözülür (salt okunur). Anahtar
 * yapılandırması eksik veya çözme başarısızsa sayfa çalışmaya devam eder (bağlantı yerine kısa bilgi).
 */
async function readAccessLink(applicationId: string): Promise<string | null> {
  let env: AccessTokenEnv;
  try {
    env = getAccessTokenEnv();
  } catch {
    return null;
  }
  const result = await revealAccessLink(getDb(), applicationId, env);
  return result.ok ? result.data.accessLink : null;
}

export default async function ApplicationDetailPage({ params }: PageProps) {
  await requireStaff();
  const { applicationId } = await params;
  if (!z.uuid().safeParse(applicationId).success) notFound();

  let application: ApplicationDetail | null;
  let fileVersions: Awaited<ReturnType<typeof getApplicationFileVersions>> = new Map();
  let workflow: WorkflowDetail | null = null;
  let notes: InternalNoteList = { items: [], total: 0, nextCursor: null };
  let deletion: DeletionProgress | null = null;
  let accessLink: string | null = null;
  try {
    application = await getApplicationDetail(getDb(), applicationId);
    if (application === null) {
      // Silme sürecindeki başvuru: yalnızca ilerleme okunur (müşteri verisi, evrak, not okunmaz).
      deletion = await getDeletionProgress(getDb(), applicationId);
    } else {
      fileVersions = await getApplicationFileVersions(getDb(), applicationId);
      workflow = await getWorkflowDetail(getDb(), applicationId);
      notes = await listInternalNotes(getDb(), applicationId);
      if (application.activeLink !== null) accessLink = await readAccessLink(applicationId);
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

      {/* Masaüstü: solda içerik, sağda başlığın altında sabit kalan yan panel (kendi içinde kayar). */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <div className="grid min-w-0 gap-6">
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
                <dt className="text-xs text-subtle-foreground">Hizmet</dt>
                <dd className="font-medium wrap-anywhere">{application.serviceName}</dd>
              </div>
              <div className="grid gap-1 bg-card px-4 py-3">
                <dt className="text-xs text-subtle-foreground">Oluşturulma</dt>
                <dd className="tabular-nums">
                  <time dateTime={application.createdAt}>
                    {formatDateTime(application.createdAt)}
                  </time>
                </dd>
              </div>
              <div className="grid gap-1 bg-card px-4 py-3 sm:col-span-2 lg:col-span-1">
                <dt className="text-xs text-subtle-foreground">Son güncelleme</dt>
                <dd className="tabular-nums">
                  <time dateTime={application.updatedAt}>
                    {formatDateTime(application.updatedAt)}
                  </time>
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
                <h2
                  id="workflow-title"
                  className="text-base leading-6 font-semibold tracking-tight"
                >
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

          <section
            aria-labelledby="documents-title"
            className="@container grid gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
          >
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-strong"
              >
                <FolderCheck className="size-[1.125rem]" />
              </span>
              <h2 id="documents-title" className="text-base leading-6 font-semibold tracking-tight">
                Evrak gereksinimleri
              </h2>
            </div>
            <StaffDocumentProgress requirements={application.requirements} />
            <UploadQueueProvider>
              <UploadQueueSummary />
              {application.requirements.some((r) => r.isRequired) && <RequiredLegend />}
              {/* Alan genişliğine göre satır başına 3 / 2 / 1 evrak (masaüstünde 3 — alan kazanımı). */}
              <ol
                className="grid gap-4 @lg:grid-cols-2 @2xl:grid-cols-3"
                data-testid="application-requirements"
              >
                {application.requirements.map((requirement) => (
                  <StaffDocumentCard
                    key={requirement.id}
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
        <aside
          aria-label="Müşteri ve yönetim"
          className="grid min-w-0 gap-6 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto xl:overscroll-contain xl:p-1 xl:-m-1"
          data-testid="detail-side-panel"
        >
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
            activeLink={application.activeLink}
            initialLink={accessLink}
            lastRevokedAt={application.lastRevokedAt}
          />
          <InternalNotesSection applicationId={application.id} notes={notes} />
        </aside>
      </div>
    </div>
  );
}

/** Zorunlu evrak lejantı — yalnızca listede en az bir zorunlu evrak varsa gösterilir. */
function RequiredLegend() {
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span
        aria-hidden="true"
        className="inline-flex size-5 items-center justify-center rounded-full bg-primary/10"
      >
        <Star className="size-3 fill-primary text-primary" />
      </span>
      Yıldızlı olanlar zorunludur
    </p>
  );
}
