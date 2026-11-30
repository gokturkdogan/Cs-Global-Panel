import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { applications } from "./applications";
import { users } from "./auth";
import { timestamptz } from "./helpers";
import { applicationDocumentRequirements } from "./documents";

/** Yalnızca personelin gördüğü iç notlar (BR-121). Müşteri yolu kodundan erişilmez. */
export const applicationInternalNotes = pgTable(
  "application_internal_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    requirementId: uuid("requirement_id"),
    body: text("body").notNull(),
    authorUserId: text("author_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    // PHASE 10 (D-115): D-113 ile aynı sözleşme — istemcinin mantıksal not işlemi anahtarı (UNIQUE) ve
    // SHA-256 (başvuru, evrak, yazar, metin). Aynı anahtar + farklı içerik/kapsam → genel çakışma.
    idempotencyKey: uuid("idempotency_key").unique("app_internal_notes_idempotency_key_unique"),
    payloadHash: text("payload_hash"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "app_internal_notes_idempotency_check",
      sql`(${t.idempotencyKey} IS NULL) = (${t.payloadHash} IS NULL) AND (${t.payloadHash} IS NULL OR ${t.payloadHash} ~ '^[0-9a-f]{64}$')`,
    ),
    foreignKey({
      name: "app_internal_notes_requirement_fk",
      columns: [t.requirementId, t.applicationId],
      foreignColumns: [
        applicationDocumentRequirements.id,
        applicationDocumentRequirements.applicationId,
      ],
    }).onDelete("cascade"),
    index("app_internal_notes_application_created_idx").on(t.applicationId, t.createdAt),
    check("app_internal_notes_body_check", sql`char_length(${t.body}) BETWEEN 1 AND 5000`),
  ],
);
