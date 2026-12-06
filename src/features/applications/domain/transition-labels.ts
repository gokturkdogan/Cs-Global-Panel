import type { TransitionCode } from "@/config/statuses";

/** Personel aksiyon butonları (keyfî statü seçimi yok — yalnızca matristeki aksiyonlar). */
export const TRANSITION_ACTION_LABELS: Record<Exclude<TransitionCode, "CREATE">, string> = {
  SUBMIT: "İncelemeye Gönder (müşteri adına)",
  RESUBMIT: "Yeniden İncelemeye Gönder (müşteri adına)",
  REQUEST_REVISION: "Düzeltmeye Gönder",
  APPROVE_DOCUMENTS: "Evrakları Onayla",
  CANCEL: "Başvuruyu İptal Et",
  REOPEN_CANCELLED: "Başvuruyu Yeniden Aç",
  REVERT_TO_REVIEW: "Yeniden İncelemeye Al",
  REVERT_FOR_REVISION: "Evrak Düzeltmesi İste",
  COMPLETE_DS160: "Randevu Hesabı Aşamasına Geç",
  COMPLETE_APPOINTMENT_ACCOUNT: "Vize Harcı Aşamasına Geç",
  REVERT_TO_DS160: "DS-160 Aşamasına Geri Al",
  COMPLETE_VISA_FEE: "Randevu Tarihi Aşamasına Geç",
  REVERT_TO_APPOINTMENT_ACCOUNT: "Randevu Hesabı Aşamasına Geri Al",
  COMPLETE_APPOINTMENT_DATE: "Randevu Alma Aşamasına Geç",
  REVERT_TO_VISA_FEE: "Vize Harcı Aşamasına Geri Al",
  REVERT_TO_APPOINTMENT_DATE: "Randevu Tarihi Aşamasına Geri Al",
  COMPLETE_APPOINTMENT_BOOKING: "Hazırlık Planlaması Aşamasına Geç",
  REVERT_TO_APPOINTMENT_BOOKING: "Randevu Alma Aşamasına Geri Al",
  COMPLETE_PREPARATION_PLANNING: "Prova Aşamasına Geç",
  REVERT_TO_PREPARATION_PLANNING: "Hazırlık Planlaması Aşamasına Geri Al",
  COMPLETE_MOCK_INTERVIEW: "Rezervasyonlar Aşamasına Geç",
  REVERT_TO_MOCK_INTERVIEW: "Prova Aşamasına Geri Al",
  COMPLETE_RESERVATIONS: "Randevu Günü Aşamasına Geç",
  REVERT_TO_RESERVATIONS: "Rezervasyonlar Aşamasına Geri Al",
  COMPLETE_APPOINTMENT_DAY: "Geri Bildirim Aşamasına Geç",
  REVERT_TO_APPOINTMENT_DAY: "Randevu Günü Aşamasına Geri Al",
  COMPLETE_FOLLOW_UP: "Süreci Tamamla",
  REOPEN_COMPLETED: "Başvuruyu Yeniden Aç",
};

