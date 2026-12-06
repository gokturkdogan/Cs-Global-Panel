import { CalendarDays, FolderCheck, Plane, Star, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ErrorState } from "@/components/dashboard/error-state";
import { PageHeader } from "@/components/dashboard/page-header";
import { AccessLinkCard } from "@/features/applications/components/access-link-card";
import { ApplicationStatusBadge } from "@/features/applications/components/application-status-badge";
import {
  isStageWorkspaceStatus,
  StageWorkspace,
} from "@/features/applications/components/stage-workspace";
import { CancelledNotice } from "@/features/applications/components/cancelled-notice";
import { CompletionCelebration } from "@/features/applications/components/completion-celebration";
import { CustomerDocumentsDialog } from "@/features/applications/components/customer-documents-dialog";
import { CustomerInfoCard } from "@/features/applications/components/customer-info-card";
import { staffActions } from "@/features/applications/domain/application-status";
import { VISA_FEE_STATUS_PRESENTATION } from "@/features/applications/domain/status-labels";
import { getApplicationDetail, type ApplicationDetail } from "@/features/applications/queries";
import { revealAccessLink } from "@/features/applications/service";
import type { ApplicationStatus } from "@/config/statuses";
import { DeletionProgressCard } from "@/features/deletion/components/deletion-progress-card";
import { getDeletionProgress, type DeletionProgress } from "@/features/deletion/queries";
import { StaffDocumentCard } from "@/features/documents/components/staff-document-card";
import { RESERVATION_DOCUMENT_KINDS } from "@/features/documents/domain/reservations";
import { STAFF_DOCUMENT_STAGE } from "@/features/documents/domain/upload-rules";
import {
  UploadQueueProvider,
  UploadQueueSummary,
} from "@/features/documents/components/upload-queue";
import { StaffDocumentProgress } from "@/features/applications/components/requirement-summary";
import { JourneyTrack } from "@/features/applications/components/application-journey";
import { getActiveFiles } from "@/features/documents/queries";
// InternalNotesSection şimdilik bu sayfada yok — bileşen, action ve sorgular korunur (ileride uygun alana eklenecek).
import { WorkflowPanel } from "@/features/workflow/components/workflow-panel";
import { getWorkflowDetail, type WorkflowDetail } from "@/features/workflow/queries";
import { addDays, formatYmd } from "@/components/ui/calendar-utils";
import {
  daysBetween,
  istanbulDay,
  PREPARATION_ACTIVE_DAYS,
  preparationWindow,
} from "@/features/applications/domain/preparation";
import { messages } from "@/lib/messages";
import { formatDate, toTitleCaseTr } from "@/lib/format";
import { requireStaff } from "@/server/auth/staff";
import { getDb } from "@/server/db/client";
import { pgErrorCode } from "@/server/db/errors";
import { getAccessTokenEnv, type AccessTokenEnv } from "@/server/env";
import { AppointmentAccountPanel } from "@/features/appointment-account/components/appointment-account-card";
import {
  readAppointmentAccount,
  type AppointmentAccountView,
} from "@/features/appointment-account/service";

export const metadata: Metadata = { title: "Başvuru Detayı | CS Global" };

type PageProps = { params: Promise<{ applicationId: string }> };

/**
 * Evrak incelemesi tamamlandıktan sonraki statüler (D-170): müşteri evrakları artık düzenlenemez, bu
 * yüzden büyük evrak ızgarası yerine yan panelde kompakt düğme + modal gösterilir (ekran sadeliği).
 * `DOCUMENTS_APPROVED`/`COMPLETED` yalnızca eski kayıtlarda görülür (OD-36); `DS160`,
 * `APPOINTMENT_ACCOUNT`, `VISA_FEE` için ana alanda ayrıca `StageWorkspace` gösterilir.
 */
const POST_REVIEW_STATUSES = [
  "DOCUMENTS_APPROVED",
  "DS160",
  "APPOINTMENT_ACCOUNT",
  "VISA_FEE",
  "APPOINTMENT_DATE",
  "APPOINTMENT_BOOKING",
  "PREPARATION_PLANNING",
  "MOCK_INTERVIEW",
  "RESERVATIONS",
  "APPOINTMENT_DAY",
  "FOLLOW_UP",
  "COMPLETED",
] as const satisfies readonly ApplicationStatus[];

