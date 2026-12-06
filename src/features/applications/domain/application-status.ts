import {
  CANCELLABLE_STATUSES,
  type ApplicationStatus,
  type DocumentStatus,
  type TransitionCode,
} from "@/config/statuses";

/**
 * Başvuru state machine'i (STATE_TRANSITIONS §1.2, BR-50…BR-62; PHASE 09 — D-108). Saf modül: UI
 * butonları ve sunucu mutasyonları aynı tablodan beslenir; sunucu kilit altında YENİDEN değerlendirir.
 * Hedef statü istemciden alınmaz — aksiyon kodundan (ve T8'de `applications.cancelled_from_status`'tan)
 * sunucu belirler. OD-33: statü geçmişi ve geçiş gerekçesi tutulmaz.
 * Matriste olmayan her geçiş reddedilir. Tek otomatik geçiş (OD-36, D-168): `UNDER_REVIEW`'da son evrak
 * onaylandığında T3 (`APPROVE_DOCUMENTS` → `DS160`) aynı transaction'da uygulanır; diğerleri manueldir.
 * Guard'lar yalnızca müşteri evraklarını değerlendirir (personel belgeleri `DocumentFacts`'e girmez).
 */

export type WorkflowTransition = Exclude<TransitionCode, "CREATE">;

type TransitionRule = {
  readonly from: readonly ApplicationStatus[];
  /** `PREVIOUS`: iptal öncesi statü (T8) — `applications.cancelled_from_status`. */
  readonly to: ApplicationStatus | "PREVIOUS";
  /** Personel dışında yapabilen aktör (yalnızca gönderim). */
  readonly customer: boolean;
};

