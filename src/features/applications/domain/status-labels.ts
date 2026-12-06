import type { Tone } from "@/components/ui/tone";
import type { ApplicationStatus, VisaFeeStatus } from "@/config/statuses";

/**
 * Başvuru statüsü → personel arayüzü etiketi ve görsel ton (STATE_TRANSITIONS §1, DESIGN_SYSTEM §1.2).
 * Tek kaynak: UI'da statü etiketi/rengi elle yazılmaz. `satisfies Record<…>` her statünün eşlendiğini
 * derleme zamanında zorunlu kılar (yeni statü eklenirse tip hatası verir).
 */
export type StatusTone = Tone;

export type StatusPresentation = { readonly label: string; readonly tone: StatusTone };

export const APPLICATION_STATUS_PRESENTATION = {
  AWAITING_DOCUMENTS: { label: "Evrak Bekleniyor", tone: "neutral" },
  UNDER_REVIEW: { label: "İncelemede", tone: "info" },
  REVISION_REQUIRED: { label: "Düzeltme Bekleniyor", tone: "warning" },
  DOCUMENTS_APPROVED: { label: "Evraklar Onaylandı", tone: "success" },
  DS160: { label: "DS-160", tone: "processing" },
  APPOINTMENT_ACCOUNT: { label: "Randevu Hesabı", tone: "info" },
  VISA_FEE: { label: "Vize Harcı", tone: "processing" },
  APPOINTMENT_DATE: { label: "Randevu Tarihi", tone: "info" },
  APPOINTMENT_BOOKING: { label: "Randevu Alma", tone: "processing" },
  PREPARATION_PLANNING: { label: "Hazırlık Planlaması", tone: "info" },
  MOCK_INTERVIEW: { label: "Prova", tone: "processing" },
  RESERVATIONS: { label: "Rezervasyonlar", tone: "info" },
  APPOINTMENT_DAY: { label: "Randevu Günü", tone: "processing" },
  FOLLOW_UP: { label: "Geri Bildirim", tone: "info" },
  COMPLETED: { label: "Tamamlandı", tone: "success" },
  CANCELLED: { label: "İptal Edildi", tone: "destructive" },
} as const satisfies Record<ApplicationStatus, StatusPresentation>;

export function presentApplicationStatus(status: ApplicationStatus): StatusPresentation {
  return APPLICATION_STATUS_PRESENTATION[status];
}

/**
 * Personel arayüzünde statünün kısa açıklaması (PHASE 13.2): "şimdi ne bekleniyor?" sorusuna yanıt.
 * Yalnızca STATE_TRANSITIONS §1.3 davranışlarını özetler; yeni kural içermez.
 */
export const APPLICATION_STATUS_STAFF_HINT = {
  AWAITING_DOCUMENTS: "Müşterinin evrakları yükleyip incelemeye göndermesi bekleniyor.",
  UNDER_REVIEW: "Evraklar incelemenizi bekliyor; her evrak için onay veya düzeltme kararı verin.",
  REVISION_REQUIRED: "Müşteriden düzeltilmiş evraklar bekleniyor.",
  DOCUMENTS_APPROVED: "Evraklar onaylandı; başvuru işleme alınmaya hazır.",
  DS160: "Evraklar onaylandı. DS-160 formunu CEAC üzerinden doldurun ve onay belgesini yükleyin.",
  APPOINTMENT_ACCOUNT:
    "DS-160 tamamlandı. Müşteri adına randevu sisteminde hesap oluşturun, ardından Vize Harcı aşamasına geçin.",
  VISA_FEE:
    "Danışanı arayıp vize harcı ücretini bildirin ve ödeme isteyin; ödeme tamamlanınca Randevu Tarihi aşamasına geçin.",
  APPOINTMENT_DATE:
    "Danışanı arayıp uygun olduğu en az 3 tarihi alın ve kaydedin; ardından Randevu Alma aşamasına geçin.",
  APPOINTMENT_BOOKING:
    "Danışanın tarihlerine uygun randevuyu usvisascheduling.com'dan alın; randevu bilgilerini ve onay belgesini kaydedin.",
  PREPARATION_PLANNING:
    "Randevuya 10 gün kala danışanı arayıp mülakat provası için tarih ve saat belirleyin ve kaydedin.",
  MOCK_INTERVIEW:
    'Prova günü danışanı arayıp mülakat provasını yapın; ardından "Prova yapıldı" olarak işaretleyin.',
  RESERVATIONS:
    "Otel, uçak bileti, seyahat sağlık sigortası ve dilekçeyi hazırlayıp PDF olarak ekleyin; ardından müşteriyi bilgilendirin.",
  APPOINTMENT_DAY: "Rezervasyonlar tamamlandı; başvuru randevu günü aşamasında.",
  FOLLOW_UP:
    'Randevu sonrası danışanı arayıp nasıl geçtiğini sorun; ardından "Görüşüldü" olarak işaretleyin.',
  COMPLETED: "Danışmanlık süreci tamamlandı; panel salt okunur.",
  CANCELLED: "Başvuru iptal edildi; panel salt okunur. Gerekirse gerekçeyle yeniden açılabilir.",
} as const satisfies Record<ApplicationStatus, string>;

/** D-177: Vize Harcı alt statüleri — personel arayüzü etiketi ve tonu. */
export const VISA_FEE_STATUS_PRESENTATION = {
  CUSTOMER_UNREACHABLE: { label: "Danışana ulaşılamadı", short: "Ulaşılamadı", tone: "warning" },
  PAYMENT_PENDING: { label: "Ödeme bekleniyor", short: "Bekleniyor", tone: "info" },
  PAYMENT_COMPLETED: { label: "Ödeme tamamlandı", short: "Ödendi", tone: "success" },
} as const satisfies Record<VisaFeeStatus, StatusPresentation & { readonly short: string }>;