/** Onay penceresi açıklamaları. */
export const TRANSITION_CONFIRM: Record<Exclude<TransitionCode, "CREATE">, string> = {
  SUBMIT:
    "Başvuru müşteri adına incelemeye gönderilir. Yüklenmiş evraklar inceleme bekler; müşteri inceleme süresince dosya değiştiremez.",
  RESUBMIT: "Düzeltilen evraklar müşteri adına yeniden incelemeye gönderilir.",
  REQUEST_REVISION:
    "Başvuru 'Düzeltme Bekleniyor' durumuna geçer; müşteri düzeltme istenen evrakları ve açıklamaları görür.",
  APPROVE_DOCUMENTS: "Tüm evraklar onaylı. Başvuru 'DS-160' aşamasına geçer; yükleme kapanır.",
  CANCEL:
    "Başvuru ve yüklenmiş evraklar silinmeyecektir. Müşteri bağlantısı açık kalır; panel salt okunur olur.",
  REOPEN_CANCELLED:
    "Başvuru iptal öncesindeki durumuna döner. Evraklar, versiyonlar ve kararlar korunur.",
  REVERT_TO_REVIEW:
    "Başvuru 'İncelemede' durumuna döner; evrak kararları korunur ve değiştirilebilir.",
  REVERT_FOR_REVISION:
    "Seçilen onaylı evraklar için müşteriden düzeltme istenir; diğer onaylar korunur.",
  COMPLETE_DS160:
    "DS-160 tamamlandı olarak işaretlenir ve başvuru 'Randevu Hesabı' aşamasına geçer. Onay belgesi müşteri panelinde görünür.",
  COMPLETE_APPOINTMENT_ACCOUNT:
    "Müşteri adına randevu hesabının oluşturulduğunu onaylıyorsunuz. Başvuru 'Vize Harcı' aşamasına geçer.",
  REVERT_TO_DS160: "Başvuru 'DS-160' aşamasına geri alınır. Onay belgesi ve veriler korunur.",
  COMPLETE_VISA_FEE: "Vize harcı ödemesi tamamlandı. Başvuru 'Randevu Tarihi' aşamasına geçer.",
  REVERT_TO_APPOINTMENT_ACCOUNT:
    "Başvuru 'Randevu Hesabı' aşamasına geri alınır. Hesap bilgileri ve vize harcı durumu korunur.",
  COMPLETE_APPOINTMENT_DATE:
    "Danışanın uygun tarihleri alındı. Başvuru 'Randevu Alma' aşamasına geçer.",
  REVERT_TO_VISA_FEE: "Başvuru 'Vize Harcı' aşamasına geri alınır. Kayıtlı tarihler korunur.",
  REVERT_TO_APPOINTMENT_DATE:
    "Başvuru 'Randevu Tarihi' aşamasına geri alınır. Randevu bilgileri ve onay belgesi korunur.",
  COMPLETE_APPOINTMENT_BOOKING:
    "Randevu alındı ve müşteri bilgilendirildi. Başvuru 'Hazırlık Planlaması' aşamasına geçer.",
  REVERT_TO_APPOINTMENT_BOOKING:
    "Başvuru 'Randevu Alma' aşamasına geri alınır. Randevu ve mülakat provası bilgileri korunur.",
  COMPLETE_PREPARATION_PLANNING:
    "Mülakat provası tarihi belirlendi. Başvuru 'Prova' aşamasına geçer.",
  REVERT_TO_PREPARATION_PLANNING:
    "Başvuru 'Hazırlık Planlaması' aşamasına geri alınır. Mülakat provası bilgileri korunur.",
  COMPLETE_MOCK_INTERVIEW: "Prova yapıldı. Başvuru 'Rezervasyonlar' aşamasına geçer.",
  REVERT_TO_MOCK_INTERVIEW:
    "Başvuru 'Prova' aşamasına geri alınır. Prova bilgileri ve işareti korunur.",
  COMPLETE_RESERVATIONS:
    "Rezervasyon belgeleri eklendi ve müşteri bilgilendirildi. Başvuru 'Randevu Günü' aşamasına geçer.",
  REVERT_TO_RESERVATIONS:
    "Başvuru 'Rezervasyonlar' aşamasına geri alınır. Belgeler ve işaretler korunur.",
  COMPLETE_APPOINTMENT_DAY:
    "Müşteri randevu günü için bilgilendirildi. Başvuru 'Geri Bildirim' aşamasına geçer.",
  REVERT_TO_APPOINTMENT_DAY: "Başvuru 'Randevu Günü' aşamasına geri alınır. İşaretler korunur.",
  COMPLETE_FOLLOW_UP:
    "Danışanla randevu sonrası görüşüldü. Danışmanlık süreci tamamlandı olarak işaretlenir. Bu resmî vize sonucu değildir.",
  REOPEN_COMPLETED: "Başvuru 'Geri Bildirim' aşamasına döner. Veriler ve işaretler korunur.",
};
