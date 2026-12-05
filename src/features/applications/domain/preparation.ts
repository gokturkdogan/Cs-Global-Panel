import {
  addDays,
  compareDay,
  formatYmd,
  parseYmd,
  toUtc,
  type Ymd,
} from "@/components/ui/calendar-utils";

/**
 * Hazırlık Planlaması kuralları (D-189). Saf fonksiyonlar; günler Europe/Istanbul takvimine göredir.
 * - Aşama, randevu gününe en fazla `PREPARATION_ACTIVE_DAYS` gün kala aktif olur.
 * - Mülakat provası: bugün veya sonrası (D-194: aynı gün seçilebilir) ve randevu gününden en az `MOCK_INTERVIEW_MIN_DAYS_BEFORE` gün önce.
 */
export const PREPARATION_ACTIVE_DAYS = 10;
export const MOCK_INTERVIEW_MIN_DAYS_BEFORE = 5;

const ISTANBUL_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Bir anın Europe/Istanbul takvim günü. */
export function istanbulDay(date: Date): Ymd {
  return parseYmd(ISTANBUL_DAY.format(date))!;
}

export function daysBetween(from: Ymd, to: Ymd): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

export type PreparationWindow = {
  /** Randevu gününe kalan gün (bugün = 0). */
  readonly daysLeft: number;
  readonly active: boolean;
  /** Mülakat provası için seçilebilecek ilk/son gün (`yyyy-mm-dd`). */
  readonly minDate: string;
  readonly maxDate: string;
  /** Seçilebilecek en az bir gün var mı (randevu çok yakınsa yoktur). */
  readonly hasRange: boolean;
};

export function preparationWindow(appointment: Ymd, today: Ymd): PreparationWindow {
  const daysLeft = daysBetween(today, appointment);
  const min = today;
  const max = addDays(appointment, -MOCK_INTERVIEW_MIN_DAYS_BEFORE);
  return {
    daysLeft,
    active: daysLeft <= PREPARATION_ACTIVE_DAYS,
    minDate: formatYmd(min),
    maxDate: formatYmd(max),
    hasRange: compareDay(min, max) <= 0,
  };
}

/** Sunucu ve arayüz aynı kuralı uygular: aşama aktif ve gün aralıkta. */
export function isMockInterviewDayAllowed(day: Ymd, appointment: Ymd, today: Ymd): boolean {
  const window = preparationWindow(appointment, today);
  return (
    window.active &&
    compareDay(day, parseYmd(window.minDate)!) >= 0 &&
    compareDay(day, parseYmd(window.maxDate)!) <= 0
  );
}
