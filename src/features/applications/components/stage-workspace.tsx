import {
  PhoneCall,
  CalendarHeart,
  TicketsPlane,
  Presentation,
  CalendarCog,
  CalendarCheck,
  CalendarClock,
  ClipboardPen,
  ExternalLink,
  Receipt,
  UserRoundPlus,
  type LucideIcon,
} from "lucide-react";

import type { ApplicationStatus, StaffDocumentKind, VisaFeeStatus } from "@/config/statuses";
import { Ds160ConfirmationUpload } from "@/features/applications/components/ds160-confirmation-upload";
import { FollowUpPanel } from "@/features/applications/components/follow-up-panel";
import { AppointmentDayPanel } from "@/features/applications/components/appointment-day-panel";
import { buildAppointmentDayChecklist } from "@/features/applications/domain/appointment-day";
import {
  ReservationsPanel,
  type ReservationDocument,
} from "@/features/applications/components/reservations-panel";
import { TrainingVideoDialog } from "@/features/applications/components/training-video-dialog";
import { MockInterviewPanel } from "@/features/applications/components/mock-interview-panel";
import { PreparationPlanningPanel } from "@/features/applications/components/preparation-planning-panel";
import type { PreparationWindow } from "@/features/applications/domain/preparation";
import { AppointmentBookingPanel } from "@/features/applications/components/appointment-booking-panel";
import { AppointmentDatePanel } from "@/features/applications/components/appointment-date-panel";
import { VisaFeePanel } from "@/features/applications/components/visa-fee-panel";
import { AppointmentAccountCard } from "@/features/appointment-account/components/appointment-account-card";
import type { AppointmentAccountView } from "@/features/appointment-account/service";
import { UploadQueueProvider } from "@/features/documents/components/upload-queue";
import { UploadedFile } from "@/features/documents/components/uploaded-file";
import type { StaffActiveFile } from "@/features/documents/queries";

/** Resmî DS-160 başvurusu (ABD Dışişleri — CEAC). Personel formu burada doldurur. */
const CEAC_DS160_URL = "https://ceac.state.gov/genniv/";
/**
 * ABD vize randevu sistemi (usvisascheduling.com) giriş/kayıt sayfası — Product Owner'ın verdiği adres
 * (OD-37). Personel müşteri adına hesabı burada oluşturur.
 */
const APPOINTMENT_SYSTEM_URL =
  "https://atlasauth.b2clogin.com/atlasauth.onmicrosoft.com/oauth2/v2.0/authorize?p=B2C_1A_ATOPRODUCTION_ATLAS_CLAIM_PROFILE&client_id=607d08d6-b63b-4735-ad82-05dfcff7efa4&nonce=defaultNonce&redirect_uri=https%3A%2F%2Fwww.usvisascheduling.com%2Ftr-TR%2FSignIn&scope=openid&response_type=id_token&prompt=login&ui_locales=tr-TR";
/** Müşterinin doldurup yüklediği ön bilgi formu (katalog başlığı — D-167). */
const PRE_FORM_TITLE = "DS-160 Ön Bilgi Formu";

type CustomerDocument = { readonly id: string; readonly title: string };
type StaffDocument = { readonly id: string; readonly title: string; readonly version: number };

/** Çalışma alanı gösterilen aşamalar (evrak onayı sonrası — OD-36, OD-37). */
export const STAGE_WORKSPACE_STATUSES = [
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
] as const satisfies readonly ApplicationStatus[];
type WorkspaceStatus = (typeof STAGE_WORKSPACE_STATUSES)[number];

export function isStageWorkspaceStatus(status: ApplicationStatus): status is WorkspaceStatus {
  return (STAGE_WORKSPACE_STATUSES as readonly ApplicationStatus[]).includes(status);
}

