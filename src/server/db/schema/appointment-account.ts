import { sql } from "drizzle-orm";
import { check, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { applications } from "./applications";
import { users } from "./auth";
import { timestamptz } from "./helpers";

/**
 * D-178: personelin müşteri adına ABD vize randevu sisteminde (usvisascheduling.com) oluşturduğu hesabın
 * bilgileri — başvuru başına tek satır. Şifre ve güvenlik sorusu cevapları düz metin tutulmaz:
 * `secrets_ciphertext` AES-256-GCM (`src/server/appointment-account/crypto.ts`). Yalnızca personel yolu
 * okur/yazar; müşteri yolunda içe aktarılamaz (ESLint). Başvuru silinince CASCADE.
 */
export const applicationAppointmentAccounts = pgTable(
  "application_appointment_accounts",
  {
    applicationId: uuid("application_id")
      .primaryKey()
      .references(() => applications.id, { onDelete: "cascade" }),
    username: text("username").notNull(),
    email: text("email").notNull(),
    givenName: text("given_name").notNull(),
    surname: text("surname").notNull(),
    securityQuestion1: text("security_question_1").notNull(),
    securityQuestion2: text("security_question_2").notNull(),
    securityQuestion3: text("security_question_3").notNull(),
    /** `v1:<keyId>:<iv>:<ciphertext>:<tag>` — JSON { password, answers[3] }. */
    secretsCiphertext: text("secrets_ciphertext").notNull(),
    updatedByUserId: text("updated_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "app_appointment_accounts_text_check",
      sql`char_length(${t.username}) BETWEEN 1 AND 100 AND char_length(${t.email}) BETWEEN 3 AND 254 AND char_length(${t.givenName}) BETWEEN 1 AND 100 AND char_length(${t.surname}) BETWEEN 1 AND 100 AND char_length(${t.securityQuestion1}) BETWEEN 1 AND 200 AND char_length(${t.securityQuestion2}) BETWEEN 1 AND 200 AND char_length(${t.securityQuestion3}) BETWEEN 1 AND 200`,
    ),
    check(
      "app_appointment_accounts_secrets_check",
      sql`${t.secretsCiphertext} ~ '^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$'`,
    ),
  ],
);
