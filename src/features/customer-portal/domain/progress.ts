import type { ApplicationStatus, DocumentStatus } from "@/config/statuses";

/**
 * Müşteri paneli ilerleme kuralları (BUSINESS_RULES §11, BR-110…BR-114, D-092). Saf fonksiyonlar.
 * Süreç göstergesi iş akışı aşamasını gösterir; vize sonucu, olasılık veya süre bildirmez.
 */

/** Personel süreç göstergesi: iş akışının 14 aşaması. */
export const PROCESS_STEPS = [
  "Kayıt Oluşturuldu",
  "Evrak Yükleme",
  "Evrak İnceleme",
  "DS-160",
  "Randevu Hesabı",
  "Vize Harcı",
  "Randevu Tarihi",
  "Randevu Alma",
  "Hazırlık Planlaması",
  "Prova",
  "Rezervasyonlar",
  "Randevu Günü",
  "Geri Bildirim",
  "Tamamlandı",
] as const;

export type ProcessStepLabel = (typeof PROCESS_STEPS)[number];

/**
 * D-219: müşterinin gördüğü aşamalar (11). Randevu Hesabı gösterilmez (Vize Harcı'nın içinde sayılır);
 * Randevu Tarihi + Randevu Alma tek "Randevu Tarihi" aşamasıdır; Geri Bildirim hiç gösterilmez (Randevu
 * Günü sürer).
 */
export const CUSTOMER_PROCESS_STEPS = [
  "Kayıt Oluşturuldu",
  "Evrak Yükleme",
  "Evrak İnceleme",
  "DS-160",
  "Vize Harcı",
  "Randevu Tarihi",
  "Hazırlık Planlaması",
  "Prova",
  "Rezervasyonlar",
  "Randevu Günü",
  "Tamamlandı",
] as const satisfies readonly ProcessStepLabel[];

/** Müşteriye gösterilen (eşlenmiş) statüler — gizli iç aşamalar bu kümede yoktur. */
export type CustomerStatus = Exclude<
  ApplicationStatus,
  "APPOINTMENT_ACCOUNT" | "APPOINTMENT_BOOKING" | "FOLLOW_UP"
>;

/**
 * D-219: iç statünün müşteriye görünen karşılığı. Müşteri DTO'su yalnızca bu değeri taşır (gerçek iç aşama
 * müşteriye gönderilmez); rozet, açıklama ve süreç göstergesi bu değerden çizilir.
 */
export function customerStatus(status: ApplicationStatus): CustomerStatus {
  switch (status) {
    case "APPOINTMENT_ACCOUNT":
      return "VISA_FEE";
    case "APPOINTMENT_BOOKING":
      return "APPOINTMENT_DATE";
    case "FOLLOW_UP":
      return "APPOINTMENT_DAY";
    default:
      return status;
  }
}

export type JourneyAudience = "staff" | "customer";

export type StepState = "done" | "current" | "upcoming";

export type ProcessProgress =
  | {
      readonly kind: "steps";
      readonly steps: readonly { readonly label: ProcessStepLabel; readonly state: StepState }[];
      readonly revision: boolean;
    }
  /** İptal: adım göstergesi yerine nötr bilgi (sahte ilerleme yok). */
  | { readonly kind: "cancelled" };

type StepPosition = { readonly done: number; readonly current: number | null } | null;

/** Personel: tamamlanan adım sayısı ve aktif adım (aktif yoksa null). */
const STEP_MAP = {
  AWAITING_DOCUMENTS: { done: 1, current: 2 },
  UNDER_REVIEW: { done: 2, current: 3 },
  REVISION_REQUIRED: { done: 1, current: 2 },
  DOCUMENTS_APPROVED: { done: 3, current: null },
  DS160: { done: 3, current: 4 },
  APPOINTMENT_ACCOUNT: { done: 4, current: 5 },
  VISA_FEE: { done: 5, current: 6 },
  APPOINTMENT_DATE: { done: 6, current: 7 },
  APPOINTMENT_BOOKING: { done: 7, current: 8 },
  PREPARATION_PLANNING: { done: 8, current: 9 },
  MOCK_INTERVIEW: { done: 9, current: 10 },
  RESERVATIONS: { done: 10, current: 11 },
  APPOINTMENT_DAY: { done: 11, current: 12 },
  FOLLOW_UP: { done: 12, current: 13 },
  COMPLETED: { done: 14, current: null },
  CANCELLED: null,
} as const satisfies Record<ApplicationStatus, StepPosition>;

