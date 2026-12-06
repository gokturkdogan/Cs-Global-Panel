/** Gösterim biçimleri. Veritabanında tarih UTC'dir; gösterim Europe/Istanbul (CLAUDE.md). */
const DATE_TIME = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const DATE_ONLY = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const TIME_ONLY = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  hour: "2-digit",
  minute: "2-digit",
});

const NUMBER = new Intl.NumberFormat("tr-TR");

export function formatDateTime(iso: string): string {
  return DATE_TIME.format(new Date(iso));
}

/** Yalnızca tarih — saat yok; başvuru özeti gibi alanlarda kullanılır. */
export function formatDate(iso: string): string {
  return DATE_ONLY.format(new Date(iso));
}

/** Yalnızca saat (ss:dd). */
export function formatTime(iso: string): string {
  return TIME_ONLY.format(new Date(iso));
}

export function formatCount(value: number): string {
  return NUMBER.format(value);
}

/** Kullanıcı adının baş harfi (avatar). Türkçe büyük harf kuralı: "i" → "İ". */
export function initialOf(name: string): string {
  return name.trim().charAt(0).toLocaleUpperCase("tr-TR") || "?";
}

/** "AHMET yılmaz" → "Ahmet Yılmaz" (Türkçe büyük/küçük harf kurallarıyla; boşluk ve tire korunur). */
export function toTitleCaseTr(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(
      /(^|[\s-])(\p{L})/gu,
      (_, gap: string, letter: string) => gap + letter.toLocaleUpperCase("tr-TR"),
    );
}