export const TRANSITIONS: Record<WorkflowTransition, TransitionRule> = {
  SUBMIT: { from: ["AWAITING_DOCUMENTS"], to: "UNDER_REVIEW", customer: true },
  RESUBMIT: { from: ["REVISION_REQUIRED"], to: "UNDER_REVIEW", customer: true },
  REQUEST_REVISION: { from: ["UNDER_REVIEW"], to: "REVISION_REQUIRED", customer: false },
  APPROVE_DOCUMENTS: { from: ["UNDER_REVIEW"], to: "DS160", customer: false },
  CANCEL: { from: CANCELLABLE_STATUSES, to: "CANCELLED", customer: false },
  REOPEN_CANCELLED: { from: ["CANCELLED"], to: "PREVIOUS", customer: false },
  REVERT_TO_REVIEW: { from: ["DOCUMENTS_APPROVED", "DS160"], to: "UNDER_REVIEW", customer: false },
  REVERT_FOR_REVISION: {
    from: ["DOCUMENTS_APPROVED", "DS160"],
    to: "REVISION_REQUIRED",
    customer: false,
  },
  // OD-36: DS-160 onay belgesi yüklendikten sonra Randevu Hesabı.
  COMPLETE_DS160: { from: ["DS160"], to: "APPOINTMENT_ACCOUNT", customer: false },
  // OD-37: müşteri adına randevu hesabı oluşturulunca Vize Harcı.
  COMPLETE_APPOINTMENT_ACCOUNT: { from: ["APPOINTMENT_ACCOUNT"], to: "VISA_FEE", customer: false },
  // D-176: Randevu Hesabı'ndan DS-160'a geri alma (yanlışlıkla ilerletilmiş aşamayı düzeltme).
  REVERT_TO_DS160: { from: ["APPOINTMENT_ACCOUNT"], to: "DS160", customer: false },
  // D-177: vize harcı ödemesi tamamlandı işaretlenince Randevu Tarihi (içeriği sonra tanımlanacak).
  COMPLETE_VISA_FEE: { from: ["VISA_FEE"], to: "APPOINTMENT_DATE", customer: false },
  // D-179: Vize Harcı'ndan Randevu Hesabı'na geri alma (alt statü ve hesap bilgileri korunur).
  REVERT_TO_APPOINTMENT_ACCOUNT: {
    from: ["VISA_FEE"],
    to: "APPOINTMENT_ACCOUNT",
    customer: false,
  },
  // D-185: 3 uygun tarih alınınca Randevu Alma; Randevu Tarihi'nden Vize Harcı'na, Randevu Alma'dan
  // Randevu Tarihi'ne geri alma (veriler korunur).
  COMPLETE_APPOINTMENT_DATE: {
    from: ["APPOINTMENT_DATE"],
    to: "APPOINTMENT_BOOKING",
    customer: false,
  },
  REVERT_TO_VISA_FEE: { from: ["APPOINTMENT_DATE"], to: "VISA_FEE", customer: false },
  REVERT_TO_APPOINTMENT_DATE: {
    from: ["APPOINTMENT_BOOKING"],
    to: "APPOINTMENT_DATE",
    customer: false,
  },
  // D-189: randevu alınıp müşteri bilgilendirilince Hazırlık Planlaması; oradan Randevu Alma'ya geri alma.
  COMPLETE_APPOINTMENT_BOOKING: {
    from: ["APPOINTMENT_BOOKING"],
    to: "PREPARATION_PLANNING",
    customer: false,
  },
  REVERT_TO_APPOINTMENT_BOOKING: {
    from: ["PREPARATION_PLANNING"],
    to: "APPOINTMENT_BOOKING",
    customer: false,
  },
  // D-192: mülakat provası zamanı girilince Prova; oradan Hazırlık Planlaması'na geri alma.
  COMPLETE_PREPARATION_PLANNING: {
    from: ["PREPARATION_PLANNING"],
    to: "MOCK_INTERVIEW",
    customer: false,
  },
  REVERT_TO_PREPARATION_PLANNING: {
    from: ["MOCK_INTERVIEW"],
    to: "PREPARATION_PLANNING",
    customer: false,
  },
  // D-193: prova yapıldı işaretlenince Rezervasyonlar; oradan Prova'ya geri alma.
  COMPLETE_MOCK_INTERVIEW: { from: ["MOCK_INTERVIEW"], to: "RESERVATIONS", customer: false },
  REVERT_TO_MOCK_INTERVIEW: { from: ["RESERVATIONS"], to: "MOCK_INTERVIEW", customer: false },
  // D-195: 4 rezervasyon belgesi eklenip müşteri bilgilendirilince Randevu Günü; oradan geri alma.
  COMPLETE_RESERVATIONS: { from: ["RESERVATIONS"], to: "APPOINTMENT_DAY", customer: false },
  REVERT_TO_RESERVATIONS: { from: ["APPOINTMENT_DAY"], to: "RESERVATIONS", customer: false },
  // D-201: randevu günü bilgilendirmesinden sonra Geri Bildirim; danışanla görüşülünce Tamamlandı.
  COMPLETE_APPOINTMENT_DAY: { from: ["APPOINTMENT_DAY"], to: "FOLLOW_UP", customer: false },
  REVERT_TO_APPOINTMENT_DAY: { from: ["FOLLOW_UP"], to: "APPOINTMENT_DAY", customer: false },
  COMPLETE_FOLLOW_UP: { from: ["FOLLOW_UP"], to: "COMPLETED", customer: false },
  // Tamamlanan başvuru yeniden açılabilir (Geri Bildirim'e döner; veriler korunur).
  REOPEN_COMPLETED: { from: ["COMPLETED"], to: "FOLLOW_UP", customer: false },
};

/** Müşteri evrakları dışındaki guard girdisi (personel belgeleri). */
export type WorkflowContext = {
  /** DS-160 onay belgesinin (personel belgesi) aktif dosyası var mı. */
  readonly ds160ConfirmationUploaded: boolean;
  /** D-177: Vize Harcı alt statüsü `PAYMENT_COMPLETED` mi. */
  readonly visaFeePaid: boolean;
  /** D-180: randevu hesabı bilgileri kaydedilmiş mi. */
  readonly appointmentAccountSaved: boolean;
  /** D-185: danışandan alınan 3 uygun tarih kaydedilmiş mi. */
  readonly preferredDatesSaved: boolean;
  /** D-189: alınan randevu kayıtlı mı / müşteri bilgilendirildi mi (D-187). */
  readonly appointmentBooked: boolean;
  readonly customerNotified: boolean;
  /** D-192: mülakat provası zamanı girilmiş mi. */
  readonly mockInterviewSet: boolean;
  /** D-193: "Prova yapıldı" işaretli mi. */
  readonly mockInterviewDone: boolean;
  /** D-195: 4 rezervasyon belgesinin hepsi yüklü mü / müşteri bilgilendirildi mi. */
  readonly reservationDocumentsComplete: boolean;
  readonly reservationsNotified: boolean;
  /** D-201: randevu günü bilgilendirmesi yapıldı mı / randevu sonrası danışanla görüşüldü mü. */
  readonly appointmentDayNotified: boolean;
  readonly followUpDone: boolean;
};

