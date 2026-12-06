import { z } from "zod";

import { WORKFLOW_TEXT_LIMITS } from "@/config/constants";
import { VISA_FEE_STATUSES } from "@/config/statuses";
import { compareDay, istanbulToday, parseYmd } from "@/components/ui/calendar-utils";
import { messages } from "@/lib/messages";

/**
 * İş akışı girdileri (PHASE 09). Hepsi `.strict()`: aktör, rol, statü, hedef statü, dosya yaşam döngüsü,
 * veya storage anahtarı istemciden alınmaz (mass assignment yok). Serbest metinler düz
 * metindir: satır sonları normalize edilir, kontrol karakterleri (satır sonu/sekme hariç) reddedilir;
 * HTML olarak hiçbir yerde render edilmez (React metni).
 */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]/;

export function plainText(min: number, max: number, lengthMessage: string) {
  return z
    .string()
    .transform((value) => value.replace(/\r\n?/g, "\n").trim())
    .refine((value) => !CONTROL.test(value), messages.workflow.controlCharacters)
    .refine((value) => value.length >= min && value.length <= max, lengthMessage);
}

const version = z.number().int().min(1).max(2_147_483_647);
const id = z.uuid();

export const revisionMessageSchema = plainText(
  WORKFLOW_TEXT_LIMITS.revisionMessageMin,
  WORKFLOW_TEXT_LIMITS.revisionMessageMax,
  messages.workflow.revisionMessageLength,
);

export const applicationVersionSchema = z
  .object({ applicationId: id, expectedVersion: version })
  .strict();

export const reviewSchema = z.discriminatedUnion("decision", [
  z
    .object({
      decision: z.literal("APPROVED"),
      requirementId: id,
      fileId: id,
      expectedVersion: version,
    })
    .strict(),
  z
    .object({
      decision: z.literal("REVISION_REQUIRED"),
      requirementId: id,
      fileId: id,
      expectedVersion: version,
      customerMessage: revisionMessageSchema,
    })
    .strict(),
]);

export const STAFF_TRANSITION_CODES = [
  "REQUEST_REVISION",
  "APPROVE_DOCUMENTS",
  "CANCEL",
  "REOPEN_CANCELLED",
  "REVERT_TO_REVIEW",
  "COMPLETE_DS160",
  "COMPLETE_APPOINTMENT_ACCOUNT",
  "REVERT_TO_DS160",
  "COMPLETE_VISA_FEE",
  "REVERT_TO_APPOINTMENT_ACCOUNT",
  "COMPLETE_APPOINTMENT_DATE",
  "REVERT_TO_VISA_FEE",
  "REVERT_TO_APPOINTMENT_DATE",
  "COMPLETE_APPOINTMENT_BOOKING",
  "REVERT_TO_APPOINTMENT_BOOKING",
  "COMPLETE_PREPARATION_PLANNING",
  "REVERT_TO_PREPARATION_PLANNING",
  "COMPLETE_MOCK_INTERVIEW",
  "REVERT_TO_MOCK_INTERVIEW",
  "COMPLETE_RESERVATIONS",
  "REVERT_TO_RESERVATIONS",
  "COMPLETE_APPOINTMENT_DAY",
  "REVERT_TO_APPOINTMENT_DAY",
  "COMPLETE_FOLLOW_UP",
  "REOPEN_COMPLETED",
] as const;

export const transitionSchema = z
  .object({
    applicationId: id,
    expectedVersion: version,
    code: z.enum(STAFF_TRANSITION_CODES),
  })
  .strict();

export const visaFeeStatusSchema = z
  .object({
    applicationId: id,
    expectedVersion: version,
    visaFeeStatus: z.enum(VISA_FEE_STATUSES),
  })
  .strict();

/** D-184: kanonik `yyyy-mm-dd`, takvimde var olan gün, bugünden (Europe/Istanbul) önce değil. */
const preferredDate = z
  .string()
  .refine((value) => parseYmd(value) !== null, messages.appointmentDates.invalid)
  .refine((value) => {
    const day = parseYmd(value);
    return day === null || compareDay(day, istanbulToday()) >= 0;
  }, messages.appointmentDates.past);

export const preferredDatesSchema = z
  .object({
    applicationId: id,
    expectedVersion: version,
    dates: z.tuple([preferredDate, preferredDate, preferredDate]),
  })
  .strict()
  .refine((value) => new Set(value.dates).size === 3, {
    path: ["dates"],
    message: messages.appointmentDates.distinct,
  });

/** D-185: alınan randevu — gün (bugün veya sonrası), saat `HH:mm` (Europe/Istanbul), konsolosluk. */
export const appointmentBookingSchema = z
  .object({
    applicationId: id,
    expectedVersion: version,
    date: preferredDate,
    time: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, messages.appointmentBooking.time),
    consulate: plainText(1, 200, messages.appointmentBooking.consulate),
  })
  .strict();

/** D-189: mülakat provası — gün aralığı sunucuda randevuya göre doğrulanır; burada biçim. */
export const mockInterviewSchema = z
  .object({
    applicationId: id,
    expectedVersion: version,
    date: z.string().refine((value) => parseYmd(value) !== null, messages.appointmentDates.invalid),
    time: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, messages.appointmentBooking.time),
  })
  .strict();

export const mockInterviewDoneSchema = z
  .object({ applicationId: id, expectedVersion: version, done: z.boolean() })
  .strict();

export const appointmentDayNotifiedSchema = z
  .object({ applicationId: id, expectedVersion: version, notified: z.boolean() })
  .strict();

export const followUpDoneSchema = z
  .object({ applicationId: id, expectedVersion: version, done: z.boolean() })
  .strict();

export const reservationsNotifiedSchema = z
  .object({ applicationId: id, expectedVersion: version, notified: z.boolean() })
  .strict();

export const appointmentNotifiedSchema = z
  .object({ applicationId: id, expectedVersion: version, notified: z.boolean() })
  .strict();

export const revertForRevisionSchema = z
  .object({
    applicationId: id,
    expectedVersion: version,
    documents: z
      .array(
        z
          .object({ requirementId: id, fileId: id, customerMessage: revisionMessageSchema })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

export const removeFileSchema = z.object({ fileId: id, expectedVersion: version }).strict();

export const commentSchema = z
  .object({
    applicationId: id,
    requirementId: id.nullable().default(null),
    body: plainText(1, WORKFLOW_TEXT_LIMITS.commentMax, messages.workflow.commentLength),
    /** Mantıksal işlem anahtarı (istemci üretir, tekrarlarda korur — D-113). */
    idempotencyKey: id,
  })
  .strict();

/** Müşteri girdileri: başvuru kimliği YOK — yalnızca URL bağlamı (D-095). */
export const customerSubmitSchema = z
  .object({ contextId: z.string().min(1).max(64), expectedVersion: version })
  .strict();

export const customerRemoveSchema = z
  .object({ contextId: z.string().min(1).max(64), fileId: id, expectedVersion: version })
  .strict();
