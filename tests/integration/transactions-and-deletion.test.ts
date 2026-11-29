import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as schema from "@/server/db/schema";
import { applicationDocumentRequirements, applications } from "@/server/db/schema";

import {
  cleanup,
  connectOwner,
  connectRuntime,
  createApplication,
  createRequirement,
  createTestDatabase,
  createUser,
  expectPgError,
  insertFile,
  insertToken,
  newCreated,
  TEST_ID_PREFIX,
  TEST_SERVICE_KEY,
} from "./helpers";

const created = newCreated();
const database = createTestDatabase();
let runtime: pg.Client;
let owner: pg.Client;
let userId: string;

beforeAll(async () => {
  runtime = await connectRuntime();
  owner = await connectOwner();
  userId = await createUser(runtime, created);
});
afterAll(async () => {
  await runtime.end();
  await owner.end();
  await database.pool.end();
  await cleanup(created);
});

describe("Drizzle transaction'ları (node-postgres + Neon pooler)", () => {
  const applicationValues = () => ({
    applicationNumber: `CS-2095-${String(Number.parseInt(randomUUID().slice(0, 5), 16) % 1_000_000).padStart(6, "0")}`,
    customerFirstName: "Test",
    customerLastName: "İşlem",
    customerPhoneE164: "+905550000003",
    customerEmail: "tx@example.invalid",
    searchText: "test islem",
    serviceKey: TEST_SERVICE_KEY,
    serviceNameSnapshot: "Test Hizmeti",
    createdByUserId: userId,
  });
  const countByNumber = async (applicationNumber: string) =>
    (
      await database.db
        .select({ id: applications.id })
        .from(applications)
        .where(eq(applications.applicationNumber, applicationNumber))
    ).length;

  it("hata fırlatılırsa transaction'daki tüm yazmalar geri alınır", async () => {
    const values = applicationValues();
    await expect(
      database.db.transaction(async (tx) => {
        const [application] = await tx.insert(applications).values(values).returning();
        await tx.insert(applicationDocumentRequirements).values({
          applicationId: application!.id,
          title: "Pasaport",
          isRequired: true,
          sortOrder: 0,
        });
        throw new Error("bilinçli hata");
      }),
    ).rejects.toThrow("bilinçli hata");
    expect(await countByNumber(values.applicationNumber)).toBe(0);
  });

  it("veritabanı hatası (CHECK) önceki yazmaları da geri alır", async () => {
    const values = applicationValues();
    await expect(
      database.db.transaction(async (tx) => {
        const [application] = await tx.insert(applications).values(values).returning();
        await tx
          .insert(applicationDocumentRequirements)
          .values({ applicationId: application!.id, title: "x", isRequired: true, sortOrder: 0 });
      }),
    ).rejects.toMatchObject({ cause: { code: "23514" } });
    expect(await countByNumber(values.applicationNumber)).toBe(0);
  });

  it("başarılı transaction commit edilir ve tipli okunur", async () => {
    const values = applicationValues();
    const applicationId = await database.db.transaction(async (tx) => {
      const [application] = await tx.insert(applications).values(values).returning();
      await tx.insert(applicationDocumentRequirements).values({
        applicationId: application!.id,
        title: "Pasaport",
        isRequired: true,
        sortOrder: 0,
      });
      return application!.id;
    });
    created.applications.push(applicationId);
    const [row] = await database.db
      .select()
      .from(applications)
      .where(eq(applications.id, applicationId));
    expect(row).toMatchObject({
      applicationNumber: values.applicationNumber,
      status: "AWAITING_DOCUMENTS",
      serviceKey: TEST_SERVICE_KEY,
      createdByUserId: userId,
    });
    expect(row!.createdAt).toBeInstanceOf(Date);
  });
});

