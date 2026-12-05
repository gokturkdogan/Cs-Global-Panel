import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { appointmentAccountSchema } from "@/features/appointment-account/schemas";
import {
  buildAppointmentMessage,
  buildReservationsMessage,
  buildWhatsAppUrl,
} from "@/features/applications/domain/whatsapp";
import {
  AppointmentAccountCryptoError,
  decryptAppointmentSecrets,
  encryptAppointmentSecrets,
} from "@/server/appointment-account/crypto";

const appId = "00000000-0000-4000-8000-000000000001";
const otherAppId = "00000000-0000-4000-8000-000000000002";
const keys = {
  encryptionKeys: new Map([
    ["k1", randomBytes(32)],
    ["k2", randomBytes(32)],
  ]),
  activeKeyId: "k1",
};
const secrets = { password: "Gizli Şifre 123!", answers: ["Ankara", "Mavi", "Karabaş"] } as const;

describe("randevu hesabı gizli alanları (D-178)", () => {
  it("şifreli metin düz değeri içermez; aynı başvuruda çözülür", () => {
    const value = encryptAppointmentSecrets(secrets, appId, keys);
    expect(value).toMatch(/^v1:k1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    expect(value).not.toContain("Ankara");
    expect(value).not.toContain("Gizli");
    expect(decryptAppointmentSecrets(value, appId, keys)).toEqual(secrets);
    // Her şifrelemede rastgele IV.
    expect(encryptAppointmentSecrets(secrets, appId, keys)).not.toBe(value);
  });

  it("başka başvuruya taşınan, değiştirilen veya anahtarı olmayan metin çözülmez", () => {
    const value = encryptAppointmentSecrets(secrets, appId, keys);
    expect(() => decryptAppointmentSecrets(value, otherAppId, keys)).toThrow(
      AppointmentAccountCryptoError,
    );
    const parts = value.split(":");
    parts[3] = Buffer.from("x".repeat(20)).toString("base64url");
    expect(() => decryptAppointmentSecrets(parts.join(":"), appId, keys)).toThrow(
      AppointmentAccountCryptoError,
    );
    expect(() =>
      decryptAppointmentSecrets(value, appId, { ...keys, encryptionKeys: new Map() }),
    ).toThrow(AppointmentAccountCryptoError);
  });

  it("anahtar rotasyonu: eski keyId ile yazılan metin, aktif anahtar değişince de çözülür", () => {
    const value = encryptAppointmentSecrets(secrets, appId, keys);
    expect(decryptAppointmentSecrets(value, appId, { ...keys, activeKeyId: "k2" })).toEqual(
      secrets,
    );
  });
});

describe("randevu hesabı formu şeması (D-178)", () => {
  const valid = {
    applicationId: appId,
    expectedVersion: 3,
    username: "ahmet.yilmaz",
    password: "Sifre123!",
    passwordConfirm: "Sifre123!",
    email: " Ahmet@Example.com ",
    givenName: "Ahmet",
    surname: "Yılmaz",
    securityQuestion1: "İlk evcil hayvanınızın adı?",
    securityAnswer1: "Karabaş",
    securityQuestion2: "Doğduğunuz şehir?",
    securityAnswer2: "Ankara",
    securityQuestion3: "En sevdiğiniz renk?",
    securityAnswer3: "Mavi",
  };

  it("geçerli girdi kabul edilir; e-posta normalize edilir", () => {
    const parsed = appointmentAccountSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.email).toBe("ahmet@example.com");
  });

  it("şifre tekrarı eşleşmeli; boş alan, geçersiz e-posta ve bilinmeyen alan reddedilir", () => {
    expect(appointmentAccountSchema.safeParse({ ...valid, passwordConfirm: "x" }).success).toBe(
      false,
    );
    expect(appointmentAccountSchema.safeParse({ ...valid, username: "  " }).success).toBe(false);
    // D-180: gizli alan boş gelebilir (güncellemede mevcut değer korunur; ilk kayıtta sunucu ister).
    expect(
      appointmentAccountSchema.safeParse({
        ...valid,
        password: "",
        passwordConfirm: "",
        securityAnswer2: "",
      }).success,
    ).toBe(true);
    expect(appointmentAccountSchema.safeParse({ ...valid, email: "gecersiz" }).success).toBe(false);
    expect(appointmentAccountSchema.safeParse({ ...valid, status: "VISA_FEE" }).success).toBe(
      false,
    );
  });
});

describe("randevu bilgilendirme mesajı (D-187)", () => {
  const base = {
    firstName: "Ahmet",
    lastName: "Yılmaz",
    appointmentLabel: "12 Ocak 2027 Salı 10:30",
    consulate: "ABD İstanbul Başkonsolosluğu",
  };

  it("ad, tarih/saat ve yer mesajda; onay belgesi satırı yalnızca belge varsa", () => {
    const withDoc = buildAppointmentMessage({ ...base, hasConfirmation: true });
    expect(withDoc).toContain("Sayın Ahmet Yılmaz,");
    expect(withDoc).toContain("Tarih ve saat: 12 Ocak 2027 Salı 10:30");
    expect(withDoc).toContain("Yer: ABD İstanbul Başkonsolosluğu");
    expect(withDoc).toContain("onay belgenizi");
    expect(buildAppointmentMessage({ ...base, hasConfirmation: false })).not.toContain(
      "onay belgenizi",
    );
  });

  it("WhatsApp bağlantısı müşterinin numarasına, kodlanmış mesajla", () => {
    const url = buildWhatsAppUrl("+905321234567", "Merhaba & hoş geldiniz");
    expect(url).toBe("https://wa.me/905321234567?text=Merhaba%20%26%20ho%C5%9F%20geldiniz");
  });
});

describe("rezervasyon bilgilendirme mesajı (D-195)", () => {
  it("ad soyad ve dört belge listelenir", () => {
    const message = buildReservationsMessage({ firstName: "Ahmet", lastName: "Yılmaz" });
    expect(message).toContain("Sayın Ahmet Yılmaz,");
    for (const item of ["Otel", "Uçak bileti", "sağlık sigortası", "Dilekçe"]) {
      expect(message).toContain(item);
    }
  });
});