const NO_CONTEXT: WorkflowContext = {
  ds160ConfirmationUploaded: false,
  visaFeePaid: false,
  appointmentAccountSaved: false,
  preferredDatesSaved: false,
  appointmentBooked: false,
  customerNotified: false,
  mockInterviewSet: false,
  mockInterviewDone: false,
  reservationDocumentsComplete: false,
  reservationsNotified: false,
  appointmentDayNotified: false,
  followUpDone: false,
};

/** Guard'ların değerlendirdiği evrak görünümü (kilit altında gerçek kayıtlardan üretilir). */
export type DocumentFacts = {
  readonly isRequired: boolean;
  readonly status: DocumentStatus;
  /** Doğrulanmış `ACTIVE` dosya var mı (bekleyen/başarısız/eski versiyon sayılmaz). */
  readonly hasActiveFile: boolean;
  /** Süresi dolmamış devam eden yükleme (`UPLOAD_PENDING`/`VALIDATING`). */
  readonly hasPendingUpload: boolean;
};

export type Blocker =
  | "WRONG_STATUS"
  | "MISSING_REQUIRED"
  | "UPLOAD_IN_PROGRESS"
  | "REVISION_PENDING"
  | "PENDING_REVIEW"
  | "NO_REVISION"
  | "NOT_ALL_APPROVED"
  | "DS160_CONFIRMATION_MISSING"
  | "VISA_FEE_NOT_PAID"
  | "APPOINTMENT_ACCOUNT_MISSING"
  | "PREFERRED_DATES_MISSING"
  | "APPOINTMENT_NOT_BOOKED"
  | "CUSTOMER_NOT_NOTIFIED"
  | "MOCK_INTERVIEW_NOT_SET"
  | "MOCK_INTERVIEW_NOT_DONE"
  | "RESERVATION_DOCUMENTS_MISSING"
  | "RESERVATIONS_NOT_NOTIFIED"
  | "APPOINTMENT_DAY_NOT_NOTIFIED"
  | "FOLLOW_UP_NOT_DONE";

/** Gönderim aksiyonu (T1/T4): statüye göre. Gönderilemiyorsa `null`. */
export function submissionTransition(status: ApplicationStatus): "SUBMIT" | "RESUBMIT" | null {
  if (status === "AWAITING_DOCUMENTS") return "SUBMIT";
  if (status === "REVISION_REQUIRED") return "RESUBMIT";
  return null;
}

/**
 * BR-50/51: zorunlu her evrakın aktif dosyası var; hiçbir evrakta devam eden yükleme yok; hiçbir
 * evrak `REVISION_REQUIRED`'da kalmamış. İsteğe bağlı eksikler engellemez. Zorunlu evrakı olmayan
 * hizmette koşullar boş kümede sağlanır (BR-50 metni; yeni politika eklenmedi).
 */
export function submissionBlockers(
  status: ApplicationStatus,
  documents: readonly DocumentFacts[],
): Blocker[] {
  const blockers: Blocker[] = [];
  if (submissionTransition(status) === null) blockers.push("WRONG_STATUS");
  if (documents.some((d) => d.isRequired && !d.hasActiveFile)) blockers.push("MISSING_REQUIRED");
  if (documents.some((d) => d.hasPendingUpload)) blockers.push("UPLOAD_IN_PROGRESS");
  if (documents.some((d) => d.status === "REVISION_REQUIRED")) blockers.push("REVISION_PENDING");
  return blockers;
}

/** BR-59 (T2): `PENDING_REVIEW` kalmamış ve ≥1 evrak `REVISION_REQUIRED`. */
export function requestRevisionBlockers(documents: readonly DocumentFacts[]): Blocker[] {
  const blockers: Blocker[] = [];
  if (documents.some((d) => d.status === "PENDING_REVIEW")) blockers.push("PENDING_REVIEW");
  if (!documents.some((d) => d.status === "REVISION_REQUIRED")) blockers.push("NO_REVISION");
  return blockers;
}

/**
 * BR-60 (T3): `PENDING_REVIEW`/`REVISION_REQUIRED` kalmamış; tüm zorunlu evraklar aktif dosyalı ve
 * `APPROVED`; aktif dosyası olan tüm isteğe bağlı evraklar `APPROVED`.
 */