const STAGE: Record<WorkspaceStatus, { readonly title: string; readonly icon: LucideIcon }> = {
  DS160: { title: "DS-160 Başvuru Formu", icon: ClipboardPen },
  APPOINTMENT_ACCOUNT: { title: "Randevu Hesabı", icon: UserRoundPlus },
  VISA_FEE: { title: "Vize Harcı", icon: Receipt },
  APPOINTMENT_DATE: { title: "Randevu Tarihi", icon: CalendarClock },
  APPOINTMENT_BOOKING: { title: "Randevu Alma", icon: CalendarCheck },
  PREPARATION_PLANNING: { title: "Hazırlık Planlaması", icon: CalendarCog },
  MOCK_INTERVIEW: { title: "Prova", icon: Presentation },
  RESERVATIONS: { title: "Rezervasyonlar", icon: TicketsPlane },
  APPOINTMENT_DAY: { title: "Randevu Günü", icon: CalendarHeart },
  FOLLOW_UP: { title: "Geri Bildirim", icon: PhoneCall },
};

/**
 * Evrak onayı sonrası personel çalışma alanı (OD-36, OD-37; D-168). Aşamaya göre:
 * - `DS160`: CEAC bağlantısı, müşterinin ön bilgi formu, DS-160 onay belgesi yükleme (PDF, mevcut
 *   doğrulamalı yükleme hattı).
 * - `APPOINTMENT_ACCOUNT`: müşteri adına hesap açılacak randevu sistemi bağlantısı.
 * - `VISA_FEE` (D-177): danışanın telefonu, arama talimatı ve ödeme alt statüsü (`VisaFeePanel`).
 * - `APPOINTMENT_DATE` (D-184): danışanı arama bloğu + 3 uygun tarihin girildiği modal.
 * - `APPOINTMENT_BOOKING` (D-185): randevu sistemi yönergesi + randevu bilgileri/onay belgesi modalı.
 * - `MOCK_INTERVIEW` (D-192): bilgi şeridi, şematik prova akışı, ipuçları; prova günü "Prova yapıldı".
 * - `PREPARATION_PLANNING` (D-189): randevuya > 10 gün varsa bilgilendirme; ≤ 10 gün ise arama bloğu +
 *   mülakat provası günü/saati modalı.
 * DS-160 onay belgesi yalnızca `DS160` aşamasında burada (yükleme/kaldırma/değiştirme); sonraki
 * aşamalarda (D-175) bu alanda gösterilmez — müşteriye ait evraklarla birlikte yan paneldeki kompakt
 * düğme + modala taşınır (`CustomerDocumentsDialog`, D-170). Müşteriye ait evraklar da artık bu alanda
 * değil — aynı modalda.
 * `documents`/`activeFiles` yalnızca DS-160 ön bilgi formunu bulmak için kullanılır.
 */
