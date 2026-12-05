"use server";

import { revalidatePath } from "next/cache";

import { fail } from "@/lib/action-result";
import { fieldErrorsOf } from "@/lib/field-errors";
import { messages } from "@/lib/messages";
import { requireStaff } from "@/server/auth/staff";
import { getDb } from "@/server/db/client";
import { getAccessTokenEnv } from "@/server/env";

import { appointmentAccountSchema, revealAppointmentSecretSchema } from "./schemas";
import { revealAppointmentSecret, saveAppointmentAccount } from "./service";

/** D-178: randevu hesabı bilgilerini kaydet. `requireStaff()` → Zod strict → servis (kilit altında). */
export async function saveAppointmentAccountAction(input: unknown) {
  const staff = await requireStaff();
  const parsed = appointmentAccountSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = fieldErrorsOf(parsed.error);
    return fail({
      code: "VALIDATION",
      message: Object.values(fieldErrors)[0] ?? messages.common.validation,
      fieldErrors,
    });
  }
  let keys;
  try {
    keys = getAccessTokenEnv();
  } catch {
    return fail({ code: "INTERNAL", message: messages.appointmentAccount.unavailable });
  }
  const result = await saveAppointmentAccount(getDb(), staff, keys, parsed.data);
  if (result.ok) revalidatePath(`/dashboard/applications/${parsed.data.applicationId}`);
  return result;
}

/** D-180: tek gizli alanı görüntüle (istemci 5 sn sonra yeniden maskeler). */
export async function revealAppointmentSecretAction(input: unknown) {
  await requireStaff();
  const parsed = revealAppointmentSecretSchema.safeParse(input);
  if (!parsed.success) return fail({ code: "VALIDATION", message: messages.common.validation });
  let keys;
  try {
    keys = getAccessTokenEnv();
  } catch {
    return fail({ code: "INTERNAL", message: messages.appointmentAccount.unavailable });
  }
  return revealAppointmentSecret(getDb(), keys, parsed.data);
}