export function approveDocumentsBlockers(documents: readonly DocumentFacts[]): Blocker[] {
  const blockers: Blocker[] = [];
  if (documents.some((d) => d.status === "PENDING_REVIEW")) blockers.push("PENDING_REVIEW");
  if (documents.some((d) => d.status === "REVISION_REQUIRED")) blockers.push("REVISION_PENDING");
  const unapproved = documents.some(
    (d) =>
      (d.isRequired && (!d.hasActiveFile || d.status !== "APPROVED")) ||
      (!d.isRequired && d.hasActiveFile && d.status !== "APPROVED"),
  );
  if (unapproved) blockers.push("NOT_ALL_APPROVED");
  return blockers;
}

export function transitionBlockers(
  code: WorkflowTransition,
  status: ApplicationStatus,
  documents: readonly DocumentFacts[],
  context: WorkflowContext = NO_CONTEXT,
): Blocker[] {
  if (!TRANSITIONS[code].from.includes(status)) return ["WRONG_STATUS"];
  if (code === "COMPLETE_DS160") {
    return context.ds160ConfirmationUploaded ? [] : ["DS160_CONFIRMATION_MISSING"];
  }
  if (code === "COMPLETE_VISA_FEE") return context.visaFeePaid ? [] : ["VISA_FEE_NOT_PAID"];
  if (code === "COMPLETE_APPOINTMENT_DAY") {
    return context.appointmentDayNotified ? [] : ["APPOINTMENT_DAY_NOT_NOTIFIED"];
  }
  if (code === "COMPLETE_FOLLOW_UP") return context.followUpDone ? [] : ["FOLLOW_UP_NOT_DONE"];
  if (code === "COMPLETE_RESERVATIONS") {
    const blockers: Blocker[] = [];
    if (!context.reservationDocumentsComplete) blockers.push("RESERVATION_DOCUMENTS_MISSING");
    if (!context.reservationsNotified) blockers.push("RESERVATIONS_NOT_NOTIFIED");
    return blockers;
  }
  if (code === "COMPLETE_MOCK_INTERVIEW") {
    return context.mockInterviewDone ? [] : ["MOCK_INTERVIEW_NOT_DONE"];
  }
  if (code === "COMPLETE_PREPARATION_PLANNING") {
    return context.mockInterviewSet ? [] : ["MOCK_INTERVIEW_NOT_SET"];
  }
  if (code === "COMPLETE_APPOINTMENT_BOOKING") {
    const blockers: Blocker[] = [];
    if (!context.appointmentBooked) blockers.push("APPOINTMENT_NOT_BOOKED");
    if (!context.customerNotified) blockers.push("CUSTOMER_NOT_NOTIFIED");
    return blockers;
  }
  if (code === "COMPLETE_APPOINTMENT_DATE") {
    return context.preferredDatesSaved ? [] : ["PREFERRED_DATES_MISSING"];
  }
  if (code === "COMPLETE_APPOINTMENT_ACCOUNT") {
    return context.appointmentAccountSaved ? [] : ["APPOINTMENT_ACCOUNT_MISSING"];
  }
  if (code === "SUBMIT" || code === "RESUBMIT") return submissionBlockers(status, documents);
  if (code === "REQUEST_REVISION") return requestRevisionBlockers(documents);
  if (code === "APPROVE_DOCUMENTS") return approveDocumentsBlockers(documents);
  if (code === "REVERT_FOR_REVISION" && !documents.some((d) => d.status === "APPROVED")) {
    return ["NOT_ALL_APPROVED"];
  }
  return [];
}

export type AvailableAction = {
  readonly code: WorkflowTransition;
  readonly enabled: boolean;
  readonly blockers: readonly Blocker[];
};

/** Personel için mevcut statüden çıkan aksiyonlar (yalnızca matristekiler; pasif olanlar nedenleriyle). */
export function staffActions(
  status: ApplicationStatus,
  documents: readonly DocumentFacts[],
  context: WorkflowContext = NO_CONTEXT,
): AvailableAction[] {
  return (Object.keys(TRANSITIONS) as WorkflowTransition[])
    .filter((code) => TRANSITIONS[code].from.includes(status))
    .map((code) => {
      const blockers = transitionBlockers(code, status, documents, context);
      return { code, enabled: blockers.length === 0, blockers };
    });
}

/** Bir aksiyonun sabit hedefi (T8 hariç). */
export function fixedTarget(code: WorkflowTransition): ApplicationStatus | null {
  const to = TRANSITIONS[code].to;
  return to === "PREVIOUS" ? null : to;
}
