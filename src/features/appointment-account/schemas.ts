import { z } from "zod";

import { messages } from "@/lib/messages";

const CONTROL = /[\u0000-\u001f\u007f‪-‮⁦-⁩]/;
const m = messages.appointmentAccount;

function line(max: number) {
  return z
    .string()
    .trim()
    .min(1, m.required)
    .max(max, m.tooLong)
    .refine((value) => !CONTROL.test(value), m.invalidCharacters);
}

/**
 * Gizli alanlar (şifre, güvenlik cevapları) boş gelebilir: güncellemede boş = mevcut şifreli değer korunur
 * (düz değer istemciye hiç gönderilmediği için form bunları önceden dolduramaz). İlk kayıtta zorunluluk
 * sunucuda denetlenir. Şifre kırpılmaz (boşluk anlamlı olabilir).
 */
function secret(max: number, trim: boolean) {
  const base = trim ? z.string().trim() : z.string();
  return base.max(max, m.tooLong).refine((value) => !CONTROL.test(value), m.invalidCharacters);
}

export const APPOINTMENT_ACCOUNT_FIELDS = {
  username: 100,
  givenName: 100,
  surname: 100,
  question: 200,
  answer: 200,
} as const;

/** D-178: randevu hesabı formu. `.strict()` — başvuru dışında kimlik/statü alanı kabul edilmez. */
export const appointmentAccountSchema = z
  .object({
    applicationId: z.uuid(),
    expectedVersion: z.number().int().min(1).max(2_147_483_647),
    username: line(APPOINTMENT_ACCOUNT_FIELDS.username),
    password: secret(200, false),
    passwordConfirm: z.string(),
    email: z.string().trim().toLowerCase().max(254, m.tooLong).pipe(z.email(m.email)),
    givenName: line(APPOINTMENT_ACCOUNT_FIELDS.givenName),
    surname: line(APPOINTMENT_ACCOUNT_FIELDS.surname),
    securityQuestion1: line(APPOINTMENT_ACCOUNT_FIELDS.question),
    securityAnswer1: secret(APPOINTMENT_ACCOUNT_FIELDS.answer, true),
    securityQuestion2: line(APPOINTMENT_ACCOUNT_FIELDS.question),
    securityAnswer2: secret(APPOINTMENT_ACCOUNT_FIELDS.answer, true),
    securityQuestion3: line(APPOINTMENT_ACCOUNT_FIELDS.question),
    securityAnswer3: secret(APPOINTMENT_ACCOUNT_FIELDS.answer, true),
  })
  .strict()
  .refine((value) => value.password === value.passwordConfirm, {
    path: ["passwordConfirm"],
    message: m.passwordMismatch,
  });

export type AppointmentAccountInput = z.infer<typeof appointmentAccountSchema>;

/** Tek bir gizli alanı görüntüleme isteği (5 sn maske açma) — değer yalnızca bu yanıtla gelir. */
export const APPOINTMENT_SECRET_FIELDS = ["password", "answer1", "answer2", "answer3"] as const;
export type AppointmentSecretField = (typeof APPOINTMENT_SECRET_FIELDS)[number];

export const revealAppointmentSecretSchema = z
  .object({ applicationId: z.uuid(), field: z.enum(APPOINTMENT_SECRET_FIELDS) })
  .strict();
