import type { TransitionCode } from "@/config/statuses";

/** Personel aksiyon butonları (keyfî statü seçimi yok — yalnızca matristeki aksiyonlar). */
export const TRANSITION_ACTION_LABELS: Record<Exclude<TransitionCode, "CREATE">, string> = {
  SUBMIT: "İncelemeye Gönder (müşteri adına)",
  RESUBMIT: "Yeniden İncelemeye Gönder (müşteri adına)",
  REQUEST_REVISION: "Düzeltmeye Gönder",
  APPROVE_DOCUMENTS: "Evrakları Onayla",
  START_PROCESSING: "Başvuruyu İşleme Al",
  COMPLETE: "Başvuruyu Tamamla",
  CANCEL: "Başvuruyu İptal Et",
  REOPEN_CANCELLED: "Başvuruyu Yeniden Aç",
  REOPEN_COMPLETED: "Başvuruyu Yeniden Aç",
  REVERT_TO_DOCUMENTS_APPROVED: "Evraklar Onaylandı Aşamasına Geri Al",
  REVERT_TO_REVIEW: "Yeniden İncelemeye Al",
  REVERT_FOR_REVISION: "Evrak Düzeltmesi İste",
  COMPLETE_DS160: "Randevu Hesabı Aşamasına Geç",
  COMPLETE_APPOINTMENT_ACCOUNT: "Vize Harcı Aşamasına Geç",
};

/** Onay penceresi açıklamaları. */
export const TRANSITION_CONFIRM: Record<Exclude<TransitionCode, "CREATE">, string> = {
  SUBMIT:
    "Başvuru müşteri adına incelemeye gönderilir. Yüklenmiş evraklar inceleme bekler; müşteri inceleme süresince dosya değiştiremez.",
  RESUBMIT: "Düzeltilen evraklar müşteri adına yeniden incelemeye gönderilir.",
  REQUEST_REVISION:
    "Başvuru 'Düzeltme Bekleniyor' durumuna geçer; müşteri düzeltme istenen evrakları ve açıklamaları görür.",
  APPROVE_DOCUMENTS: "Tüm evraklar onaylı. Başvuru 'DS-160' aşamasına geçer; yükleme kapanır.",
  START_PROCESSING: "Başvuru 'Başvuru İşlemde' durumuna geçer.",
  COMPLETE: "Danışmanlık süreci tamamlandı olarak işaretlenir. Bu resmî vize sonucu değildir.",
  CANCEL:
    "Başvuru ve yüklenmiş evraklar silinmeyecektir. Müşteri bağlantısı açık kalır; panel salt okunur olur.",
  REOPEN_CANCELLED:
    "Başvuru iptal öncesindeki durumuna döner. Evraklar, versiyonlar ve kararlar korunur.",
  REOPEN_COMPLETED: "Başvuru 'Başvuru İşlemde' durumuna döner. Evraklar ve onaylar korunur.",
  REVERT_TO_DOCUMENTS_APPROVED: "Başvuru 'Evraklar Onaylandı' durumuna geri alınır.",
  REVERT_TO_REVIEW:
    "Başvuru 'İncelemede' durumuna döner; evrak kararları korunur ve değiştirilebilir.",
  REVERT_FOR_REVISION:
    "Seçilen onaylı evraklar için müşteriden düzeltme istenir; diğer onaylar korunur.",
  COMPLETE_DS160:
    "DS-160 tamamlandı olarak işaretlenir ve başvuru 'Randevu Hesabı' aşamasına geçer. Onay belgesi müşteri panelinde görünür.",
  COMPLETE_APPOINTMENT_ACCOUNT:
    "Müşteri adına randevu hesabının oluşturulduğunu onaylıyorsunuz. Başvuru 'Vize Harcı' aşamasına geçer.",
};