export function StageWorkspace({
  status,
  documents,
  confirmation,
  appointmentConfirmation,
  activeFiles,
  application,
  appointmentAccount,
  preparation,
  mockInterviewDaysUntil,
  reservationDocuments,
}: {
  readonly status: WorkspaceStatus;
  readonly documents: readonly CustomerDocument[];
  readonly confirmation: StaffDocument | null;
  /** D-185: Randevu Alma aşamasının personel belgesi (randevu onay belgesi). */
  readonly appointmentConfirmation: StaffDocument | null;
  readonly activeFiles: ReadonlyMap<string, StaffActiveFile>;
  readonly application: {
    readonly id: string;
    readonly version: number;
    readonly visaFeeStatus: VisaFeeStatus | null;
    readonly preferredAppointmentDates: readonly string[] | null;
    readonly appointmentAt: string | null;
    readonly appointmentConsulate: string | null;
    readonly appointmentNotified: boolean;
    readonly mockInterviewAt: string | null;
    readonly mockInterviewDone: boolean;
    readonly reservationsNotified: boolean;
    readonly appointmentDayNotified: boolean;
    readonly followUpDone: boolean;
    readonly staffDocuments: readonly { readonly id: string; readonly kind: StaffDocumentKind }[];
    readonly firstName: string;
    readonly lastName: string;
    readonly phoneE164: string;
    readonly phoneDisplay: string;
  };
  /** D-178: kayıtlı randevu hesabı (gizli alanlar hariç — D-180); yoksa `null`. */
  readonly appointmentAccount: AppointmentAccountView | null;
  /** D-189: Hazırlık Planlaması penceresi (sunucuda, Europe/Istanbul günüyle); diğer aşamalarda `null`. */
  readonly preparation: {
    readonly planning: PreparationWindow;
    readonly activationDay: string;
  } | null;
  /** D-192: Prova gününe kalan gün (Europe/Istanbul; sunucuda); diğer aşamalarda `null`. */
  readonly mockInterviewDaysUntil: number | null;
  /** D-195: Rezervasyonlar aşamasının dört belgesi (adım sırasıyla). */
  readonly reservationDocuments: readonly ReservationDocument[];
}) {
  const uploaded = documents.flatMap((document) => {
    const file = activeFiles.get(document.id);
    return file === undefined ? [] : [{ ...document, file }];
  });
  const preForm = uploaded.find((document) => document.title === PRE_FORM_TITLE) ?? null;
  const confirmationFile = confirmation ? (activeFiles.get(confirmation.id) ?? null) : null;
  const editable = status === "DS160" && confirmation !== null;
  const { title, icon: StageIcon } = STAGE[status];

  return (
    <section
      aria-labelledby="stage-title"
      className="grid gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
      data-testid="stage-workspace"
      data-stage={status}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-processing-soft text-processing-strong"
        >
          <StageIcon className="size-[1.125rem]" />
        </span>
        <h2 id="stage-title" className="text-base leading-6 font-semibold tracking-tight">
          {title}
        </h2>
      </div>

      {status === "APPOINTMENT_ACCOUNT" ? (
        <div className="grid gap-2 rounded-xl bg-muted/50 p-3" data-testid="appointment-account">
          <p className="text-xs text-muted-foreground">
            Müşteri adına randevu sisteminde (usvisascheduling.com) hesap oluşturun, bilgilerini
            aşağıya kaydedin; ardından &quot;Vize Harcı Aşamasına Geç&quot; ile ilerleyin.
          </p>
          <ExternalButton href={APPOINTMENT_SYSTEM_URL} testId="appointment-system-link">
            Randevu Sistemini Aç
          </ExternalButton>
        </div>
      ) : null}

      {status === "VISA_FEE" ? (
        <VisaFeePanel
          applicationId={application.id}
          version={application.version}
          status={application.visaFeeStatus}
          phoneE164={application.phoneE164}
          phoneDisplay={application.phoneDisplay}
        />
      ) : null}

      {status === "APPOINTMENT_ACCOUNT" ? (
        <AppointmentAccountCard
          applicationId={application.id}
          version={application.version}
          editable={status === "APPOINTMENT_ACCOUNT"}
          account={appointmentAccount}
        />
      ) : null}

      {status === "RESERVATIONS" ? (
        <ReservationsPanel
          applicationId={application.id}
          version={application.version}
          notified={application.reservationsNotified}
          customer={application}
          documents={reservationDocuments}
        />
      ) : null}

      {status === "FOLLOW_UP" ? (
        <FollowUpPanel
          applicationId={application.id}
          version={application.version}
          done={application.followUpDone}
          appointmentAt={application.appointmentAt}
          consulate={application.appointmentConsulate}
          phoneE164={application.phoneE164}
          phoneDisplay={application.phoneDisplay}
        />
      ) : null}

      {status === "APPOINTMENT_DAY" ? (
        <AppointmentDayPanel
          items={buildAppointmentDayChecklist({
            customerDocuments: documents,
            staffDocuments: application.staffDocuments,
            activeFiles,
          })}
          applicationId={application.id}
          version={application.version}
          notified={application.appointmentDayNotified}
          customer={application}
          appointmentAt={application.appointmentAt}
          consulate={application.appointmentConsulate}
        />
      ) : null}

      {status === "MOCK_INTERVIEW" &&
      mockInterviewDaysUntil !== null &&
      application.appointmentAt !== null &&
      application.mockInterviewAt !== null ? (
        <MockInterviewPanel
          applicationId={application.id}
          version={application.version}
          appointmentAt={application.appointmentAt}
          mockInterviewAt={application.mockInterviewAt}
          daysUntil={mockInterviewDaysUntil}
          done={application.mockInterviewDone}
          phoneE164={application.phoneE164}
          phoneDisplay={application.phoneDisplay}
        />
      ) : null}

      {status === "PREPARATION_PLANNING" &&
      preparation !== null &&
      application.appointmentAt !== null ? (
        <PreparationPlanningPanel
          applicationId={application.id}
          version={application.version}
          appointmentAt={application.appointmentAt}
          mockInterviewAt={application.mockInterviewAt}
          planning={preparation.planning}
          activationDay={preparation.activationDay}
          phoneE164={application.phoneE164}
          phoneDisplay={application.phoneDisplay}
        />
      ) : null}

      {status === "APPOINTMENT_BOOKING" ? (
        <AppointmentBookingPanel
          applicationId={application.id}
          version={application.version}
          preferredDates={application.preferredAppointmentDates}
          appointmentAt={application.appointmentAt}
          consulate={application.appointmentConsulate}
          notified={application.appointmentNotified}
          customer={application}
          confirmation={appointmentConfirmation}
          confirmationFile={
            appointmentConfirmation ? (activeFiles.get(appointmentConfirmation.id) ?? null) : null
          }
        />
      ) : null}

      {status === "APPOINTMENT_DATE" ? (
        <AppointmentDatePanel
          applicationId={application.id}
          version={application.version}
          phoneE164={application.phoneE164}
          phoneDisplay={application.phoneDisplay}
          dates={application.preferredAppointmentDates}
        />
      ) : null}

      {status === "DS160" ? (
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="grid gap-1.5 rounded-xl border p-3">
            <h3 className="text-sm font-semibold">Resmî DS-160 başvurusu</h3>
            <p className="text-xs text-muted-foreground">
              Ön bilgi formundaki bilgilerle CEAC&apos;ta doldurun.
            </p>
            <ExternalButton href={CEAC_DS160_URL} testId="ceac-link">
              CEAC&apos;ta DS-160&apos;ı Aç
            </ExternalButton>
          </div>
          <div className="grid gap-1.5 rounded-xl border p-3">
            <h3 className="text-sm font-semibold">Müşterinin ön bilgi formu</h3>
            <p className="text-xs text-muted-foreground">Müşterinin doldurup gönderdiği form.</p>
            {preForm ? (
              <UploadedFile
                filename={preForm.file.filename}
                downloadHref={`/api/files/${preForm.file.id}?disposition=attachment`}
                size="compact"
                testId="ds160-pre-form"
              />
            ) : (
              <p className="flex min-h-10 items-center text-xs text-subtle-foreground">
                Ön bilgi formu bulunmuyor.
              </p>
            )}
          </div>
          <TrainingVideoDialog />
        </div>
      ) : null}

      {status === "DS160" ? (
        <div className="grid gap-1.5" data-testid="ds160-confirmation">
          <h3 className="text-sm font-semibold">DS-160 onay belgesi</h3>
          {editable ? (
            <UploadQueueProvider>
              <Ds160ConfirmationUpload
                documentEndpoint={`/api/documents/${confirmation.id}`}
                expectedVersion={confirmation.version}
                file={confirmationFile}
              />
            </UploadQueueProvider>
          ) : (
            <p className="text-sm text-subtle-foreground">Onay belgesi yüklenmedi.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** Dış sistem bağlantısı: yeni sekme, `noreferrer` (başvuru adresi dış siteye gönderilmez). */
function ExternalButton({
  href,
  testId,
  children,
}: {
  readonly href: string;
  readonly testId: string;
  readonly children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-9 w-fit items-center gap-1.5 rounded-lg bg-primary px-3 text-[0.8125rem] font-medium text-primary-foreground shadow-xs transition-colors duration-(--duration-fast) hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
      data-testid={testId}
    >
      {children}
      <ExternalLink aria-hidden="true" className="size-4" />
      <span className="sr-only">(yeni sekmede açılır)</span>
    </a>
  );
}
