import { describe, expect, it } from "vitest";

import { parseYmd } from "@/components/ui/calendar-utils";
import {
  isMockInterviewDayAllowed,
  istanbulDay,
  preparationWindow,
} from "@/features/applications/domain/preparation";

const day = (value: string) => parseYmd(value)!;

describe("Hazırlık Planlaması penceresi (D-189)", () => {
  it("randevuya 10 günden fazla varsa aktif değil; 10 gün ve altı aktif", () => {
    expect(preparationWindow(day("2027-01-20"), day("2027-01-09")).active).toBe(false);
    expect(preparationWindow(day("2027-01-20"), day("2027-01-09")).daysLeft).toBe(11);
    expect(preparationWindow(day("2027-01-20"), day("2027-01-10")).active).toBe(true);
    expect(preparationWindow(day("2027-01-20"), day("2027-01-19")).active).toBe(true);
  });

  it("mülakat provası: bugün veya sonrası (D-194) ve randevudan en az 5 gün önce", () => {
    const appointment = day("2027-01-20");
    const today = day("2027-01-12");
    const window = preparationWindow(appointment, today);
    expect([window.minDate, window.maxDate]).toEqual(["2027-01-12", "2027-01-15"]);
    expect(isMockInterviewDayAllowed(day("2027-01-11"), appointment, today)).toBe(false);
    expect(isMockInterviewDayAllowed(day("2027-01-12"), appointment, today)).toBe(true);
    expect(isMockInterviewDayAllowed(day("2027-01-13"), appointment, today)).toBe(true);
    expect(isMockInterviewDayAllowed(day("2027-01-15"), appointment, today)).toBe(true);
    expect(isMockInterviewDayAllowed(day("2027-01-16"), appointment, today)).toBe(false);
    // Aşama aktif değilken hiçbir gün kabul edilmez.
    expect(isMockInterviewDayAllowed(day("2027-01-13"), appointment, day("2027-01-05"))).toBe(
      false,
    );
  });

  it("randevu çok yakınsa seçilebilir gün kalmaz", () => {
    expect(preparationWindow(day("2027-01-20"), day("2027-01-16")).hasRange).toBe(false);
    expect(preparationWindow(day("2027-01-20"), day("2027-01-15")).hasRange).toBe(true);
  });

  it("gün Europe/Istanbul takvimine göre (UTC 21:30 → ertesi gün)", () => {
    expect(istanbulDay(new Date("2027-01-19T21:30:00Z"))).toEqual(day("2027-01-20"));
  });
});
