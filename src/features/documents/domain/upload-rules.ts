import type {
  ApplicationStatus,
  DocumentSource,
  DocumentStatus,
  StaffDocumentKind,
} from "@/config/statuses";

/**
 * Yükleme/değiştirme kuralları (BR-44, BR-45, BR-48; STATE_TRANSITIONS §2 D1, D7, D9). Saf fonksiyonlar:
 * UI butonları bu sonuca göre gösterilir; sunucu aynı fonksiyonu rezervasyon ve aktivasyon
 * transaction'larında kilit altında YENİDEN çağırır. İki personel hesabı eşittir (OD-24).
 * Kaldırma (BR-44 "kaldır", D2/D8) bu fazda uygulanmadı (D-103).
 */

export type UploadActor = "CUSTOMER" | "STAFF";

const CUSTOMER_UPLOADABLE: Partial<Record<ApplicationStatus, readonly DocumentStatus[]>> = {
  AWAITING_DOCUMENTS: ["NOT_UPLOADED", "UPLOADED"],
  REVISION_REQUIRED: ["NOT_UPLOADED", "UPLOADED", "REVISION_REQUIRED"],
};

/** Personel: müşteriyle aynı + `UNDER_REVIEW`'da tüm evrak statüleri (OD-17, D9). */
const STAFF_UPLOADABLE: Partial<Record<ApplicationStatus, readonly DocumentStatus[]>> = {
  ...CUSTOMER_UPLOADABLE,
  UNDER_REVIEW: ["NOT_UPLOADED", "UPLOADED", "PENDING_REVIEW", "APPROVED", "REVISION_REQUIRED"],
};

/** Evrak satırından kural girdisi; personel satırında tür zorunludur (DB CHECK) — yoksa fail-closed. */
export function documentSource(row: {
  readonly provider: "CUSTOMER" | "STAFF";
  readonly staffKind: StaffDocumentKind | null;
}): DocumentSource {
  if (row.provider === "CUSTOMER") return "CUSTOMER";
  if (row.staffKind === null) throw new Error("staff_kind eksik");
  return row.staffKind;
}

/** D-185: her personel belgesi türünün düzenlenebildiği tek aşama. */
export const STAFF_DOCUMENT_STAGE: Record<StaffDocumentKind, ApplicationStatus> = {
  DS160_CONFIRMATION: "DS160",
  APPOINTMENT_CONFIRMATION: "APPOINTMENT_BOOKING",
  HOTEL_RESERVATION: "RESERVATIONS",
  FLIGHT_RESERVATION: "RESERVATIONS",
  TRAVEL_INSURANCE: "RESERVATIONS",
  PETITION: "RESERVATIONS",
};

/**
 * D-168/D-185: personel belgesi yalnızca personel tarafından ve yalnızca türünün aşamasında yüklenir
 * veya değiştirilir; müşteri hiçbir zaman yükleyemez.
 */
function canUploadStaffDocument(
  actor: UploadActor,
  applicationStatus: ApplicationStatus,
  documentStatus: DocumentStatus,
  kind: StaffDocumentKind,
): boolean {
  return (
    actor === "STAFF" &&
    applicationStatus === STAFF_DOCUMENT_STAGE[kind] &&
    (documentStatus === "NOT_UPLOADED" || documentStatus === "UPLOADED")
  );
}

export function canUploadDocument(
  actor: UploadActor,
  applicationStatus: ApplicationStatus,
  documentStatus: DocumentStatus,
  source: DocumentSource,
): boolean {
  if (source !== "CUSTOMER") {
    return canUploadStaffDocument(actor, applicationStatus, documentStatus, source);
  }
  const table = actor === "CUSTOMER" ? CUSTOMER_UPLOADABLE : STAFF_UPLOADABLE;
  return table[applicationStatus]?.includes(documentStatus) ?? false;
}

/**
 * Yeni dosya aktif olduğunda evrak statüsü. `UNDER_REVIEW` → `PENDING_REVIEW` (D9; önceki onay yeni
 * dosyaya aktarılmaz — BR-48); diğer izinli durumlarda `UPLOADED` (D1, D7, değiştirmede aynı kalır).
 * İzin yoksa `null`.
 */
export function documentStatusAfterUpload(
  actor: UploadActor,
  applicationStatus: ApplicationStatus,
  documentStatus: DocumentStatus,
  source: DocumentSource,
): DocumentStatus | null {
  if (!canUploadDocument(actor, applicationStatus, documentStatus, source)) return null;
  if (source !== "CUSTOMER") return "UPLOADED";
  return applicationStatus === "UNDER_REVIEW" ? "PENDING_REVIEW" : "UPLOADED";
}
