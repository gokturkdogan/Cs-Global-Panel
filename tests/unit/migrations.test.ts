import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import * as schema from "@/server/db/schema";
import { EXPECTED_TABLES } from "../../scripts/db/expected-tables";

const MIGRATIONS_DIR = "src/server/db/migrations";
const sqlFiles = readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith(".sql"))
  .sort();
const allSql = sqlFiles.map((file) => readFileSync(join(MIGRATIONS_DIR, file), "utf8")).join("\n");
const journal = JSON.parse(readFileSync(join(MIGRATIONS_DIR, "meta/_journal.json"), "utf8")) as {
  entries: { tag: string }[];
};

describe("migration dosyaları", () => {
  it("journal ile SQL dosyaları birebir eşleşir", () => {
    expect(journal.entries.map((entry) => `${entry.tag}.sql`)).toEqual(sqlFiles);
  });

  it("pg_trgm, GIN index'inden önceki migration'da kurulur", () => {
    expect(sqlFiles[0]).toBe("0000_extensions.sql");
    expect(readFileSync(join(MIGRATIONS_DIR, sqlFiles[0] ?? ""), "utf8")).toContain(
      "CREATE EXTENSION IF NOT EXISTS pg_trgm",
    );
  });

  it("yıkıcı ifade içermez (yalnızca gerekçeli izin listesi hariç)", () => {
    // Bilinçli ve gerekçeli yıkıcı ifadeler (veri içermeyen kolon/kısıtlar — D-061).
    const ALLOWED_DESTRUCTIVE: Record<string, RegExp> = {
      "0003_fixed_two_account_model.sql":
        /ALTER TABLE "(users|sessions)" DROP (COLUMN|CONSTRAINT) "(impersonated_by|banned|ban_reason|ban_expires|sessions_no_impersonation_check|users_username_format_check)";/g,
      // PHASE 08: token FK'leri ON DELETE CASCADE ile yeniden tanımlanır (veri silinmez; aynı migration'da
      // eklenir) — başvuru silmede zincirleme silme NO ACTION'a takılmasın.
      "0005_storage_b2.sql":
        /ALTER TABLE "(application_document_files|application_status_history)" DROP CONSTRAINT "(app_doc_files_access_token_fk|app_status_history_access_token_fk)";/g,
      // PHASE 10.1: hata kodu listesi genişletildi — CHECK aynı migration'da yeniden eklenir (veri silinmez).
      "0008_upload_write_tracking.sql":
        /ALTER TABLE "(application_deletion_objects|application_deletions)" DROP CONSTRAINT "(app_deletion_objects_last_error_check|app_deletions_last_error_check)";/g,
      // OD-31: hizmet/şablon tabloları kod içi kataloğa taşındı (Product Owner kararı; demo veri silinir,
      // başvuru snapshot'ları ve audit korunur). Audit metadata CHECK'i aynı migration'da yeniden eklenir.
      // OD-36 / D-168: statü CHECK'leri DS160/APPOINTMENT ile genişletildi — aynı migration'da yeniden eklenir.
      "0016_ds160_appointment.sql":
        /ALTER TABLE "applications" DROP CONSTRAINT "(applications_status_check|applications_cancelled_from_status_check)";/g,
      // OD-37: statü CHECK'leri VISA_FEE ile genişletildi, APPOINTMENT yeniden adlandırıldı — aynı migration'da eklenir.
      "0017_visa_fee.sql":
        /ALTER TABLE "applications" DROP CONSTRAINT "(applications_status_check|applications_cancelled_from_status_check)";/g,
      // D-177: statü CHECK'leri APPOINTMENT_DATE ile genişletildi — aynı migration'da yeniden eklenir.
      "0018_appointment_date.sql":
        /ALTER TABLE "applications" DROP CONSTRAINT "(applications_status_check|applications_cancelled_from_status_check)";/g,
      // D-185: statü CHECK'leri APPOINTMENT_BOOKING ile genişletildi — aynı migration'da yeniden eklenir.
      "0021_appointment_booking.sql":
        /ALTER TABLE "applications" DROP CONSTRAINT "(applications_status_check|applications_cancelled_from_status_check)";/g,
      // D-189: statü CHECK'leri PREPARATION_PLANNING ile genişletildi — aynı migration'da yeniden eklenir.
      "0023_preparation_planning.sql":
        /ALTER TABLE "applications" DROP CONSTRAINT "(applications_status_check|applications_cancelled_from_status_check)";/g,
      // D-192: statü CHECK'leri MOCK_INTERVIEW ile genişletildi — aynı migration'da yeniden eklenir.
      "0024_mock_interview.sql":
        /ALTER TABLE "applications" DROP CONSTRAINT "(applications_status_check|applications_cancelled_from_status_check)";/g,
      // D-193: statü CHECK'leri RESERVATIONS ile genişletildi — aynı migration'da yeniden eklenir.
      "0025_reservations.sql":
        /ALTER TABLE "applications" DROP CONSTRAINT "(applications_status_check|applications_cancelled_from_status_check)";/g,
      // D-195: statü ve personel belgesi türü CHECK'leri genişletildi — aynı migration'da yeniden eklenir.
      "0026_reservation_documents.sql":
        /ALTER TABLE "(applications|application_document_requirements)" DROP CONSTRAINT "(applications_status_check|applications_cancelled_from_status_check|app_doc_reqs_staff_kind_check)";/g,
      // D-197: IN_PROCESS kaldırıldı — statü CHECK'leri aynı migration'da yeniden eklenir.
      "0027_remove_in_process.sql":
        /ALTER TABLE "applications" DROP CONSTRAINT "(applications_status_check|applications_cancelled_from_status_check)";/g,
      // D-201: statü CHECK'leri FOLLOW_UP ile genişletildi — aynı migration'da yeniden eklenir.
      "0029_follow_up.sql":
        /ALTER TABLE "applications" DROP CONSTRAINT "(applications_status_check|applications_cancelled_from_status_check)";/g,
      "0013_remove_service_tables.sql":
        /(ALTER TABLE "applications" DROP CONSTRAINT "applications_service_id_services_id_fk";|ALTER TABLE "application_document_requirements" DROP CONSTRAINT "app_doc_reqs_source_requirement_fk";|DROP INDEX "applications_service_created_at_idx";|ALTER TABLE "applications" DROP COLUMN "service_id";|ALTER TABLE "application_document_requirements" DROP COLUMN "source_requirement_id";|DROP TABLE "service_document_requirements";|DROP TABLE "services";|ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_metadata_check";)/g,
      // OD-32: ayrıntılı işlem kaydı (audit) tutulmaz — Product Owner kararıyla tablo kaldırılır (CASCADE yok).
      "0014_remove_audit_logs.sql": /DROP TABLE "audit_logs";/g,
      // OD-33: statü geçmişi tutulmaz — iptal öncesi statü aynı migration'da başvuru satırına taşınır.
      "0015_remove_status_history.sql": /DROP TABLE "application_status_history";/g,
    };
    for (const file of sqlFiles) {
      const allowed = ALLOWED_DESTRUCTIVE[file];
      const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8").replace(allowed ?? /$^/, "");
      expect(sql, file).not.toMatch(/\bDROP\s+(TABLE|SCHEMA|DATABASE|COLUMN|INDEX|CONSTRAINT)\b/i);
      expect(sql, file).not.toMatch(/^\s*TRUNCATE\b/im);
      expect(sql, file).not.toMatch(/\bDELETE\s+FROM\b/i);
    }
  });

  it("secret, şifre veya bağlantı adresi içermez", () => {
    expect(allSql).not.toMatch(/postgres(ql)?:\/\//i);
    // Rol şifresi migration'a yazılmaz (db:init ayarlar). `accounts.password` kolonu hash içindir.
    expect(allSql).not.toMatch(/PASSWORD\s+'/i);
    expect(allSql).not.toMatch(/\b(CREATE|ALTER)\s+ROLE\b/i);
  });

  it.each([
    [
      "INV-02 tek aktif bağlantı",
      /UNIQUE INDEX "access_tokens_one_active_per_application"[^;]*WHERE[^;]*"revoked_at" IS NULL/,
    ],
    [
      "INV-04 tek aktif PDF",
      /UNIQUE INDEX "app_doc_files_one_active_per_requirement"[^;]*WHERE[^;]*"status" = 'ACTIVE'/,
    ],
    [
      "INV-05 tek devam eden yükleme",
      /UNIQUE INDEX "app_doc_files_one_in_progress_per_requirement"[^;]*WHERE[^;]*IN \('UPLOAD_PENDING', 'VALIDATING'\)/,
    ],
    [
      "INV-08 benzersiz versiyon",
      /UNIQUE INDEX "app_doc_files_requirement_version_unique"[^;]*WHERE[^;]*"version_number" IS NOT NULL/,
    ],
    [
      "Türkçe arama trigram index'i",
      /"applications_search_text_trgm_idx"[^;]*USING gin \("search_text" gin_trgm_ops\)/,
    ],
    [
      "INV-09 inceleme → aynı evrak/başvuru dosyası",
      /"document_reviews_file_fk" FOREIGN KEY \("file_id","requirement_id","application_id"\)/,
    ],
    [
      "INV-12 IP/UA saklanmaz",
      /"sessions_no_ip_ua_check" CHECK \("sessions"\."ip_address" IS NULL AND "sessions"\."user_agent" IS NULL\)/,
    ],
    [
      "OD-24 hesap türü başına tek hesap",
      /UNIQUE INDEX "users_one_account_per_role" ON "users" USING btree \("role"\)/,
    ],
    [
      "OD-24 e-posta iç kimlik",
      /"users_email_internal_check" CHECK \("users"\."email" = "users"\."id" \|\| '@staff\.invalid'\)/,
    ],
  ])("%s tanımlıdır", (_label, pattern) => {
    expect(allSql).toMatch(pattern);
  });

  it("her tablo runtime rolüne açıkça yetkilendirilir", () => {
    for (const table of EXPECTED_TABLES) {
      expect(allSql).toMatch(new RegExp(`GRANT [A-Z, ]+ ON ${table} TO cs_app_runtime;`));
    }
    expect(allSql).not.toMatch(/GRANT[^;]*TRUNCATE/i);
    expect(allSql).not.toMatch(/GRANT ALL/i);
  });

  it("OD-32: audit tablosu ve trigger fonksiyonu kaldırılır; CASCADE kullanılmaz", () => {
    const sql = readFileSync(join(MIGRATIONS_DIR, "0014_remove_audit_logs.sql"), "utf8");
    expect(sql).toContain('DROP TABLE "audit_logs";');
    expect(sql).toContain("DROP FUNCTION audit_logs_block_mutation();");
    expect(sql.replace(/^--.*$/gm, "")).not.toMatch(/CASCADE/i);
    expect(EXPECTED_TABLES).not.toContain("audit_logs");
  });

  it("OD-33: statü geçmişi kaldırılmadan önce iptal öncesi statü kopyalanır; CASCADE kullanılmaz", () => {
    const sql = readFileSync(join(MIGRATIONS_DIR, "0015_remove_status_history.sql"), "utf8");
    const statements = sql.replace(/^--.*$/gm, "");
    expect(statements).not.toMatch(/CASCADE/i);
    const add = statements.indexOf('ADD COLUMN "cancelled_from_status"');
    const copy = statements.indexOf('SET "cancelled_from_status"');
    const drop = statements.indexOf('DROP TABLE "application_status_history";');
    expect(add).toBeGreaterThan(-1);
    expect(copy).toBeGreaterThan(add);
    expect(drop).toBeGreaterThan(copy);
    expect(EXPECTED_TABLES).not.toContain("application_status_history");
  });
});

describe("Drizzle şeması", () => {
  const tables = Object.values(schema)
    .filter(
      (value) =>
        typeof value === "object" &&
        value !== null &&
        Symbol.for("drizzle:IsDrizzleTable") in value,
    )
    .map((table) => getTableConfig(table as Parameters<typeof getTableConfig>[0]).name)
    .sort();

  it("dokümandaki 17 tabloyu birebir içerir", () => {
    expect(tables).toEqual([...EXPECTED_TABLES].sort());
  });

  it("kaldırılmış tablolar yeniden eklenmemiştir", () => {
    for (const removed of [
      "customers",
      "customer_otp_challenges",
      "customer_sessions",
      "document_review_files",
      "system_settings",
      "rate_limits",
    ]) {
      expect(tables).not.toContain(removed);
    }
  });
});
