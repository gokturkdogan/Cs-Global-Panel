/**
 * Takvim yardımcıları (tarih seçici ve tarih aralığı seçici ortak). Değerler saat dilimsiz gün olarak
 * (`yyyy-mm-dd`) tutulur; hesap UTC milisaniyesiyle yapılır (yaz saati kayması yok). "Bugün" Europe/Istanbul.
 */

export type Ymd = { readonly y: number; readonly m: number; readonly d: number };

export const parseYmd = (value: string): Ymd | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? { y, m, d } : null;
};
const pad = (n: number) => String(n).padStart(2, "0");
export const formatYmd = ({ y, m, d }: Ymd) => `${y}-${pad(m)}-${pad(d)}`;
export const displayYmd = ({ y, m, d }: Ymd) => `${pad(d)}.${pad(m)}.${y}`;
export const toUtc = ({ y, m, d }: Ymd) => Date.UTC(y, m - 1, d);
const fromUtc = (ms: number): Ymd => {
  const date = new Date(ms);
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
};
export const addDays = (day: Ymd, n: number) => fromUtc(toUtc(day) + n * 86_400_000);
export const addMonths = (day: Ymd, n: number): Ymd => {
  const index = day.y * 12 + (day.m - 1) + n;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { y, m, d: Math.min(day.d, last) };
};
export const lastDayOfMonth = (day: Ymd): Ymd => ({
  y: day.y,
  m: day.m,
  d: new Date(Date.UTC(day.y, day.m, 0)).getUTCDate(),
});
/** Pazartesi = 0 … Pazar = 6. */
export const weekday = (day: Ymd) => (new Date(toUtc(day)).getUTCDay() + 6) % 7;
export const sameDay = (a: Ymd | null, b: Ymd | null) =>
  a !== null && b !== null && a.y === b.y && a.m === b.m && a.d === b.d;
export const compareDay = (a: Ymd, b: Ymd) => toUtc(a) - toUtc(b);

/** Ayın 6 haftalık gün ızgarası (Pazartesi başlangıçlı). */
export function monthWeeks(month: Ymd): Ymd[][] {
  const first: Ymd = { y: month.y, m: month.m, d: 1 };
  const start = addDays(first, -weekday(first));
  return Array.from({ length: 6 }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)),
  );
}

export const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat("tr-TR", { month: "long", timeZone: "UTC" }).format(Date.UTC(2024, i, 1)),
);
// 2024-01-01 Pazartesi.
export const WEEKDAYS = Array.from({ length: 7 }, (_, i) => ({
  short: new Intl.DateTimeFormat("tr-TR", { weekday: "short", timeZone: "UTC" }).format(
    Date.UTC(2024, 0, 1 + i),
  ),
  long: new Intl.DateTimeFormat("tr-TR", { weekday: "long", timeZone: "UTC" }).format(
    Date.UTC(2024, 0, 1 + i),
  ),
}));
export const longDayLabel = (day: Ymd) =>
  new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "long",
    timeZone: "UTC",
  }).format(toUtc(day));

export function istanbulToday(): Ymd {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return parseYmd(parts)!;
}
