/**
 * Statü ve kod değerleri — tek kaynak (STATE_TRANSITIONS.md, DATABASE_SCHEMA.md).
 * Veritabanı CHECK kısıtları bu listelerden üretilir; geçiş kuralları domain
 * katmanındadır (PHASE 09). Değer eklemek/çıkarmak yeni migration gerektirir.
 */

/** Başvuru statüleri (STATE_TRANSITIONS §1). Arşiv statüsü yoktur (OD-23). */
export const APPLICATION_STATUSES = [
  "AWAITING_DOCUMENTS",
  "UNDER_REVIEW",
  "REVISION_REQUIRED",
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
  "CANCELLED",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/**
 * Vize Harcı alt statüsü (D-177) — yalnızca `VISA_FEE`'de personel işaretler; `PAYMENT_COMPLETED`
 * olmadan Randevu Tarihi'ne geçilemez. Ayrı statü değildir, başvuru satırında tutulur.
 */
export const VISA_FEE_STATUSES = [
  "CUSTOMER_UNREACHABLE",
  "PAYMENT_PENDING",
  "PAYMENT_COMPLETED",
] as const;
export type VisaFeeStatus = (typeof VISA_FEE_STATUSES)[number];

/** Evrak iş süreci statüleri (STATE_TRANSITIONS §2). */
export const DOCUMENT_STATUSES = [
  "NOT_UPLOADED",
  "UPLOADED",
  "PENDING_REVIEW",
  "APPROVED",
  "REVISION_REQUIRED",
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/**
 * Evrakı kim sağlar (D-168): `CUSTOMER` — müşterinin yükleyip personelin incelediği evrak; `STAFF` —
 * personelin yüklediği, müşterinin yalnızca indirebildiği belge (ör. DS-160 onay belgesi). Personel
 * belgeleri inceleme/gönderim kurallarına ve ilerleme göstergelerine girmez.
 */
export const DOCUMENT_PROVIDERS = ["CUSTOMER", "STAFF"] as const;
export type DocumentProvider = (typeof DOCUMENT_PROVIDERS)[number];

/**
 * Personel belgesi türü (D-185) — her tür yalnızca kendi aşamasında yüklenir/değiştirilir/kaldırılır:
 * `DS160_CONFIRMATION` → `DS160`, `APPOINTMENT_CONFIRMATION` → `APPOINTMENT_BOOKING`.
 */
export const STAFF_DOCUMENT_KINDS = [
  "DS160_CONFIRMATION",
  "APPOINTMENT_CONFIRMATION",
  // D-195: Rezervasyonlar aşamasının belgeleri (sırasıyla adım 1–4).
  "HOTEL_RESERVATION",
  "FLIGHT_RESERVATION",
  "TRAVEL_INSURANCE",
  "PETITION",
] as const;
export type StaffDocumentKind = (typeof STAFF_DOCUMENT_KINDS)[number];

/** Yükleme/kaldırma kurallarının evrak girdisi: müşteri evrakı ya da personel belgesinin türü. */
export type DocumentSource = "CUSTOMER" | StaffDocumentKind;

/** Dosyanın teknik yaşam döngüsü (STATE_TRANSITIONS §3) — evrak statüsünden ayrı eksendir. */
export const FILE_STATUSES = [
  "UPLOAD_PENDING",
  "VALIDATING",
  "ACTIVE",
  "SUPERSEDED",
  "REMOVED",
  "REJECTED",
  "EXPIRED",
] as const;
export type FileStatus = (typeof FILE_STATUSES)[number];

/** Versiyon numarası almış (doğrulanmış) dosya statüleri. */
export const VERSIONED_FILE_STATUSES = ["ACTIVE", "SUPERSEDED", "REMOVED"] as const;

/** Devam eden yükleme statüleri — evrak başına en fazla bir tane (BR-43). */
export const IN_PROGRESS_FILE_STATUSES = ["UPLOAD_PENDING", "VALIDATING"] as const;

/** Dosya reddi gerekçe kodları (personel içi). */
export const FILE_REJECTION_REASONS = [
  "NOT_PDF",
  "ACTIVE_CONTENT",
  "EMBEDDED_FILE",
  "ENCRYPTED",
  "MALFORMED",
  "TOO_LARGE",
  "RESOURCE_LIMIT",
  "STATE_CHANGED",
  "VALIDATION_ERROR",
] as const;

/** Statü geçmişi kodları: oluşturma + T1–T32 (STATE_TRANSITIONS §1.2). */
export const TRANSITION_CODES = [
  "CREATE",
  "SUBMIT",
  "REQUEST_REVISION",
  "APPROVE_DOCUMENTS",
  "RESUBMIT",
  "CANCEL",
  "REOPEN_CANCELLED",
  "REVERT_TO_REVIEW",
  "REVERT_FOR_REVISION",
  "COMPLETE_DS160",
  "COMPLETE_APPOINTMENT_ACCOUNT",
  "REVERT_TO_DS160",
  "COMPLETE_VISA_FEE",
  "REVERT_TO_APPOINTMENT_ACCOUNT",
  "COMPLETE_APPOINTMENT_DATE",
  "REVERT_TO_VISA_FEE",
  "REVERT_TO_APPOINTMENT_DATE",
  "COMPLETE_APPOINTMENT_BOOKING",
  "REVERT_TO_APPOINTMENT_BOOKING",
  "COMPLETE_PREPARATION_PLANNING",
  "REVERT_TO_PREPARATION_PLANNING",
  "COMPLETE_MOCK_INTERVIEW",
  "REVERT_TO_MOCK_INTERVIEW",
  "COMPLETE_RESERVATIONS",
  "REVERT_TO_RESERVATIONS",
  "COMPLETE_APPOINTMENT_DAY",
  "REVERT_TO_APPOINTMENT_DAY",
  "COMPLETE_FOLLOW_UP",
  "REOPEN_COMPLETED",
] as const;
export type TransitionCode = (typeof TRANSITION_CODES)[number];

/** T7 ile iptal edilebilen statüler (= T8'in olası hedefleri; `applications.cancelled_from_status`). */
export const CANCELLABLE_STATUSES = [
  "AWAITING_DOCUMENTS",
  "UNDER_REVIEW",
  "REVISION_REQUIRED",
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
] as const;

export const REVIEW_DECISIONS = ["APPROVED", "REVISION_REQUIRED"] as const;

/** İşlemi yapan taraf (iş kayıtları). */
export const ACTOR_TYPES = ["USER", "CUSTOMER"] as const;

/**
 * Kalıcı başvuru silme (PHASE 10, D-116): sağlayıcıdaki her fiziksel versiyonun durumu. `DELETED` yalnızca
 * versiyona özgü listeleme ile YOKLUĞU doğrulanınca yazılır (silme yanıtı tek başına kanıt değildir).
 */
export const DELETION_OBJECT_STATES = ["PENDING", "DELETED"] as const;
export type DeletionObjectState = (typeof DELETION_OBJECT_STATES)[number];

/**
 * Silme adımının son hata kategorisi (personel içi, güvenli kod; sağlayıcı mesajı/anahtar içermez).
 * `MANUAL_DELETION_ERRORS` personel yeniden denemesiyle çözülmez: yapılandırma/yetki/sahiplik incelemesi gerekir.
 */
export const DELETION_ERROR_CODES = [
  "STORAGE_UNAVAILABLE",
  "STORAGE_LIMIT",
  "STORAGE_FORBIDDEN",
  "STORAGE_NOT_CONFIGURED",
  "LISTING_INCOMPLETE",
  "UNKNOWN_OBJECT",
  "OWNERSHIP_CONFLICT",
  "VERIFICATION_PENDING",
  "FINALIZATION_FAILED",
  // PHASE 10.1 (D-124, D-126): talepten önce başlamış bir storage yazımının sonucu kanıtlanamadı /
  // yazım takibi olmayan eski (migration 0008 öncesi) dosya kaydı.
  "UPLOAD_OUTCOME_UNKNOWN",
  "LEGACY_UNVERIFIED",
] as const;
export type DeletionErrorCode = (typeof DELETION_ERROR_CODES)[number];
export const MANUAL_DELETION_ERRORS: readonly DeletionErrorCode[] = [
  "STORAGE_FORBIDDEN",
  "STORAGE_NOT_CONFIGURED",
  "UNKNOWN_OBJECT",
  "OWNERSHIP_CONFLICT",
  "LEGACY_UNVERIFIED",
];

/**
 * Fiziksel storage yazım girişimi (PHASE 10.1, D-121…D-123). Dosya yaşam döngüsünden (FILE_STATUSES)
 * ayrı eksendir: dosyanın EXPIRED/REJECTED olması yazımın bittiğini kanıtlamaz.
 * - ADMITTED: rezervasyonla kabul edildi, PUT henüz gönderilmedi (silme talebiyle çitlenebilir).
 * - IN_PROGRESS: PUT gönderilmek üzere/gönderildi; sonuç henüz kaydedilmedi (süreç çökerse burada kalır).
 * - CONFIRMED: sağlayıcı versiyon kimliğiyle başarı döndürdü VEYA versiyon depoda gözlendi.
 * - FAILED: kesin başarısızlık — yalnızca istek hiç gönderilmediyse (bağlantı kurulamadı).
 * - FENCED: PUT başlamadan çitlendi (silme talebi / süresi dolmuş rezervasyon); hiç yazım olmaz.
 * - UNKNOWN: sonuç belirsiz (zaman aşımı, yanıt kaybı, sağlayıcı hatası, bütünlük uyuşmazlığı).
 * Çözülmüş (settled) = CONFIRMED | FAILED | FENCED. UNKNOWN yalnızca versiyon gözlemiyle CONFIRMED olur.
 */
export const WRITE_ATTEMPT_STATES = [
  "ADMITTED",
  "IN_PROGRESS",
  "CONFIRMED",
  "FAILED",
  "FENCED",
  "UNKNOWN",
] as const;
export type WriteAttemptState = (typeof WRITE_ATTEMPT_STATES)[number];
export const SETTLED_WRITE_ATTEMPT_STATES = ["CONFIRMED", "FAILED", "FENCED"] as const;
export const UNSETTLED_WRITE_ATTEMPT_STATES = ["ADMITTED", "IN_PROGRESS", "UNKNOWN"] as const;

export const WRITE_ATTEMPT_OUTCOMES = [
  "PROVIDER_CONFIRMED",
  "OBSERVED",
  "NOT_SENT",
  "FENCED_BY_DELETION",
  "RESERVATION_EXPIRED",
  "RESPONSE_LOST",
  "PROVIDER_ERROR",
  "NO_VERSION_ID",
  "INTEGRITY_MISMATCH",
] as const;
export type WriteAttemptOutcome = (typeof WRITE_ATTEMPT_OUTCOMES)[number];

/**
 * PHASE 12.2 (D-153): parçalı yükleme oturumu (geçici Neon staging; storage yazım kaydı DEĞİLDİR —
 * fiziksel yazım takibi `storage_write_attempts`'ta kalır). DB trigger'ı geçişleri kısıtlar:
 * OPEN → FINALIZING | FAILED | CANCELLED | EXPIRED; FINALIZING → COMPLETED | FAILED. Sonlanmış oturum değişmez.
 * - OPEN: parçalar kabul edilir (sabit 30 dk ömür).
 * - FINALIZING: tek tamamlama talebi alındı; parçalar okunup staging'den silindi; mevcut yükleme akışı
 *   (rezervasyon → yazım çiti → TEK PUT → aktivasyon) sürüyor. Süre dolması kanıt değildir.
 * - COMPLETED: dosya ACTIVE oldu (`file_id`).
 */
export const UPLOAD_SESSION_STATES = [
  "OPEN",
  "FINALIZING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
  "EXPIRED",
] as const;
export type UploadSessionState = (typeof UPLOAD_SESSION_STATES)[number];
export const ACTIVE_UPLOAD_SESSION_STATES = ["OPEN", "FINALIZING"] as const;

/** Sonlanmış (FAILED/CANCELLED/EXPIRED) oturumun nedeni; içerik/kişisel veri içermez. */
export const UPLOAD_SESSION_RESULT_CODES = [
  "NOT_FOUND",
  "NOT_ALLOWED",
  "CONFLICT",
  "UPLOAD_IN_PROGRESS",
  "QUOTA_EXCEEDED",
  "INVALID_PDF",
  "ACCESS_ENDED",
  "STATE_CHANGED",
  "STORAGE_LIMIT",
  "STORAGE_UNAVAILABLE",
  "INTERNAL",
  "TRANSFER_MISMATCH",
  "FINALIZE_ABANDONED",
  "USER_CANCELLED",
  "SUPERSEDED",
  "APPLICATION_DELETION",
  "ACCESS_REVOKED",
  "EXPIRED",
] as const;
export type UploadSessionResultCode = (typeof UPLOAD_SESSION_RESULT_CODES)[number];

export const ACCESS_TOKEN_REVOKE_REASONS = ["ROTATED", "REVOKED", "APPLICATION_DELETION"] as const;

/** Personel rolleri (Better Auth admin plugin `role` alanı). */
export const STAFF_ROLES = ["admin", "employee"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