/** Müşteri (BR §11.1, D-219): `CUSTOMER_PROCESS_STEPS` üzerinde, eşlenmiş statüye göre. */
const CUSTOMER_STEP_MAP = {
  AWAITING_DOCUMENTS: { done: 1, current: 2 },
  UNDER_REVIEW: { done: 2, current: 3 },
  REVISION_REQUIRED: { done: 1, current: 2 },
  DOCUMENTS_APPROVED: { done: 3, current: null },
  DS160: { done: 3, current: 4 },
  VISA_FEE: { done: 4, current: 5 },
  APPOINTMENT_DATE: { done: 5, current: 6 },
  PREPARATION_PLANNING: { done: 6, current: 7 },
  MOCK_INTERVIEW: { done: 7, current: 8 },
  RESERVATIONS: { done: 8, current: 9 },
  APPOINTMENT_DAY: { done: 9, current: 10 },
  COMPLETED: { done: 11, current: null },
  CANCELLED: null,
} as const satisfies Record<CustomerStatus, StepPosition>;

export function processSteps(audience: JourneyAudience): readonly ProcessStepLabel[] {
  return audience === "customer" ? CUSTOMER_PROCESS_STEPS : PROCESS_STEPS;
}

export function processProgress(
  status: ApplicationStatus,
  audience: JourneyAudience = "staff",
): ProcessProgress {
  const map: StepPosition =
    audience === "customer" ? CUSTOMER_STEP_MAP[customerStatus(status)] : STEP_MAP[status];
  if (map === null) return { kind: "cancelled" };
  return {
    kind: "steps",
    revision: status === "REVISION_REQUIRED",
    steps: processSteps(audience).map((label, index) => {
      const step = index + 1;
      const state: StepState =
        step <= map.done ? "done" : step === map.current ? "current" : "upcoming";
      return { label, state };
    }),
  };
}

/**
 * Müşteriye statü açıklaması (STATE_TRANSITIONS §1 "Açıklama (müşteriye)" sütunu). D-219: gizli iç aşamalar
 * müşteriye görünen karşılıklarının metnini taşır (Randevu Hesabı = Vize Harcı, Randevu Alma = Randevu Tarihi,
 * Geri Bildirim = Randevu Günü); portal metni eşlenmiş statüden okur.
 */
export const CUSTOMER_STATUS_MESSAGE = {
  AWAITING_DOCUMENTS: "Gerekli evraklarınızı yükleyip incelemeye gönderin.",
  UNDER_REVIEW: "Evraklarınız ekibimiz tarafından inceleniyor.",
  REVISION_REQUIRED: "Bazı evraklarınızın düzeltilmesi gerekiyor.",
  DOCUMENTS_APPROVED: "Evraklarınız onaylandı. Başvuru işlemlerine geçilecek.",
  DS160: "Evraklarınız onaylandı. DS-160 formunuz danışmanlarımız tarafından hazırlanıyor.",
  APPOINTMENT_ACCOUNT: "DS-160 formunuz tamamlandı. Başvurunuz vize harcı aşamasında.",
  VISA_FEE: "DS-160 formunuz tamamlandı. Başvurunuz vize harcı aşamasında.",
  APPOINTMENT_DATE:
    "Vize harcı ödemeniz alındı. Randevu tarihiniz danışmanlarımız tarafından belirleniyor.",
  APPOINTMENT_BOOKING:
    "Vize harcı ödemeniz alındı. Randevu tarihiniz danışmanlarımız tarafından belirleniyor.",
  PREPARATION_PLANNING:
    "Randevunuz alındı. Mülakat hazırlığınız danışmanlarımız tarafından planlanıyor.",
  MOCK_INTERVIEW: "Mülakat provanız planlandı. Prova günü danışmanlarımız sizi arayacak.",
  RESERVATIONS:
    "Mülakat provanız tamamlandı. Rezervasyon işlemleriniz danışmanlarımız tarafından yürütülüyor.",
  APPOINTMENT_DAY: "Rezervasyon belgeleriniz hazır. Randevu gününüz yaklaşıyor.",
  FOLLOW_UP: "Rezervasyon belgeleriniz hazır. Randevu gününüz yaklaşıyor.",
  COMPLETED: "CS Global danışmanlık süreciniz tamamlandı.",
  CANCELLED: "Bu başvuru iptal edilmiştir.",
} as const satisfies Record<ApplicationStatus, string>;