function isPostReviewStatus(status: ApplicationStatus): boolean {
  return (POST_REVIEW_STATUSES as readonly ApplicationStatus[]).includes(status);
}

/**
 * Başvuru detayı. Geçersiz/bilinmeyen kimlik → 404. Silme sürecindeki başvuru (BR-153): yalnızca silme
 * ilerlemesi gösterilir — müşteri bilgileri, evraklar, notlar ve normal aksiyonlar okunmaz/sunulmaz.
 */
/**
 * OD-34: aktif müşteri bağlantısı detayda sürekli görünür — sunucuda çözülür (salt okunur). Anahtar
 * yapılandırması eksik veya çözme başarısızsa sayfa çalışmaya devam eder (bağlantı yerine kısa bilgi).
 */
/** D-178: randevu hesabı bilgileri Randevu Hesabı ve sonrasında okunur — gizli alanlar okunmaz (D-180). */
const APPOINTMENT_ACCOUNT_STATUSES: readonly ApplicationStatus[] = [
  "APPOINTMENT_ACCOUNT",
  "VISA_FEE",
  "APPOINTMENT_DATE",
  "APPOINTMENT_BOOKING",
  "PREPARATION_PLANNING",
  "MOCK_INTERVIEW",
  "RESERVATIONS",
  "APPOINTMENT_DAY",
  "FOLLOW_UP",
];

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
  let activeFiles: Awaited<ReturnType<typeof getActiveFiles>> = new Map();
  let workflow: WorkflowDetail | null = null;

  let deletion: DeletionProgress | null = null;
  let accessLink: string | null = null;
  let appointmentAccount: AppointmentAccountView | null = null;
  try {
    application = await getApplicationDetail(getDb(), applicationId);
    if (application === null) {
      // Silme sürecindeki başvuru: yalnızca ilerleme okunur (müşteri verisi, evrak, not okunmaz).
      deletion = await getDeletionProgress(getDb(), applicationId);
    } else {
      activeFiles = await getActiveFiles(getDb(), applicationId);
      workflow = await getWorkflowDetail(getDb(), applicationId);
      if (application.activeLink !== null) accessLink = await readAccessLink(applicationId);
      if (APPOINTMENT_ACCOUNT_STATUSES.includes(application.status)) {
        appointmentAccount = await readAppointmentAccount(getDb(), applicationId);
      }
    }
  } catch (error) {
    console.error("[applications] Detay okunamadı", { code: pgErrorCode(error) ?? "unknown" });
    return (
      <div className="grid gap-6">
        <PageHeader title="Başvuru" />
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
        />
        <DeletionProgressCard progress={deletion} />
      </div>
    );
  }
  if (application === null || workflow === null) notFound();

  // D-189: Hazırlık Planlaması penceresi (Europe/Istanbul günü; sunucu yazımda yeniden hesaplar).
  const preparation =
    application.status === "PREPARATION_PLANNING" && application.appointmentAt !== null
      ? (() => {
          const appointmentDay = istanbulDay(new Date(application.appointmentAt));
          return {
            planning: preparationWindow(appointmentDay, istanbulDay(new Date())),
            activationDay: formatYmd(addDays(appointmentDay, -PREPARATION_ACTIVE_DAYS)),
          };
        })()
      : null;
  // D-192: Prova gününe kalan gün (Europe/Istanbul; sunucu "Prova yapıldı" yazımında yeniden hesaplar).
  const mockInterviewDaysUntil =
    application.status === "MOCK_INTERVIEW" && application.mockInterviewAt !== null
      ? daysBetween(istanbulDay(new Date()), istanbulDay(new Date(application.mockInterviewAt)))
      : null;
  // İzinli aksiyonlar ve engeller aynı domain kurallarından (sunucu kilit altında yeniden doğrular).
  // D-189: aşama henüz aktif değilken panelde yalnızca geri alma ve İptal gösterilir (İptal her aşamada).
  const allActions = staffActions(application.status, workflow.facts, workflow.context);
  const actions =
    preparation !== null && !preparation.planning.active
      ? allActions.filter(
          (action) => action.code === "REVERT_TO_APPOINTMENT_BOOKING" || action.code === "CANCEL",
        )
      : allActions;
  const approvedDocuments = workflow.facts
    .filter((fact) => fact.status === "APPROVED" && fact.activeFileId !== null)
    .map((fact) => ({
      requirementId: fact.requirementId,
      title: fact.title,
      fileId: fact.activeFileId!,
    }));

  const customerName = `${application.firstName} ${application.lastName}`;
  const postReview = isPostReviewStatus(application.status);
  // D-175/D-185: personel belgeleri, kendi aşamaları dışında (çalışma alanında düzenlenmedikleri her
  // statüde) müşteriye ait evraklar modalında listelenir — ayrı bir alan kaplamaz.
  const withFile = (item: { readonly id: string; readonly title: string }) => {
    const file = activeFiles.get(item.id);
    return file === undefined
      ? []
      : [{ id: item.id, title: item.title, fileId: file.id, filename: file.filename }];
  };
  const customerDocuments = postReview
    ? [
        ...application.requirements.flatMap(withFile),
        ...application.staffDocuments
          .filter((item) => STAFF_DOCUMENT_STAGE[item.kind] !== application.status)
          .flatMap(withFile),
      ]
    : [];
  const ds160Confirmation =
    application.staffDocuments.find((item) => item.kind === "DS160_CONFIRMATION") ?? null;
  const appointmentConfirmation =
    application.staffDocuments.find((item) => item.kind === "APPOINTMENT_CONFIRMATION") ?? null;
  // D-195: Rezervasyonlar belgeleri adım sırasıyla (aktif dosyalarıyla).
  const reservationDocuments = RESERVATION_DOCUMENT_KINDS.flatMap((kind) => {
    const document = application.staffDocuments.find((item) => item.kind === kind);
    if (document === undefined) return [];
    const file = activeFiles.get(document.id);
    return [
      {
        kind,
        id: document.id,
        version: document.version,
        file: file === undefined ? null : { id: file.id, filename: file.filename },
      },
    ];
  });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {/* Masaüstü: solda içerik, sağda başlığın altında sabit kalan yan panel (kendi içinde kayar). */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <div className="grid min-w-0 gap-6">
          {/* D-204: başvuru özeti + süreç göstergesi + işlemler tek kartta. */}
          <section
            aria-labelledby="application-title"
            className="cs-tint-surface cs-enter grid gap-5 rounded-2xl border p-5 shadow-sm sm:p-6"
            data-testid="application-summary"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              {/* D-205: numara + ad soyad alt alta; yanında aynı satırda tarih ve hizmet kutuları. */}
              <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
                <div className="grid min-w-0 gap-0.5">
                  <h1
                    id="application-title"
                    className="text-lg leading-7 font-semibold tracking-tight wrap-anywhere text-foreground tabular-nums sm:text-[1.75rem] sm:leading-9 sm:whitespace-nowrap"
                  >
                    {application.applicationNumber}
                  </h1>
                  <span
                    className="text-base font-medium text-muted-foreground"
                    data-testid="customer-name"
                  >
                    {toTitleCaseTr(customerName)}
                  </span>
                </div>
                <dl className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
                  <SummaryItem icon={CalendarDays} label="Oluşturulma">
                    <time dateTime={application.createdAt}>
                      {formatDate(application.createdAt)}
                    </time>
                  </SummaryItem>
                  <SummaryItem icon={Plane} label="Hizmet" title={application.serviceName}>
                    {application.serviceName}
                  </SummaryItem>
                </dl>
              </div>
              <ApplicationStatusBadge status={application.status} />
            </div>
            {/* D-208: iptalde özet kartında ayrı not yok — bilgilendirme ana alanda (CancelledNotice). */}
            {application.status === "CANCELLED" ? null : (
              <JourneyTrack
                status={application.status}
                layout="staff"
                subStatus={
                  application.status === "VISA_FEE" && application.visaFeeStatus !== null
                    ? {
                        label: VISA_FEE_STATUS_PRESENTATION[application.visaFeeStatus].short,
                        tone: VISA_FEE_STATUS_PRESENTATION[application.visaFeeStatus].tone,
                      }
                    : null
                }
              />
            )}
            {actions.length > 0 ? (
              <div className="border-t pt-4">
                <WorkflowPanel
                  applicationId={application.id}
                  version={application.version}
                  actions={actions}
                  approvedDocuments={approvedDocuments}
                />
              </div>
            ) : null}
          </section>

          {application.status === "CANCELLED" ? <CancelledNotice /> : null}

          {isStageWorkspaceStatus(application.status) ? (
            <StageWorkspace
              status={application.status}
              documents={application.requirements}
              confirmation={ds160Confirmation}
              appointmentConfirmation={appointmentConfirmation}
              reservationDocuments={reservationDocuments}
              activeFiles={activeFiles}
              application={application}
              appointmentAccount={appointmentAccount}
              preparation={preparation}
              mockInterviewDaysUntil={mockInterviewDaysUntil}
            />
          ) : application.status === "COMPLETED" ? (
            <CompletionCelebration customerName={customerName} />
          ) : postReview || application.status === "CANCELLED" ? null : (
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
                <h2
                  id="documents-title"
                  className="text-base leading-6 font-semibold tracking-tight"
                >
                  Evrak gereksinimleri
                </h2>
              </div>
              <StaffDocumentProgress requirements={application.requirements} />
              <UploadQueueProvider>
                <UploadQueueSummary />
                {application.status === "AWAITING_DOCUMENTS" &&
                  application.requirements.some((r) => r.isRequired) && <RequiredLegend />}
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
                      activeFile={activeFiles.get(requirement.id) ?? null}
                    />
                  ))}
                </ol>
              </UploadQueueProvider>
            </section>
          )}
        </div>
        <aside
          aria-label="Müşteri ve yönetim"
          className="grid min-w-0 gap-6 xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)] xl:overflow-y-auto xl:overscroll-contain xl:p-1 xl:-m-1"
          data-testid="detail-side-panel"
        >
          {application.status !== "APPOINTMENT_ACCOUNT" && appointmentAccount !== null ? (
            <AppointmentAccountPanel
              applicationId={application.id}
              account={appointmentAccount}
              details={
                application.status === "APPOINTMENT_BOOKING" ||
                application.status === "PREPARATION_PLANNING" ||
                application.status === "MOCK_INTERVIEW" ||
                application.status === "RESERVATIONS" ||
                application.status === "APPOINTMENT_DAY" ||
                application.status === "FOLLOW_UP"
                  ? {
                      preferredDates: application.preferredAppointmentDates,
                      appointmentAt: application.appointmentAt,
                      consulate: application.appointmentConsulate,
                      confirmationFile: appointmentConfirmation
                        ? (activeFiles.get(appointmentConfirmation.id) ?? null)
                        : null,
                    }
                  : null
              }
            />
          ) : null}
          {postReview ? <CustomerDocumentsDialog documents={customerDocuments} /> : null}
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
          {/* InternalNotesSection şimdilik panelde yok — ileride uygun alana eklenecek. */}
        </aside>
      </div>
    </div>
  );
}

/** D-205: özet kartındaki küçük bilgi kutusu (ikon + etiket + değer). */
function SummaryItem({
  icon: Icon,
  label,
  title,
  children,
}: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly title?: string;
  readonly children: React.ReactNode;
}) {
  return (
    // D-206: arka plansız; solda ince dikey ayraç (|).
    <div className="flex min-w-0 items-center gap-3 border-l pl-5" title={title}>
      <span
        aria-hidden="true"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary"
      >
        <Icon className="size-5" />
      </span>
      <div className="grid min-w-0 gap-0.5">
        <dt className="text-[0.625rem] leading-3 font-medium tracking-wide text-subtle-foreground uppercase">
          {label}
        </dt>
        <dd className="max-w-56 truncate text-sm font-medium tabular-nums">{children}</dd>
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