describe("silme davranışı (INV-15, BR-150…BR-155)", () => {
  it("başvuru silinince tüm alt kayıtlar silinir; audit kayıtları kalır", async () => {
    const applicationId = await createApplication(runtime, created, { userId });
    const requirementId = await createRequirement(runtime, applicationId);
    const file = await insertFile(runtime, {
      applicationId,
      requirementId,
      userId,
      status: "ACTIVE",
    });
    await runtime.query(
      `INSERT INTO document_reviews (application_id, requirement_id, file_id, decision, reviewed_by_user_id)
       VALUES ($1, $2, $3, 'APPROVED', $4)`,
      [applicationId, requirementId, file.rows[0]!.id, userId],
    );
    await insertToken(runtime, { applicationId, userId });
    await runtime.query(
      "INSERT INTO document_comments (application_id, body, author_user_id) VALUES ($1, 'Yorum', $2)",
      [applicationId, userId],
    );
    await runtime.query(
      "INSERT INTO application_internal_notes (application_id, body, author_user_id) VALUES ($1, 'Not', $2)",
      [applicationId, userId],
    );
    await runtime.query(
      `INSERT INTO application_status_history (application_id, to_status, transition_code, actor_type, actor_user_id)
       VALUES ($1, 'AWAITING_DOCUMENTS', 'CREATE', 'USER', $2)`,
      [applicationId, userId],
    );
    await runtime.query(
      `INSERT INTO audit_logs (action, actor_type, actor_user_id, resource_type, resource_id, application_id, metadata)
       VALUES ('APPLICATION_DELETED', 'SYSTEM', NULL, 'application', $1::text, $1::uuid, '{"fileCount": 1}')`,
      [applicationId],
    );

    // PHASE 10 (D-117): storage doğrulanmadan runtime rolü başvuru satırını silemez (D-102 koşulu).
    await expectPgError(
      runtime.query("DELETE FROM applications WHERE id = $1", [applicationId]),
      "55000",
    );
    // Silme iş akışının sonlandırma koşulları (talep + doğrulanmış storage + blob'ları silinmiş dosyalar).
    await runtime.query(
      "UPDATE applications SET deletion_requested_at = now(), deletion_requested_by_user_id = $2 WHERE id = $1",
      [applicationId, userId],
    );
    // PHASE 10.1 (D-124/D-125): dosyanın yazım girişimi çözülmüş + sonlandırma listelemesi kanıtı.
    await runtime.query(
      `INSERT INTO storage_write_attempts (application_id, file_id, object_key, state, outcome, version_id, started_at, settled_at)
       SELECT application_id, id, blob_pathname, 'CONFIRMED', 'PROVIDER_CONFIRMED', storage_version_id, now(), now() - interval '1 minute'
         FROM application_document_files WHERE application_id = $1`,
      [applicationId],
    );
    await runtime.query(
      `INSERT INTO application_deletions (application_id, reason, requested_by_user_id, settle_after, storage_verified_at, final_listing_started_at)
       VALUES ($1, 'test', $2, now(), now(), now())`,
      [applicationId, userId],
    );
    await runtime.query(
      "UPDATE application_document_files SET blob_deleted_at = now() WHERE application_id = $1",
      [applicationId],
    );
    // Runtime rolü yalnızca applications üzerinde DELETE yetkisine sahiptir; alt kayıtlar CASCADE ile gider.
    await runtime.query("DELETE FROM applications WHERE id = $1", [applicationId]);

    const tables = [
      "application_document_requirements",
      "application_document_files",
      "document_reviews",
      "application_access_tokens",
      "document_comments",
      "application_internal_notes",
      "application_status_history",
      "application_deletions",
      "storage_write_attempts",
    ];
    for (const table of tables) {
      const rows = await owner.query(`SELECT 1 FROM ${table} WHERE application_id = $1`, [
        applicationId,
      ]);
      expect(rows.rowCount, table).toBe(0);
    }
    const audit = await owner.query("SELECT 1 FROM audit_logs WHERE application_id = $1", [
      applicationId,
    ]);
    expect(audit.rowCount).toBe(1);
  });

  it("işlem yapmış kullanıcı silinemez (RESTRICT)", async () => {
    await createApplication(runtime, created, { userId });
    // ON DELETE RESTRICT → 23001 (restrict_violation)
    // Gerçek bir hesabı silmeyi denemeyiz; yalnızca geçici test hesabıyla doğrulanır.
    if (userId.startsWith(TEST_ID_PREFIX)) {
      await expectPgError(owner.query("DELETE FROM users WHERE id = $1", [userId]), "23001");
    }
  });
});

describe("Drizzle şeması ↔ veritabanı (drift)", () => {
  it("her tablonun kolonları migration sonrası veritabanıyla birebir aynıdır", async () => {
    const tables = (Object.values(schema) as unknown[]).filter(
      (value): value is PgTable =>
        typeof value === "object" &&
        value !== null &&
        Symbol.for("drizzle:IsDrizzleTable") in value,
    );
    for (const table of tables) {
      const config = getTableConfig(table);
      const result = await owner.query<{ name: string; nullable: string }>(
        "SELECT column_name AS name, is_nullable AS nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1",
        [config.name],
      );
      const dbColumns = Object.fromEntries(
        result.rows.map((row) => [row.name, row.nullable === "NO"]),
      );
      const tsColumns = Object.fromEntries(
        config.columns.map((column) => [column.name, column.notNull]),
      );
      expect(dbColumns, config.name).toEqual(tsColumns);
    }
  });
});