/** Müşterinin evrak yükleyebildiği/gönderebildiği statüler (DESIGN_SYSTEM §7 madde 10). */
export const CUSTOMER_EDITABLE_STATUSES = [
  "AWAITING_DOCUMENTS",
  "REVISION_REQUIRED",
] as const satisfies readonly ApplicationStatus[];

export function isCustomerEditable(status: ApplicationStatus): boolean {
  return (CUSTOMER_EDITABLE_STATUSES as readonly ApplicationStatus[]).includes(status);
}

/** Aktif dosyası olan evrak statüleri (BR-111 yaklaşımı: düzeltme bekleyen sayılmaz). */
const UPLOADED_STATUSES = [
  "UPLOADED",
  "PENDING_REVIEW",
  "APPROVED",
] as const satisfies readonly DocumentStatus[];

export type DocumentCompletion = {
  readonly total: number;
  readonly requiredTotal: number;
  readonly requiredUploaded: number;
  readonly requiredApproved: number;
  readonly requiredMissing: number;
  readonly revisionCount: number;
  /** BR-113: aşağı yuvarlanır; %100 yalnızca tam tamamlanmada; zorunlu evrak yoksa null (BR-114). */
  readonly percent: number | null;
};

export function documentCompletion(
  documents: readonly { readonly isRequired: boolean; readonly status: DocumentStatus }[],
): DocumentCompletion {
  const required = documents.filter((item) => item.isRequired);
  const requiredUploaded = required.filter((item) =>
    (UPLOADED_STATUSES as readonly DocumentStatus[]).includes(item.status),
  ).length;
  return {
    total: documents.length,
    requiredTotal: required.length,
    requiredUploaded,
    requiredApproved: required.filter((item) => item.status === "APPROVED").length,
    requiredMissing: required.length - requiredUploaded,
    revisionCount: documents.filter((item) => item.status === "REVISION_REQUIRED").length,
    percent: required.length === 0 ? null : Math.floor((requiredUploaded * 100) / required.length),
  };
}

/**
 * Zorunlu evrak dökümü (PHASE 13.2 görsel gösterge; BR-110…BR-112 ile tutarlı). Dört grup ayrıktır ve
 * toplamı `requiredTotal`'dır: onaylanan (`APPROVED`) + incelemede/yüklendi (`UPLOADED`/`PENDING_REVIEW`)
 * = BR-111 payı; düzeltme bekleyen zorunlu evrak payda dışı değil ama "yüklendi" sayılmaz; eksik
 * (`NOT_UPLOADED`). İsteğe bağlı evraklar ayrı sayılır, zorunlu göstergelere girmez. Yalnızca evrak
 * statüsünden — eski dosya versiyonları ve dosya kayıtları sayıma girmez.
 */
export type DocumentBreakdown = {
  readonly approved: number;
  readonly inReview: number;
  readonly revision: number;
  readonly missing: number;
  readonly optionalTotal: number;
  readonly optionalUploaded: number;
};

export function documentBreakdown(
  documents: readonly { readonly isRequired: boolean; readonly status: DocumentStatus }[],
): DocumentBreakdown {
  const required = documents.filter((item) => item.isRequired);
  const optional = documents.filter((item) => !item.isRequired);
  const count = (statuses: readonly DocumentStatus[]) =>
    required.filter((item) => statuses.includes(item.status)).length;
  return {
    approved: count(["APPROVED"]),
    inReview: count(["UPLOADED", "PENDING_REVIEW"]),
    revision: count(["REVISION_REQUIRED"]),
    missing: count(["NOT_UPLOADED"]),
    optionalTotal: optional.length,
    optionalUploaded: optional.filter((item) =>
      (UPLOADED_STATUSES as readonly DocumentStatus[]).includes(item.status),
    ).length,
  };
}
