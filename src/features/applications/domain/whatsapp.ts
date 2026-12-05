/**
 * WhatsApp paylaşımı (OD-21, BR-160, BR-161). Sabit şablon; panelden düzenlenemez. Bağlantı resmî
 * "Tıkla ve sohbet et" biçimindedir: `https://wa.me/<uluslararası numara, + / sıfır / tire yok>?text=
 * <URL-encoded mesaj>` (faq.whatsapp.com — PHASE 06'da doğrulandı). Mesaj otomatik gönderilmez.
 */
export const WHATSAPP_BASE_URL = "https://wa.me/";

export type WhatsAppMessageInput = {
  readonly firstName: string;
  readonly lastName: string;
  /** Başvuru anındaki hizmet adı (`service_name_snapshot`). */
  readonly serviceName: string;
  readonly accessLink: string;
};

export function buildWhatsAppMessage(input: WhatsAppMessageInput): string {
  return [
    `Sayın ${input.firstName} ${input.lastName},`,
    "",
    "CS Global'i tercih ettiğiniz için teşekkür ederiz.",
    "",
    `${input.serviceName} danışmanlık süreciniz için size özel başvuru paneliniz oluşturulmuştur.`,
    "",
    "Aşağıdaki bağlantı üzerinden gerekli evraklarınızı yükleyebilir ve başvuru sürecinizi takip edebilirsiniz.",
    "",
    input.accessLink,
    "",
    "Güvenliğiniz için bu bağlantıyı başka kişilerle paylaşmayınız.",
    "",
    "Saygılarımızla,",
    "CS Global",
  ].join("\n");
}

/** D-187: alınan randevu bilgilendirmesi — öneri metin; personel modalda düzenleyebilir. */
export function buildAppointmentMessage(input: {
  readonly firstName: string;
  readonly lastName: string;
  /** Europe/Istanbul gösterimi (ör. "12 Ocak 2027 Salı 10:30"). */
  readonly appointmentLabel: string;
  readonly consulate: string;
  readonly hasConfirmation: boolean;
}): string {
  return [
    `Sayın ${input.firstName} ${input.lastName},`,
    "",
    "ABD vize başvurunuz için randevunuz alınmıştır.",
    "",
    `Tarih ve saat: ${input.appointmentLabel}`,
    `Yer: ${input.consulate}`,
    ...(input.hasConfirmation
      ? ["", "Randevu onay belgenizi başvuru panelinizden indirebilirsiniz."]
      : []),
    "",
    "Herhangi bir sorunuz olursa bize bu numaradan ulaşabilirsiniz.",
    "",
    "Saygılarımızla,",
    "CS Global",
  ].join("\n");
}

/** D-195: rezervasyon belgeleri hazır bilgilendirmesi — öneri metin; personel modalda düzenleyebilir. */
export function buildReservationsMessage(input: {
  readonly firstName: string;
  readonly lastName: string;
}): string {
  return [
    `Sayın ${input.firstName} ${input.lastName},`,
    "",
    "ABD vize başvurunuz için rezervasyon belgeleriniz hazırlanmıştır:",
    "- Otel rezervasyonu",
    "- Uçak bileti rezervasyonu (gidiş-dönüş)",
    "- Seyahat sağlık sigortası",
    "- Dilekçe",
    "",
    "Belgelerinizi başvuru panelinizden indirebilirsiniz. Randevu günü bu belgelerin çıktısını yanınızda bulundurmanızı rica ederiz.",
    "",
    "Herhangi bir sorunuz olursa bize bu numaradan ulaşabilirsiniz.",
    "",
    "Saygılarımızla,",
    "CS Global",
  ].join("\n");
}

/** D-199: randevu günü belge listesi bilgilendirmesi — öneri metin; personel modalda düzenleyebilir. */
export function buildAppointmentDayMessage(input: {
  readonly firstName: string;
  readonly lastName: string;
  /** Europe/Istanbul gösterimi; randevu kayıtlı değilse `null`. */
  readonly appointmentLabel: string | null;
  readonly consulate: string | null;
  /** Kontrol listesi maddeleri (`- Pasaport (aslı)` biçiminde). */
  readonly items: readonly string[];
}): string {
  return [
    `Sayın ${input.firstName} ${input.lastName},`,
    "",
    "ABD vize randevu gününüz yaklaşıyor.",
    ...(input.appointmentLabel && input.consulate
      ? ["", `Tarih ve saat: ${input.appointmentLabel}`, `Yer: ${input.consulate}`]
      : []),
    "",
    "Randevu günü yanınızda bulundurmanız gereken belgeler:",
    ...input.items.map((item) => `- ${item}`),
    "",
    "Rezervasyon belgelerinizi başvuru panelinizden indirebilirsiniz.",
    "",
    "Herhangi bir sorunuz olursa bize bu numaradan ulaşabilirsiniz.",
    "",
    "Saygılarımızla,",
    "CS Global",
  ].join("\n");
}

export function buildWhatsAppUrl(phoneE164: string, message: string): string {
  if (!/^\+[1-9][0-9]{7,14}$/.test(phoneE164)) throw new Error("Geçersiz telefon numarası");
  return `${WHATSAPP_BASE_URL}${phoneE164.slice(1)}?text=${encodeURIComponent(message)}`;
}
