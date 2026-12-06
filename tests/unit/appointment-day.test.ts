import { describe, expect, it } from "vitest";

import {
  APPOINTMENT_DAY_CHECKLIST,
  appointmentDayChecklistText,
  appointmentDayItemLabels,
  buildAppointmentDayChecklist,
} from "@/features/applications/domain/appointment-day";
import { buildAppointmentDayMessage } from "@/features/applications/domain/whatsapp";
import { toTitleCaseTr } from "@/lib/format";

describe("Randevu Günü kontrol listesi (D-198, D-199)", () => {
  const files = new Map([
    ["req-passport", { id: "f1", filename: "pasaport.pdf" }],
    ["req-residence", { id: "f2", filename: "yerlesim.pdf" }],
    ["staff-hotel", { id: "f3", filename: "otel.pdf" }],
  ]);
  const items = buildAppointmentDayChecklist({
    customerDocuments: [
      { id: "req-passport", title: "Pasaport fotoğrafı" },
      { id: "req-id", title: "Kimlik fotoğrafı" },
      { id: "req-residence", title: "E-devletten: Yerleşim yeri belgesi" },
    ],
    staffDocuments: [
      { id: "staff-hotel", kind: "HOTEL_RESERVATION" },
      { id: "staff-flight", kind: "FLIGHT_RESERVATION" },
    ],
    activeFiles: files,
  });
  const byKey = new Map(items.map((item) => [item.key, item]));

  it("on bir madde (pasaport ve kimlik ayrı), tanım sırasıyla", () => {
    expect(items.map((item) => item.key)).toEqual(
      APPOINTMENT_DAY_CHECKLIST.map((item) => item.key),
    );
    expect(items).toHaveLength(11);
  });

  it("yalnızca aktif dosyası olan karşılıklar indirilebilir; olmayan madde boş kalır", () => {
    expect(byKey.get("passport")!.files).toEqual([
      { id: "f1", filename: "pasaport.pdf", label: "Pasaport" },
    ]);
    expect(byKey.get("id-card")!.files).toEqual([]);
    expect(byKey.get("residence")!.files).toHaveLength(1);
    expect(byKey.get("hotel")!.files).toEqual([{ id: "f3", filename: "otel.pdf", label: "Otel" }]);
    expect(byKey.get("flight")!.files).toEqual([]);
    expect(byKey.get("biometric-photo")!.files).toEqual([]);
    expect(byKey.get("salary-bank")!.note).toBe("İmzalı");
  });

  it("kopyalanacak metin tüm maddeleri içerir", () => {
    const text = appointmentDayChecklistText();
    expect(text).toContain("- Pasaport (aslı)");
    expect(text).toContain("- Kimlik (aslı)");
    expect(text).toContain("- 2 adet biyometrik fotoğraf");
    expect(text).toContain("- Son 3 aylık kişisel banka hesap özeti (imzalı)");
  });

  it("WhatsApp mesajı: ad, randevu (varsa) ve tüm maddeler", () => {
    const message = buildAppointmentDayMessage({
      firstName: "Ahmet",
      lastName: "Yılmaz",
      appointmentLabel: "12 Ocak 2027 Salı 10:30",
      consulate: "ABD İstanbul Başkonsolosluğu",
      items: appointmentDayItemLabels(),
    });
    expect(message).toContain("Sayın Ahmet Yılmaz,");
    expect(message).toContain("Tarih ve saat: 12 Ocak 2027 Salı 10:30");
    expect(message).toContain("Yer: ABD İstanbul Başkonsolosluğu");
    expect(message).toContain("- Pasaport (aslı)");
    expect(message).toContain("- Seyahat sağlık sigortası");
    expect(
      buildAppointmentDayMessage({
        firstName: "A",
        lastName: "B",
        appointmentLabel: null,
        consulate: null,
        items: [],
      }),
    ).not.toContain("Tarih ve saat");
  });
});

describe("toTitleCaseTr (D-204)", () => {
  it("Türkçe harf kurallarıyla her kelimenin ilk harfi büyük", () => {
    expect(toTitleCaseTr("AHMET YILMAZ")).toBe("Ahmet Yılmaz");
    expect(toTitleCaseTr("ismail ışık")).toBe("İsmail Işık");
    expect(toTitleCaseTr("ayşe-nur çelik")).toBe("Ayşe-Nur Çelik");
  });
});
