import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import { messages } from "@/lib/messages";
import {
  decryptAppointmentSecrets,
  encryptAppointmentSecrets,
  type AppointmentAccountSecrets,
  type EncryptionKeys,
} from "@/server/appointment-account/crypto";
import type { Database } from "@/server/db/client";
import { CONCURRENCY_ERROR_CODES, pgErrorCode } from "@/server/db/errors";
import { applicationAppointmentAccounts as accounts, applications } from "@/server/db/schema";

import type { AppointmentAccountInput, AppointmentSecretField } from "./schemas";

/**
 * D-178/D-180: müşteri adına oluşturulan randevu hesabının bilgileri. Yazım yalnızca personel ve yalnızca
 * `APPOINTMENT_ACCOUNT` aşamasında: başvuru `FOR UPDATE` → statü + `expectedVersion` → upsert → başvuru
 * sürümü +1 (tek transaction). Şifre ve güvenlik cevapları yalnızca şifreli yazılır ve sayfa okumalarında
 * hiç çözülmez; düz değer yalnızca tek alanlık açık görüntüleme isteğinde (`revealAppointmentSecret`)
 * sunucuda çözülür. Hiçbir değer log'a yazılmaz.
 */
const SECRET_FIELDS = ["securityAnswer1", "securityAnswer2", "securityAnswer3"] as const;

function validation(fieldErrors: Record<string, string>) {
  return fail({
    code: "VALIDATION",
    message: Object.values(fieldErrors)[0] ?? messages.common.validation,
    fieldErrors,
  });
}

export function saveAppointmentAccount(
  db: Database,
  staff: { readonly userId: string },
  keys: EncryptionKeys,
  input: AppointmentAccountInput,
): Promise<ActionResult<{ readonly version: number }>> {
  const run = () =>
    db.transaction(async (tx) => {
      const [app] = await tx
        .select({ status: applications.status, version: applications.version })
        .from(applications)
        .where(
          and(eq(applications.id, input.applicationId), isNull(applications.deletionRequestedAt)),
        )
        .for("update");
      if (app === undefined) return fail({ code: "NOT_FOUND", message: messages.common.notFound });
      if (app.status !== "APPOINTMENT_ACCOUNT")
        return fail({ code: "NOT_ALLOWED", message: messages.workflow.notAllowed });
      if (app.version !== input.expectedVersion)
        return fail({ code: "CONFLICT", message: messages.workflow.stateChanged });

      const [existing] = await tx
        .select({ secretsCiphertext: accounts.secretsCiphertext })
        .from(accounts)
        .where(eq(accounts.applicationId, input.applicationId))
        .for("update");
      // Boş gizli alan: ilk kayıtta zorunlu; güncellemede mevcut şifreli değer korunur.
      const blank = [
        ...(input.password === "" ? (["password"] as const) : []),
        ...SECRET_FIELDS.filter((name) => input[name] === ""),
      ];
      if (existing === undefined && blank.length > 0) {
        return validation(
          Object.fromEntries(blank.map((name) => [name, messages.appointmentAccount.required])),
        );
      }
      let previous: AppointmentAccountSecrets | null = null;
      if (existing !== undefined && blank.length > 0) {
        try {
          previous = decryptAppointmentSecrets(
            existing.secretsCiphertext,
            input.applicationId,
            keys,
          );
        } catch {
          return fail({ code: "INTERNAL", message: messages.appointmentAccount.unavailable });
        }
      }
      const pick = (value: string, fallback: string | undefined) =>
        value === "" ? (fallback ?? "") : value;

      const values = {
        username: input.username,
        email: input.email,
        givenName: input.givenName,
        surname: input.surname,
        securityQuestion1: input.securityQuestion1,
        securityQuestion2: input.securityQuestion2,
        securityQuestion3: input.securityQuestion3,
        secretsCiphertext: encryptAppointmentSecrets(
          {
            password: pick(input.password, previous?.password),
            answers: [
              pick(input.securityAnswer1, previous?.answers[0]),
              pick(input.securityAnswer2, previous?.answers[1]),
              pick(input.securityAnswer3, previous?.answers[2]),
            ],
          },
          input.applicationId,
          keys,
        ),
        updatedByUserId: staff.userId,
        updatedAt: sql`now()`,
      };
      await tx
        .insert(accounts)
        .values({ applicationId: input.applicationId, ...values })
        .onConflictDoUpdate({ target: accounts.applicationId, set: values });
      const [updated] = await tx
        .update(applications)
        .set({ version: sql`${applications.version} + 1`, updatedByUserId: staff.userId })
        .where(eq(applications.id, input.applicationId))
        .returning({ version: applications.version });
      return ok({ version: updated!.version });
    });
  return run().catch((error: unknown) => {
    const code = pgErrorCode(error);
    if (code !== undefined && CONCURRENCY_ERROR_CODES.has(code))
      return fail({ code: "CONFLICT", message: messages.workflow.stateChanged });
    console.error("[appointment-account] kayıt başarısız", { code: code ?? "unknown" });
    return fail({ code: "INTERNAL", message: messages.workflow.unavailable });
  });
}

/** Sayfaya giden görünüm — gizli alan YOK (yalnızca soru metinleri ve düz alanlar). */
export type AppointmentAccountView = {
  readonly username: string;
  readonly email: string;
  readonly givenName: string;
  readonly surname: string;
  readonly questions: readonly [string, string, string];
};

export async function readAppointmentAccount(
  db: Pick<Database, "select">,
  applicationId: string,
): Promise<AppointmentAccountView | null> {
  const [row] = await db
    .select({
      username: accounts.username,
      email: accounts.email,
      givenName: accounts.givenName,
      surname: accounts.surname,
      securityQuestion1: accounts.securityQuestion1,
      securityQuestion2: accounts.securityQuestion2,
      securityQuestion3: accounts.securityQuestion3,
    })
    .from(accounts)
    .where(eq(accounts.applicationId, applicationId))
    .limit(1);
  if (row === undefined) return null;
  return {
    username: row.username,
    email: row.email,
    givenName: row.givenName,
    surname: row.surname,
    questions: [row.securityQuestion1, row.securityQuestion2, row.securityQuestion3],
  };
}

/**
 * Tek gizli alanı sunucuda çözer (D-180 — "Göster", istemci 5 sn sonra yeniden maskeler). Silme sürecindeki
 * başvuru → NOT_FOUND. Yanıt yalnızca istenen alanı içerir.
 */
export async function revealAppointmentSecret(
  db: Pick<Database, "select">,
  keys: EncryptionKeys,
  input: { readonly applicationId: string; readonly field: AppointmentSecretField },
): Promise<ActionResult<{ readonly value: string }>> {
  const [row] = await db
    .select({ secretsCiphertext: accounts.secretsCiphertext })
    .from(accounts)
    .innerJoin(applications, eq(applications.id, accounts.applicationId))
    .where(
      and(
        eq(accounts.applicationId, input.applicationId),
        isNull(applications.deletionRequestedAt),
      ),
    )
    .limit(1);
  if (row === undefined) return fail({ code: "NOT_FOUND", message: messages.common.notFound });
  try {
    const secrets = decryptAppointmentSecrets(row.secretsCiphertext, input.applicationId, keys);
    const value =
      input.field === "password"
        ? secrets.password
        : secrets.answers[Number(input.field.slice(-1)) - 1]!;
    return ok({ value });
  } catch {
    console.error("[appointment-account] bilgi çözülemedi");
    return fail({ code: "INTERNAL", message: messages.appointmentAccount.unavailable });
  }
}
