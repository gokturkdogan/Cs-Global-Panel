import { createHash, randomFillSync, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { drizzle } from "drizzle-orm/node-postgres";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { requestApplicationDeletion } from "@/features/deletion/service";
import { revokeAccessLink } from "@/features/applications/service";
import { chunkLayout, sealedChunkSize } from "@/features/documents/domain/chunk-layout";
import { uploadDocumentFile, type FileActor, type UploadDeps } from "@/features/documents/service";
import {
  cancelUploadSession,
  finalizeUploadSession,
  initUploadSession,
  inspectUploadChunk,
  maintainUploadStaging,
  storeUploadChunk,
  uploadSessionStatus,
} from "@/features/documents/upload-sessions";
import * as schema from "@/server/db/schema";
import { validatePdfIsolated } from "@/server/pdf/validate";
import { StorageError } from "@/server/storage/errors";
import { createLocalPrivateAdapter } from "@/server/storage/local-private";
import { readStorageUsage } from "@/server/storage/quota";
import type { StorageAdapter } from "@/server/storage/types";

import { cleanupUploadStaging } from "../../scripts/ops/upload-staging-cleanup";
import { encodeChunkKey, newChunkKey, sealChunk } from "../support/chunk-cipher";
import { instrumentStorage } from "../support/instrumented-storage";
import { fixtures, validPdfOfSize } from "../support/pdf-fixtures";
import { isIsolatedTestDatabase, ISOLATION_SKIP_REASON } from "../support/isolation";
import { seedApplication } from "../support/portal-seed";
import { connectOwner, createRuntimePool, testId } from "./helpers";

/**
 * PHASE 12.2 — parçalı yükleme (serverless gövde sınırı). Commit eden testler → YALNIZCA izole veritabanı
 * + geçici yerel private depolama (ölçümlü sahte sağlayıcı; gerçek B2 yok). Sentetik PDF'ler.
 * Gruplar: A boyut sınırları · B çoklu dosya · C parça bütünlüğü · D yetki · E tamamlama · F temizlik/kota/
 * silme · G mevcut tek istekli yol regresyonu · S şifreli staging (D-153) · M ölçümler. Parçalar istemcinin
 * yaptığı gibi oturum başına geçici anahtarla şifrelenir (`tests/support/chunk-cipher.ts`).
 */
describe.runIf(isIsolatedTestDatabase())(`parçalı yükleme — ${ISOLATION_SKIP_REASON}`, () => {
  const pool = createRuntimePool(12);
  const db = drizzle({ client: pool, schema });
  let owner: pg.Client;
  let root: string;
  let local: StorageAdapter;
  let metered: ReturnType<typeof instrumentStorage>;
  let admin: string;
  let employee: string;
  const createdUsers: string[] = [];
  const createdApps: string[] = [];
  const bigQuota = { maxTotalBytes: 9_000_000_000, warningBytes: 8_000_000_000 };

  const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  const puts = () => metered.calls.filter((call) => call.op === "put").length;
  const one = async <T extends pg.QueryResultRow>(text: string, values: unknown[] = []) =>
    (await owner.query<T>(text, values)).rows[0];

  beforeAll(async () => {
    owner = await connectOwner();
    root = await mkdtemp(join(tmpdir(), "cs-staging-test-"));
    local = await createLocalPrivateAdapter(root);
    metered = instrumentStorage(local);
    const ensure = async (role: "admin" | "employee") => {
      const existing = await owner.query<{ id: string }>("SELECT id FROM users WHERE role = $1", [
        role,
      ]);
      if (existing.rows[0]) return existing.rows[0].id;
      const id = testId();
      await owner.query(
        "INSERT INTO users (id, name, email, username, role) VALUES ($1, 'Test', $1 || '@staff.invalid', $2, $3)",
        [id, `t_${randomUUID().slice(0, 8)}`, role],
      );
      createdUsers.push(id);
      return id;
    };
    admin = await ensure("admin");
    employee = await ensure("employee");
    await owner.query("UPDATE storage_quota_state SET untracked_bytes = 0 WHERE id = 1");
  });
  afterAll(async () => {
    await owner.query("DELETE FROM applications WHERE id = ANY($1::uuid[])", [createdApps]);
    await owner.query("DELETE FROM services WHERE created_by_user_id = ANY($1::text[])", [
      createdUsers,
    ]);
    await owner.query("DELETE FROM users WHERE id = ANY($1::text[])", [createdUsers]);
    await owner.end();
    await pool.end();
    await rm(root, { recursive: true, force: true });
  });
  beforeEach(async () => {
    metered.reset();
    // Global bütçe testleri diğer testlerin açık oturumlarından etkilenmesin (yalnızca bu dosya oluşturur).
    await owner.query("DELETE FROM upload_sessions WHERE state = 'OPEN'");
  });

  const deps = (overrides: Partial<UploadDeps> = {}): UploadDeps => ({
    db,
    storage: metered.adapter,
    quota: bigQuota,
    validatePdf: (bytes) => validatePdfIsolated(bytes),
    ...overrides,
  });
  const staff = (userId = admin): FileActor => ({ kind: "STAFF", userId });

  async function seed(documents = 3) {
    const app = await seedApplication(owner, admin, {
      documents: Array.from({ length: documents }, (_, index) => ({ title: `Evrak ${index + 1}` })),
    });
    createdApps.push(app.applicationId);
    const reqs = await owner.query<{ id: string }>(
      "SELECT id FROM application_document_requirements WHERE application_id = $1 ORDER BY sort_order",
      [app.applicationId],
    );
    const customer: FileActor = {
      kind: "CUSTOMER",
      applicationId: app.applicationId,
      tokenId: app.tokenId,
      sessionExpiresAt: Math.floor(Date.now() / 1000) + 3600,
    };
    return { ...app, requirementIds: reqs.rows.map((row) => row.id), customer };
  }

  const version = async (requirementId: string) =>
    (await one<{ version: number }>(
      "SELECT version FROM application_document_requirements WHERE id = $1",
      [requirementId],
    ))!.version;

  /** Oturum başına geçici anahtar (istemci belleği taklidi) ve parça başına bir kez üretilen şifreli gövde. */
  const keys = new Map<string, Buffer>();
  const sealedBodies = new Map<string, Buffer>();
  type Ref = { requirementId: string; sessionId: string };
  const keyOf = (ref: Ref) => keys.get(ref.sessionId) ?? Buffer.alloc(32);
  const finalize = (d: UploadDeps, actor: FileActor, ref: Ref, key: Buffer = keyOf(ref)) =>
    finalizeUploadSession(d, actor, ref, Buffer.from(key));

  async function init(
    actor: FileActor,
    requirementId: string,
    bytes: Uint8Array,
    overrides: Partial<{ sha256: string; sizeBytes: number; quota: typeof bigQuota }> = {},
  ) {
    const result = await initUploadSession({ db, quota: overrides.quota ?? bigQuota }, actor, {
      requirementId,
      expectedVersion: await version(requirementId),
      sizeBytes: overrides.sizeBytes ?? bytes.byteLength,
      sha256: overrides.sha256 ?? sha(bytes),
      filename: "buyuk-belge.pdf",
    });
    if (result.ok) keys.set(result.sessionId, newChunkKey());
    return result;
  }

  /** İstemci gibi: parça bir kez şifrelenir, yeniden denemede AYNI gövde gönderilir. */
  function sealedBody(ref: Ref, file: Uint8Array, index: number) {
    const id = `${ref.sessionId}:${index}`;
    const existing = sealedBodies.get(id);
    if (existing) return existing;
    const body = sealChunk(keyOf(ref), file, ref.sessionId, index);
    sealedBodies.set(id, body);
    return body;
  }

  /** Route'un yaptığını taklit eder: gövde okunmadan ön kontrol → gerçek bayt özeti → kayıt. */
  async function putChunk(
    actor: FileActor,
    ref: Ref,
    file: Uint8Array,
    index: number,
    override?: Uint8Array,
  ) {
    const body = override ?? sealedBody(ref, file, index);
    const digest = sha(body);
    const chunkRef = { ...ref, chunkIndex: index };
    const inspection = await inspectUploadChunk(db, actor, chunkRef, digest);
    if (!inspection.ok || inspection.kind === "duplicate") return inspection;
    if (inspection.sizeBytes !== body.byteLength) return { ok: false as const, code: "LENGTH" };
    return storeUploadChunk(db, actor, chunkRef, { body, sha256: digest });
  }

  async function uploadChunked(
    actor: FileActor,
    requirementId: string,
    file: Uint8Array,
    extra: Partial<UploadDeps> = {},
  ) {
    const started = await init(actor, requirementId, file);
    if (!started.ok) return { started, finalized: null };
    const ref = { requirementId, sessionId: started.sessionId };
    for (let index = 0; index < started.chunkCount; index += 1) {
      const stored = await putChunk(actor, ref, file, index);
      expect(stored.ok, `parça ${index}`).toBe(true);
    }
    return { started, ref, finalized: await finalize(deps(extra), actor, ref) };
  }

  const sessionRow = (id: string) =>
    one<{
      state: string;
      result_code: string | null;
      filename: string | null;
      file_id: string | null;
    }>("SELECT state, result_code, filename, file_id FROM upload_sessions WHERE id = $1", [id]);
  const chunkCount = async (id: string) =>
    Number(
      (await one<{ n: string }>(
        "SELECT count(*)::text AS n FROM upload_session_chunks WHERE session_id = $1",
        [id],
      ))!.n,
    );
  const storedBytes = async (fileId: string) => {
    const row = (await one<{ blob_pathname: string; storage_version_id: string }>(
      "SELECT blob_pathname, storage_version_id FROM application_document_files WHERE id = $1",
      [fileId],
    ))!;
    const object = await local.getObject(row.blob_pathname, row.storage_version_id);
    return new Uint8Array(await new Response(object.body).arrayBuffer());
  };
  const uploadAudits = async (applicationId: string) =>
    Number(
      (await one<{ n: string }>(
        "SELECT count(*)::text AS n FROM audit_logs WHERE application_id = $1 AND action IN ('DOCUMENT_UPLOADED', 'DOCUMENT_REPLACED')",
        [applicationId],
      ))!.n,
    );

  function gate() {
    let open: () => void = () => undefined;
    let reached: () => void = () => undefined;
    const opened = new Promise<void>((resolve) => (open = resolve));
    const arrived = new Promise<void>((resolve) => (reached = resolve));
    return { open, arrived, wait: () => (reached(), opened) };
  }

  /** Kira süresini geçmiş gibi gösterir (durum makinesi trigger'ı bu tek test güncellemesi için kapalı). */
  async function backdateClaim(sessionId: string) {
    await owner.query("BEGIN");
    await owner.query("ALTER TABLE upload_sessions DISABLE TRIGGER upload_sessions_guard_update");
    await owner.query(
      "UPDATE upload_sessions SET claimed_at = now() - interval '1 hour' WHERE id = $1",
      [sessionId],
    );
    await owner.query("ALTER TABLE upload_sessions ENABLE TRIGGER upload_sessions_guard_update");
    await owner.query("COMMIT");
  }

  // ------------------------------------------------------------------ A. Boyut sınırları

  describe("A — boyut sınırları", () => {
    it.each([4_000_001, 8_000_000, 8_000_001, 10_485_760])(
      "%d bayt: parçalı yükleme tam dosyayı tek PUT ile kaydeder; SHA-256 birebir; staging boşalır",
      async (size) => {
        const app = await seed(1);
        const file = validPdfOfSize(size);
        const { started, finalized } = await uploadChunked(
          app.customer,
          app.requirementIds[0]!,
          file,
        );
        expect(started.ok && started.chunkCount).toBe(Math.ceil(size / 3_999_972));
        expect(finalized?.ok).toBe(true);
        if (!finalized?.ok || !started.ok) return;
        expect(puts()).toBe(1);
        const row = (await one<{ size_bytes: number; sha256: string; status: string }>(
          "SELECT size_bytes, sha256, status FROM application_document_files WHERE id = $1",
          [finalized.fileId],
        ))!;
        expect(row).toMatchObject({ size_bytes: size, sha256: sha(file), status: "ACTIVE" });
        const stored = await storedBytes(finalized.fileId);
        expect(sha(stored)).toBe(sha(file));
        expect(Buffer.from(stored).equals(file)).toBe(true);
        expect(await sessionRow(started.sessionId)).toMatchObject({
          state: "COMPLETED",
          filename: null,
          file_id: finalized.fileId,
        });
        expect(await chunkCount(started.sessionId)).toBe(0);
      },
    );

    it("4 000 000 ve altı parçalı yola, 10 485 761 ve üstü hiçbir yola kabul edilmez; DB CHECK de reddeder", async () => {
      const app = await seed(1);
      for (const sizeBytes of [0, 1, 4_000_000, 10_485_761]) {
        const result = await init(app.customer, app.requirementIds[0]!, new Uint8Array(1), {
          sizeBytes,
        });
        expect(result).toMatchObject({ ok: false, code: "VALIDATION" });
      }
      await expect(
        owner.query(
          `INSERT INTO upload_sessions (id, application_id, requirement_id, actor_type, actor_user_id, expected_version,
             filename, declared_size_bytes, chunk_count, sha256, expires_at)
           VALUES ($1, $2, $3, 'USER', $4, 1, 'a.pdf', $5, 2, repeat('a', 64), now() + interval '1 minute')`,
          [randomUUID(), app.applicationId, app.requirementIds[0], admin, 10_485_761],
        ),
      ).rejects.toMatchObject({ code: "23514" });
      expect(
        Number(
          (await one<{ n: string }>(
            "SELECT count(*)::text AS n FROM upload_sessions WHERE application_id = $1",
            [app.applicationId],
          ))!.n,
        ),
      ).toBe(0);
    });
  });

  // ------------------------------------------------------------------ B. Çoklu dosya

  describe("B — çoklu dosya", () => {
    it("aynı başvuruda sıralı 3 dosya (tek istek + iki parçalı): her biri kendi evrakına, 3 PUT, 3 audit", async () => {
      const app = await seed(3);
      const small = validPdfOfSize(2 * 1024 * 1024);
      const five = validPdfOfSize(5 * 1024 * 1024);
      const ten = validPdfOfSize(10 * 1024 * 1024);
      const single = await uploadDocumentFile(deps(), app.customer, {
        requirementId: app.requirementIds[0]!,
        expectedVersion: await version(app.requirementIds[0]!),
        filename: "kucuk.pdf",
        bytes: small,
      });
      const second = await uploadChunked(app.customer, app.requirementIds[1]!, five);
      const third = await uploadChunked(app.customer, app.requirementIds[2]!, ten);
      expect([single.ok, second.finalized?.ok, third.finalized?.ok]).toEqual([true, true, true]);
      expect(puts()).toBe(3);
      const active = await owner.query<{ requirement_id: string; size_bytes: number }>(
        "SELECT requirement_id, size_bytes FROM application_document_files WHERE application_id = $1 AND status = 'ACTIVE' ORDER BY size_bytes",
        [app.applicationId],
      );
      expect(active.rows).toEqual([
        { requirement_id: app.requirementIds[0], size_bytes: small.length },
        { requirement_id: app.requirementIds[1], size_bytes: five.length },
        { requirement_id: app.requirementIds[2], size_bytes: ten.length },
      ]);
      expect(await uploadAudits(app.applicationId)).toBe(3);
    });

    it("aktör + başvuru başına tek etkin oturum: yeni başlatma öncekini iptal eder (parçalar silinir); başka aktör etkilenmez", async () => {
      const app = await seed(2);
      const file = validPdfOfSize(5_000_000);
      const first = await init(app.customer, app.requirementIds[0]!, file);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      await putChunk(
        app.customer,
        { requirementId: app.requirementIds[0]!, sessionId: first.sessionId },
        file,
        0,
      );
      const byStaff = await init(staff(), app.requirementIds[1]!, file);
      expect(byStaff.ok).toBe(true);
      const second = await init(app.customer, app.requirementIds[1]!, file);
      expect(second.ok).toBe(true);
      expect(await sessionRow(first.sessionId)).toMatchObject({
        state: "CANCELLED",
        result_code: "SUPERSEDED",
        filename: null,
      });
      expect(await chunkCount(first.sessionId)).toBe(0);
      if (byStaff.ok) expect((await sessionRow(byStaff.sessionId))?.state).toBe("OPEN");
      // Eski oturuma parça gönderilemez.
      const late = await putChunk(
        app.customer,
        { requirementId: app.requirementIds[0]!, sessionId: first.sessionId },
        file,
        1,
      );
      expect(late).toMatchObject({ ok: false, code: "CANCELLED" });
    });
  });

  // ------------------------------------------------------------------ C. Parça bütünlüğü

  describe("C — parça bütünlüğü", () => {
    it("aynı içerik idempotent (bayt eklenmez), farklı içerik reddedilir, geçersiz indeks/uzunluk reddedilir", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(9_000_000);
      const started = await init(staff(), app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      expect(await putChunk(staff(), ref, file, 1)).toMatchObject({ ok: true });
      expect(await putChunk(staff(), ref, file, 1)).toMatchObject({ ok: true, kind: "duplicate" });
      // Aynı parça yeniden şifrelenirse (yeni nonce) gövde farklıdır → çakışma; bayt eklenmez.
      const reEncrypted = sealChunk(keyOf(ref), file, ref.sessionId, 1);
      expect(await putChunk(staff(), ref, file, 1, reEncrypted)).toMatchObject({
        ok: false,
        code: "CHUNK_CONFLICT",
      });
      const bytes = await one<{ n: string; total: string; nonce: string }>(
        "SELECT count(*)::text AS n, coalesce(sum(octet_length(content)), 0)::text AS total, coalesce(sum(octet_length(nonce)), 0)::text AS nonce FROM upload_session_chunks WHERE session_id = $1",
        [started.sessionId],
      );
      // Düz metin 3 999 972 + 16 etiket; nonce ayrı kolonda (12).
      expect(bytes).toEqual({ n: "1", total: "3999988", nonce: "12" });
      // Başka indeksin nonce'u yeniden kullanılırsa (geçerli uzunlukta gövde) reddedilir.
      const reusedNonce = sealChunk(keyOf(ref), file, ref.sessionId, 0, {
        nonce: sealedBody(ref, file, 1).subarray(0, 12),
      });
      expect(await putChunk(staff(), ref, file, 0, reusedNonce)).toMatchObject({
        ok: false,
        code: "CHUNK_CONFLICT",
      });
      expect(
        await inspectUploadChunk(db, staff(), { ...ref, chunkIndex: 3 }, sha(file)),
      ).toMatchObject({ ok: false, code: "VALIDATION" });
      // Yanlış uzunluk servis düzeyinde de reddedilir (route gövdeyi zaten okumaz).
      expect(
        await storeUploadChunk(
          db,
          staff(),
          { ...ref, chunkIndex: 2 },
          { body: file.subarray(0, 10), sha256: sha(file.subarray(0, 10)) },
        ),
      ).toMatchObject({ ok: false, code: "VALIDATION" });
    });

    it("eksik parçayla tamamlama reddedilir (oturum açık kalır); sıra dışı gönderim doğru birleştirilir", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(10_485_760);
      const started = await init(staff(), app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      await putChunk(staff(), ref, file, 2);
      await putChunk(staff(), ref, file, 0);
      expect(await finalize(deps(), staff(), ref)).toMatchObject({
        ok: false,
        code: "INCOMPLETE",
        receivedChunks: [0, 2],
      });
      expect((await sessionRow(started.sessionId))?.state).toBe("OPEN");
      await putChunk(staff(), ref, file, 1);
      const done = await finalize(deps(), staff(), ref);
      expect(done.ok).toBe(true);
      if (done.ok) expect(sha(await storedBytes(done.fileId))).toBe(sha(file));
      expect(puts()).toBe(1);
    });

    it("PDF olmayan içerik (şifreli staging'de imza tamamlamada görülür) ve tutmayan istemci özeti: PUT yapılmaz", async () => {
      const app = await seed(2);
      const file = validPdfOfSize(5_000_000);
      const fake = Buffer.from(file);
      fake.write("JUNK!", 0, "latin1");
      const bad = await init(staff(), app.requirementIds[0]!, fake);
      if (!bad.ok) throw new Error("başlatılamadı");
      const badRef = { requirementId: app.requirementIds[0]!, sessionId: bad.sessionId };
      expect(await putChunk(staff(), badRef, fake, 0)).toMatchObject({ ok: true });
      expect(await putChunk(staff(), badRef, fake, 1)).toMatchObject({ ok: true });
      expect(await finalize(deps(), staff(), badRef)).toMatchObject({
        ok: false,
        code: "INVALID_PDF",
        pdfReason: "NOT_PDF",
      });
      expect(await sessionRow(bad.sessionId)).toMatchObject({
        state: "FAILED",
        result_code: "INVALID_PDF",
      });
      expect(await chunkCount(bad.sessionId)).toBe(0);

      const lying = await init(staff(), app.requirementIds[1]!, file, { sha256: "0".repeat(64) });
      if (!lying.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[1]!, sessionId: lying.sessionId };
      await putChunk(staff(), ref, file, 0);
      await putChunk(staff(), ref, file, 1);
      expect(await finalize(deps(), staff(), ref)).toMatchObject({
        ok: false,
        code: "TRANSFER_MISMATCH",
      });
      expect(puts()).toBe(0);
      expect(await sessionRow(lying.sessionId)).toMatchObject({
        state: "FAILED",
        result_code: "TRANSFER_MISMATCH",
      });
      const fileRows = await owner.query(
        "SELECT 1 FROM application_document_files WHERE application_id = $1",
        [app.applicationId],
      );
      expect(fileRows.rowCount).toBe(0);
    });

    it("geçersiz PDF (aktif içerik, parçalı boyutta) tamamlamada tam doğrulamayla reddedilir; PUT yok", async () => {
      const app = await seed(1);
      const base = fixtures.javascriptOpenAction();
      const padded = Buffer.concat([base, Buffer.alloc(4_500_000 - base.length, 0x20)]);
      const { finalized } = await uploadChunked(staff(), app.requirementIds[0]!, padded);
      expect(finalized).toMatchObject({ ok: false, code: "INVALID_PDF" });
      expect(puts()).toBe(0);
    });

    it("DB trigger'ları: yanlış düzenli parça, açık olmayan oturuma parça, parça güncelleme ve geçersiz durum geçişi reddedilir", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const started = await init(staff(), app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const runtime = await pool.connect();
      try {
        await expect(
          runtime.query(
            "INSERT INTO upload_session_chunks (session_id, chunk_index, size_bytes, sha256, nonce, content) VALUES ($1, 1, 10, repeat('a', 64), $2, $3)",
            [started.sessionId, Buffer.alloc(12), Buffer.alloc(26)],
          ),
        ).rejects.toMatchObject({ code: "55000" });
        await putChunk(
          staff(),
          { requirementId: app.requirementIds[0]!, sessionId: started.sessionId },
          file,
          0,
        );
        await expect(
          runtime.query("UPDATE upload_session_chunks SET sha256 = repeat('b', 64)"),
        ).rejects.toMatchObject({ code: "42501" });
        await cancelUploadSession(db, staff(), {
          requirementId: app.requirementIds[0]!,
          sessionId: started.sessionId,
        });
        await expect(
          runtime.query(
            "INSERT INTO upload_session_chunks (session_id, chunk_index, size_bytes, sha256, nonce, content) VALUES ($1, 1, 1000028, repeat('a', 64), $2, $3)",
            [started.sessionId, Buffer.alloc(12), Buffer.alloc(1_000_044)],
          ),
        ).rejects.toMatchObject({ code: "55000" });
        await expect(
          runtime.query(
            "UPDATE upload_sessions SET state = 'OPEN', result_code = NULL, finished_at = NULL, filename = 'x.pdf' WHERE id = $1",
            [started.sessionId],
          ),
        ).rejects.toMatchObject({ code: "55000" });
      } finally {
        runtime.release();
      }
    });
  });

  // ------------------------------------------------------------------ D. Yetki

  describe("D — yetki ve kapsam", () => {
    it("oturum kimliği yetki değildir: başka personel, başka başvurunun müşterisi ve yanlış evrak → bulunamadı", async () => {
      const app = await seed(2);
      const other = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const started = await init(staff(admin), app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      const intruders: FileActor[] = [staff(employee), other.customer, app.customer];
      for (const actor of intruders) {
        expect(await putChunk(actor, ref, file, 0)).toMatchObject({ ok: false, code: "NOT_FOUND" });
        expect(await finalize(deps(), actor, ref)).toMatchObject({
          ok: false,
          code: "NOT_FOUND",
        });
        expect(await uploadSessionStatus(db, actor, ref)).toMatchObject({ code: "NOT_FOUND" });
        expect(await cancelUploadSession(db, actor, ref)).toMatchObject({ code: "NOT_FOUND" });
      }
      expect(
        await putChunk(staff(admin), { ...ref, requirementId: app.requirementIds[1]! }, file, 0),
      ).toMatchObject({ ok: false, code: "NOT_FOUND" });
      expect((await sessionRow(started.sessionId))?.state).toBe("OPEN");
      expect(await chunkCount(started.sessionId)).toBe(0);
      // Müşteri başka başvurunun evrakı için oturum açamaz.
      expect(await init(other.customer, app.requirementIds[0]!, file)).toMatchObject({
        ok: false,
        code: "NOT_FOUND",
      });
    });

    it("bağlantı iptali müşterinin açık oturumunu sonlandırır (parçalar silinir); süresi dolmuş müşteri oturumu başlatamaz", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const started = await init(app.customer, app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      await putChunk(app.customer, ref, file, 0);
      const revoked = await revokeAccessLink(
        db,
        { userId: admin },
        { applicationId: app.applicationId, expectedActiveTokenId: app.tokenId },
      );
      expect(revoked.ok).toBe(true);
      expect(await sessionRow(started.sessionId)).toMatchObject({
        state: "CANCELLED",
        result_code: "ACCESS_REVOKED",
      });
      expect(await chunkCount(started.sessionId)).toBe(0);
      expect(await putChunk(app.customer, ref, file, 1)).toMatchObject({
        ok: false,
        code: "ACCESS_ENDED",
      });
      expect(await finalize(deps(), app.customer, ref)).toMatchObject({
        ok: false,
        code: "ACCESS_ENDED",
      });
      const fresh = await seed(1);
      const expired: FileActor = { ...fresh.customer, sessionExpiresAt: 1 } as FileActor;
      expect(await init(expired, fresh.requirementIds[0]!, file)).toMatchObject({
        ok: false,
        code: "ACCESS_ENDED",
      });
    });

    it("izin verilmeyen başvuru durumu ve eski evrak sürümü reddedilir", async () => {
      const app = await seed(1);
      await owner.query("UPDATE applications SET status = 'UNDER_REVIEW' WHERE id = $1", [
        app.applicationId,
      ]);
      const file = validPdfOfSize(5_000_000);
      expect(await init(app.customer, app.requirementIds[0]!, file)).toMatchObject({
        ok: false,
        code: "NOT_ALLOWED",
      });
      const stale = await initUploadSession({ db, quota: bigQuota }, staff(), {
        requirementId: app.requirementIds[0]!,
        expectedVersion: (await version(app.requirementIds[0]!)) + 5,
        sizeBytes: file.length,
        sha256: sha(file),
        filename: "a.pdf",
      });
      expect(stale).toMatchObject({ ok: false, code: "CONFLICT" });
    });
  });

  // ------------------------------------------------------------------ E. Tamamlama

  describe("E — tamamlama ve idempotency", () => {
    it("eşzamanlı iki tamamlama: tek PUT, tek aktif dosya, tek audit", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(10_485_760);
      const started = await init(app.customer, app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      for (let index = 0; index < 3; index += 1) await putChunk(app.customer, ref, file, index);
      const results = await Promise.all([
        finalize(deps(), app.customer, ref),
        finalize(deps(), app.customer, ref),
      ]);
      const oks = results.filter((result) => result.ok);
      expect(oks.length).toBeGreaterThanOrEqual(1);
      for (const result of results.filter((candidate) => !candidate.ok)) {
        expect(result).toMatchObject({ code: "FINALIZING" });
      }
      expect(puts()).toBe(1);
      const active = await owner.query(
        "SELECT 1 FROM application_document_files WHERE application_id = $1 AND status = 'ACTIVE'",
        [app.applicationId],
      );
      expect(active.rowCount).toBe(1);
      expect(await uploadAudits(app.applicationId)).toBe(1);
    });

    it("yanıtı kaybolan tamamlama: durum sorgusu ve tekrar tamamlama aynı sonucu döndürür; ikinci PUT/audit yok", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(6_000_000);
      const { ref, finalized } = await uploadChunked(app.customer, app.requirementIds[0]!, file);
      if (!finalized?.ok || !ref) throw new Error("tamamlanamadı");
      const status = await uploadSessionStatus(db, app.customer, ref);
      expect(status).toMatchObject({ ok: true, state: "COMPLETED", fileId: finalized.fileId });
      const again = await finalize(deps(), app.customer, ref);
      expect(again).toMatchObject({ ok: true, fileId: finalized.fileId, versionNumber: 1 });
      expect(puts()).toBe(1);
      expect(await uploadAudits(app.applicationId)).toBe(1);
    });

    it("bayat değiştirme: oturum açıldıktan sonra evrak güncellendiyse tamamlama üzerine yazmaz (CONFLICT, PUT yok)", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const started = await init(staff(), app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      await putChunk(staff(), ref, file, 0);
      await putChunk(staff(), ref, file, 1);
      const replaced = await uploadDocumentFile(deps(), app.customer, {
        requirementId: ref.requirementId,
        expectedVersion: await version(ref.requirementId),
        filename: "kucuk.pdf",
        bytes: fixtures.valid(),
      });
      expect(replaced.ok).toBe(true);
      metered.reset();
      expect(await finalize(deps(), staff(), ref)).toMatchObject({
        ok: false,
        code: "CONFLICT",
      });
      expect(puts()).toBe(0);
      expect(await sessionRow(started.sessionId)).toMatchObject({
        state: "FAILED",
        result_code: "CONFLICT",
      });
      const active = await owner.query<{ size_bytes: number }>(
        "SELECT size_bytes FROM application_document_files WHERE requirement_id = $1 AND status = 'ACTIVE'",
        [ref.requirementId],
      );
      expect(active.rows).toEqual([{ size_bytes: fixtures.valid().length }]);
    });

    it("belirsiz PUT: girişim UNKNOWN korunur, oturum FAILED; aynı dosya yeni oturumla güvenle yeniden yüklenir", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const lossy: StorageAdapter = {
        ...metered.adapter,
        async putObject(input) {
          await metered.adapter.putObject(input);
          throw new StorageError("AMBIGUOUS", "test");
        },
        async headObject() {
          return null;
        },
      };
      const { started, finalized } = await uploadChunked(staff(), app.requirementIds[0]!, file, {
        storage: lossy,
      });
      expect(finalized).toMatchObject({ ok: false, code: "STORAGE_UNAVAILABLE" });
      if (!started.ok) return;
      expect((await sessionRow(started.sessionId))?.state).toBe("FAILED");
      const attempt = await one<{ state: string }>(
        "SELECT state FROM storage_write_attempts WHERE application_id = $1",
        [app.applicationId],
      );
      expect(attempt?.state).toBe("UNKNOWN");
      metered.reset();
      const retry = await uploadChunked(staff(), app.requirementIds[0]!, file);
      expect(retry.finalized?.ok).toBe(true);
      expect(puts()).toBe(1);
    });

    it("duraklamış tamamlayıcı: kira sonrası başarısız sayılan oturum dosya kaydı/PUT üretemez (çit)", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const started = await init(staff(), app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      await putChunk(staff(), ref, file, 0);
      await putChunk(staff(), ref, file, 1);
      const pause = gate();
      const pending = finalize(
        deps({
          validatePdf: async (bytes) => {
            await pause.wait();
            return validatePdfIsolated(bytes);
          },
        }),
        staff(),
        ref,
      );
      await pause.arrived;
      expect((await sessionRow(started.sessionId))?.state).toBe("FINALIZING");
      // Kira dolmadan durum sorgusu sonuç uydurmaz.
      expect(await uploadSessionStatus(db, staff(), ref)).toMatchObject({ state: "FINALIZING" });
      await backdateClaim(started.sessionId);
      expect(await uploadSessionStatus(db, staff(), ref)).toMatchObject({
        state: "FAILED",
        failure: { code: "STORAGE_UNAVAILABLE" },
      });
      pause.open();
      expect(await pending).toMatchObject({ ok: false, code: "STATE_CHANGED" });
      expect(puts()).toBe(0);
      const rows = await owner.query(
        "SELECT 1 FROM application_document_files WHERE application_id = $1",
        [app.applicationId],
      );
      expect(rows.rowCount).toBe(0);
      expect((await sessionRow(started.sessionId))?.result_code).toBe("FINALIZE_ABANDONED");
    });

    it("tamamlanmakta olan oturum varken aynı aktör yeni oturum açamaz ve iptal edemez", async () => {
      const app = await seed(2);
      const file = validPdfOfSize(5_000_000);
      const started = await init(staff(), app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      await putChunk(staff(), ref, file, 0);
      await putChunk(staff(), ref, file, 1);
      const pause = gate();
      const pending = finalize(
        deps({
          validatePdf: async (bytes) => {
            await pause.wait();
            return validatePdfIsolated(bytes);
          },
        }),
        staff(),
        ref,
      );
      await pause.arrived;
      expect(await init(staff(), app.requirementIds[1]!, file)).toMatchObject({
        ok: false,
        code: "UPLOAD_IN_PROGRESS",
      });
      expect(await cancelUploadSession(db, staff(), ref)).toMatchObject({ code: "FINALIZING" });
      pause.open();
      expect((await pending).ok).toBe(true);
    });
  });

  // ------------------------------------------------------------------ F. Temizlik, kota, silme

  describe("F — temizlik, bütçe, kota ve silme", () => {
    it("global 32 MiB staging bütçesi şifreleme ek yükünü (parça başına 28 bayt) sayar; dolunca CAPACITY, iptal sonrası açılır", async () => {
      const file = validPdfOfSize(4 * 1024 * 1024);
      const apps = [];
      for (let index = 0; index < 9; index += 1) apps.push(await seed(1));
      const results = [];
      for (const app of apps.slice(0, 7)) {
        results.push(await init(staff(), app.requirementIds[0]!, file));
      }
      expect(results.every((result) => result.ok)).toBe(true);
      // 7 × (4 194 304 + 2 × 28) = 29 360 520; kalan 4 193 912 = 4 193 856 bayt + 2 parçanın 56 baytı.
      // Ek yük sayılmasaydı 4 193 857 de sığardı.
      expect(
        await init(staff(), apps[7]!.requirementIds[0]!, file, { sizeBytes: 4_193_857 }),
      ).toMatchObject({ ok: false, code: "CAPACITY" });
      const exact = await init(staff(), apps[7]!.requirementIds[0]!, file, {
        sizeBytes: 4_193_856,
      });
      expect(exact.ok).toBe(true);
      expect(
        (await one<{ total: string }>(
          "SELECT sum(declared_size_bytes + chunk_count * 28)::text AS total FROM upload_sessions WHERE state = 'OPEN'",
        ))!.total,
      ).toBe(String(32 * 1024 * 1024));
      expect(await init(staff(), apps[8]!.requirementIds[0]!, file)).toMatchObject({
        ok: false,
        code: "CAPACITY",
      });
      const first = results[0]!;
      if (!first.ok) return;
      await cancelUploadSession(db, staff(), {
        requirementId: apps[0]!.requirementIds[0]!,
        sessionId: first.sessionId,
      });
      expect((await init(staff(), apps[8]!.requirementIds[0]!, file)).ok).toBe(true);
    });

    it("süresi dolmuş oturumlar kapasiteyi doldurmuşsa yeni başlatma engellenmez: dolmuşlar sonlanır, parçaları silinir", async () => {
      const file = validPdfOfSize(10_485_760);
      const apps = [];
      for (let index = 0; index < 4; index += 1) apps.push(await seed(1));
      const opened = [];
      for (const app of apps.slice(0, 3)) {
        const started = await init(staff(), app.requirementIds[0]!, file);
        if (!started.ok) throw new Error(started.code);
        const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
        expect(await putChunk(staff(), ref, file, 0)).toMatchObject({ ok: true });
        opened.push(started.sessionId);
      }
      expect(await init(staff(), apps[3]!.requirementIds[0]!, file)).toMatchObject({
        ok: false,
        code: "CAPACITY",
      });
      // Üç oturumun süresi dolmuş gibi (durum makinesi trigger'ı bu tek test güncellemesi için kapalı).
      await owner.query("BEGIN");
      await owner.query("ALTER TABLE upload_sessions DISABLE TRIGGER upload_sessions_guard_update");
      await owner.query(
        "UPDATE upload_sessions SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE id = ANY($1::uuid[])",
        [opened],
      );
      await owner.query("ALTER TABLE upload_sessions ENABLE TRIGGER upload_sessions_guard_update");
      await owner.query("COMMIT");
      const fresh = await init(staff(), apps[3]!.requirementIds[0]!, file);
      expect(fresh.ok).toBe(true);
      for (const id of opened) {
        expect(await sessionRow(id)).toMatchObject({ state: "EXPIRED", result_code: "EXPIRED" });
        expect(await chunkCount(id)).toBe(0);
      }
      expect(puts()).toBe(0);
    });

    it("kirası geçmiş FINALIZING (dosya kaydı yok) aynı aktörün yeni yüklemesini kalıcı olarak engellemez", async () => {
      const app = await seed(2);
      const file = validPdfOfSize(5_000_000);
      const started = await init(staff(), app.requirementIds[0]!, file);
      if (!started.ok) throw new Error(started.code);
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      await putChunk(staff(), ref, file, 0);
      await putChunk(staff(), ref, file, 1);
      // Süreç talepten sonra, rezervasyondan önce durdu (doğrulayıcı çöktü) → FINALIZING, dosya kaydı yok.
      await expect(
        finalize(
          deps({
            validatePdf: () => Promise.reject(new Error("süreç durdu")),
          }),
          staff(),
          ref,
        ),
      ).rejects.toThrow();
      expect((await sessionRow(started.sessionId))?.state).toBe("FINALIZING");
      // Kira dolmadan: aynı aktör yeni oturum açamaz (tamamlanmakta olan korunur).
      expect(await init(staff(), app.requirementIds[1]!, file)).toMatchObject({
        ok: false,
        code: "UPLOAD_IN_PROGRESS",
      });
      await backdateClaim(started.sessionId);
      const next = await init(staff(), app.requirementIds[1]!, file);
      expect(next.ok).toBe(true);
      expect(await sessionRow(started.sessionId)).toMatchObject({
        state: "FAILED",
        result_code: "FINALIZE_ABANDONED",
      });
      expect(puts()).toBe(0);
    });

    it("süresi dolan oturum: parça/tamamlama EXPIRED, parçalar silinir; staging B2 kotasına sayılmaz", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const sessionId = randomUUID();
      await owner.query(
        `INSERT INTO upload_sessions (id, application_id, requirement_id, actor_type, actor_user_id, expected_version,
           filename, declared_size_bytes, chunk_count, sha256, expires_at)
         VALUES ($1, $2, $3, 'USER', $4, $5, 'a.pdf', $6, 2, $7, now() + interval '1500 milliseconds')`,
        [
          sessionId,
          app.applicationId,
          app.requirementIds[0],
          admin,
          await version(app.requirementIds[0]!),
          file.length,
          sha(file),
        ],
      );
      const before = await readStorageUsage(db);
      const ref = { requirementId: app.requirementIds[0]!, sessionId };
      expect(await putChunk(staff(), ref, file, 0)).toMatchObject({ ok: true });
      expect((await readStorageUsage(db)).total).toBe(before.total);
      await new Promise((resolve) => setTimeout(resolve, 1_700));
      expect(await putChunk(staff(), ref, file, 1)).toMatchObject({ ok: false, code: "EXPIRED" });
      expect(await sessionRow(sessionId)).toMatchObject({ state: "EXPIRED", filename: null });
      expect(await chunkCount(sessionId)).toBe(0);
      expect(await finalize(deps(), staff(), ref)).toMatchObject({
        ok: false,
        code: "EXPIRED",
      });
      expect(puts()).toBe(0);
    });

    it("temizlik: süresi dolmuş açık oturum → EXPIRED; saklama süresi geçmiş sonlanmış metadata silinir; yazım girişimlerine dokunulmaz", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const expiredId = randomUUID();
      const oldId = randomUUID();
      await owner.query(
        `INSERT INTO upload_sessions (id, application_id, requirement_id, actor_type, actor_user_id, expected_version,
           filename, declared_size_bytes, chunk_count, sha256, expires_at, created_at)
         VALUES ($1, $2, $3, 'USER', $4, 1, 'a.pdf', $5, 2, $6, now() - interval '1 minute', now() - interval '31 minutes')`,
        [expiredId, app.applicationId, app.requirementIds[0], admin, file.length, sha(file)],
      );
      await owner.query(
        `INSERT INTO upload_sessions (id, application_id, requirement_id, actor_type, actor_user_id, expected_version,
           declared_size_bytes, chunk_count, sha256, expires_at, created_at, state, result_code, finished_at)
         VALUES ($1, $2, $3, 'USER', $4, 1, $5, 2, $6, now() - interval '2 days', now() - interval '3 days',
           'CANCELLED', 'USER_CANCELLED', now() - interval '2 days')`,
        [oldId, app.applicationId, app.requirementIds[0], employee, file.length, sha(file)],
      );
      const attemptsBefore = await owner.query(
        "SELECT id, state FROM storage_write_attempts ORDER BY id",
      );
      const result = await maintainUploadStaging(db);
      expect(result.expired).toBeGreaterThanOrEqual(1);
      expect(result.purged).toBeGreaterThanOrEqual(1);
      expect((await sessionRow(expiredId))?.state).toBe("EXPIRED");
      expect(await sessionRow(oldId)).toBeUndefined();
      const attemptsAfter = await owner.query(
        "SELECT id, state FROM storage_write_attempts ORDER BY id",
      );
      expect(attemptsAfter.rows).toEqual(attemptsBefore.rows);
    });

    it("ops:upload-staging-cleanup: varsayılan dry-run hiçbir şey değiştirmez; --apply süresi dolmuş açık oturumu sonlandırır, FINALIZING'e dokunmaz", async () => {
      const app = await seed(2);
      const file = validPdfOfSize(5_000_000);
      const sessionId = randomUUID();
      await owner.query(
        `INSERT INTO upload_sessions (id, application_id, requirement_id, actor_type, actor_user_id, expected_version,
           filename, declared_size_bytes, chunk_count, sha256, expires_at)
         VALUES ($1, $2, $3, 'USER', $4, 1, 'a.pdf', $5, 2, $6, now() + interval '1200 milliseconds')`,
        [sessionId, app.applicationId, app.requirementIds[0], admin, file.length, sha(file)],
      );
      expect(
        await putChunk(staff(), { requirementId: app.requirementIds[0]!, sessionId }, file, 0),
      ).toMatchObject({ ok: true });
      // Aynı başvuruda başka aktörün tamamlanmakta olan oturumu (kirası geçmiş gibi).
      const finalizingId = randomUUID();
      await owner.query(
        `INSERT INTO upload_sessions (id, application_id, requirement_id, actor_type, actor_user_id, expected_version,
           filename, declared_size_bytes, chunk_count, sha256, expires_at, state, claimed_at, file_id)
         VALUES ($1, $2, $3, 'USER', $4, 1, 'b.pdf', $5, 2, $6, now() + interval '30 minutes', 'FINALIZING',
           now() - interval '1 hour', $7)`,
        [
          finalizingId,
          app.applicationId,
          app.requirementIds[1],
          employee,
          file.length,
          sha(file),
          randomUUID(),
        ],
      );
      await new Promise((resolve) => setTimeout(resolve, 1_400));
      const runtime = await pool.connect();
      try {
        const dry = await cleanupUploadStaging(runtime, false);
        expect(dry).toMatchObject({ applied: false, expired: 0, purged: 0 });
        expect(dry.expiredOpen).toBeGreaterThanOrEqual(1);
        expect(dry.staleFinalizing).toBeGreaterThanOrEqual(1);
        expect((await sessionRow(sessionId))?.state).toBe("OPEN");
        expect(await chunkCount(sessionId)).toBe(1);
        const applied = await cleanupUploadStaging(runtime, true);
        expect(applied.expired).toBeGreaterThanOrEqual(1);
      } finally {
        runtime.release();
      }
      expect(await sessionRow(sessionId)).toMatchObject({ state: "EXPIRED", filename: null });
      expect(await chunkCount(sessionId)).toBe(0);
      expect((await sessionRow(finalizingId))?.state).toBe("FINALIZING");
      await owner.query("DELETE FROM upload_sessions WHERE id = $1", [finalizingId]);
    });

    it("kirası geçen FINALIZING + süresi dolmuş UPLOAD_PENDING: dosya EXPIRED (aktifleşmez), girişim kaydı korunur", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const started = await init(staff(), app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      await putChunk(staff(), ref, file, 0);
      await putChunk(staff(), ref, file, 1);
      const pause = gate();
      const pending = finalize(deps({ beforeStorageWrite: () => pause.wait() }), staff(), ref);
      await pause.arrived;
      await owner.query(
        "UPDATE application_document_files SET upload_expires_at = now() - interval '1 minute' WHERE application_id = $1",
        [app.applicationId],
      );
      expect(await uploadSessionStatus(db, staff(), ref)).toMatchObject({ state: "FAILED" });
      const attempt = await one<{ id: string; state: string }>(
        "SELECT id, state FROM storage_write_attempts WHERE application_id = $1",
        [app.applicationId],
      );
      expect(attempt?.state).toBe("ADMITTED");
      pause.open();
      expect(await pending).toMatchObject({ ok: false, code: "STATE_CHANGED" });
      const files = await owner.query<{ status: string }>(
        "SELECT status FROM application_document_files WHERE application_id = $1",
        [app.applicationId],
      );
      expect(files.rows.map((row) => row.status)).toEqual(["EXPIRED"]);
      // Girişim kaydı silinmedi; sonucu (yazım olduysa CONFIRMED) korunur ve teknik temizlik izler.
      const after = await one<{ state: string }>(
        "SELECT state FROM storage_write_attempts WHERE id = $1",
        [attempt!.id],
      );
      expect(after?.state).not.toBe("ADMITTED");
    });

    it("depolama kotası dolu → başlatma QUOTA_EXCEEDED (staging açılmaz)", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const usage = await readStorageUsage(db);
      const tiny = { maxTotalBytes: usage.total + 1_000, warningBytes: usage.total };
      expect(await init(staff(), app.requirementIds[0]!, file, { quota: tiny })).toMatchObject({
        ok: false,
        code: "QUOTA_EXCEEDED",
      });
    });

    it("silme talebi: açık oturumlar iptal, parçalar silinir; yeni başlatma/parça/tamamlama reddedilir; başka başvuru etkilenmez", async () => {
      const app = await seed(2);
      const other = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const mine = await init(app.customer, app.requirementIds[0]!, file);
      const theirs = await init(other.customer, other.requirementIds[0]!, file);
      if (!mine.ok || !theirs.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: mine.sessionId };
      const otherRef = { requirementId: other.requirementIds[0]!, sessionId: theirs.sessionId };
      await putChunk(app.customer, ref, file, 0);
      await putChunk(other.customer, otherRef, file, 0);
      const row = (await one<{ version: number; application_number: string }>(
        "SELECT version, application_number FROM applications WHERE id = $1",
        [app.applicationId],
      ))!;
      const requested = await requestApplicationDeletion(
        db,
        { userId: admin },
        {
          applicationId: app.applicationId,
          expectedVersion: row.version,
          reason: "Test silme gerekçesi",
          confirmationNumber: row.application_number,
        },
      );
      expect(requested.ok).toBe(true);
      expect(await sessionRow(mine.sessionId)).toMatchObject({
        state: "CANCELLED",
        result_code: "APPLICATION_DELETION",
      });
      expect(await chunkCount(mine.sessionId)).toBe(0);
      expect((await sessionRow(theirs.sessionId))?.state).toBe("OPEN");
      expect(await chunkCount(theirs.sessionId)).toBe(1);
      expect(await putChunk(staff(), ref, file, 1)).toMatchObject({ ok: false });
      expect(await init(staff(), app.requirementIds[1]!, file)).toMatchObject({
        ok: false,
        code: "NOT_FOUND",
      });
      expect(await finalize(deps(), app.customer, ref)).toMatchObject({ ok: false });
      expect(puts()).toBe(0);
    });

    it("silme talebi tamamlama sırasında gelirse: rezervasyon silmeyi görür, PUT/dosya kaydı yok, oturum FAILED", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(5_000_000);
      const started = await init(staff(), app.requirementIds[0]!, file);
      if (!started.ok) throw new Error("başlatılamadı");
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      await putChunk(staff(), ref, file, 0);
      await putChunk(staff(), ref, file, 1);
      const pause = gate();
      const pending = finalize(
        deps({
          validatePdf: async (bytes) => {
            await pause.wait();
            return validatePdfIsolated(bytes);
          },
        }),
        staff(),
        ref,
      );
      await pause.arrived;
      const row = (await one<{ version: number; application_number: string }>(
        "SELECT version, application_number FROM applications WHERE id = $1",
        [app.applicationId],
      ))!;
      const requested = await requestApplicationDeletion(
        db,
        { userId: employee },
        {
          applicationId: app.applicationId,
          expectedVersion: row.version,
          reason: "Test silme gerekçesi",
          confirmationNumber: row.application_number,
        },
      );
      expect(requested.ok).toBe(true);
      pause.open();
      expect(await pending).toMatchObject({ ok: false, code: "NOT_FOUND" });
      expect(puts()).toBe(0);
      const rows = await owner.query(
        "SELECT 1 FROM application_document_files WHERE application_id = $1",
        [app.applicationId],
      );
      expect(rows.rowCount).toBe(0);
      expect(await sessionRow(started.sessionId)).toMatchObject({
        state: "FAILED",
        result_code: "NOT_FOUND",
      });
    });
  });

  // ------------------------------------------------------------------ G. Regresyon

  describe("G — mevcut tek istekli yol", () => {
    it("≤ 4 000 000 bayt: staging kullanılmaz, tek PUT, ek sağlayıcı çağrısı yok", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(4_000_000);
      const result = await uploadDocumentFile(deps(), app.customer, {
        requirementId: app.requirementIds[0]!,
        expectedVersion: await version(app.requirementIds[0]!),
        filename: "sinir.pdf",
        bytes: file,
      });
      expect(result.ok).toBe(true);
      expect(metered.calls.map((call) => call.op)).toEqual(["put"]);
      const staged = await owner.query("SELECT 1 FROM upload_sessions WHERE application_id = $1", [
        app.applicationId,
      ]);
      expect(staged.rowCount).toBe(0);
    });
  });

  // ------------------------------------------------------------------ S. Şifreli staging (D-153)

  describe("S — şifreli staging (D-153)", () => {
    /** Dolgu akışı rastgele baytlarla doldurulmuş geçerli PDF (düz metin örnekleri tesadüfen eşleşmez). */
    function randomContentPdf(size: number) {
      const pdf = validPdfOfSize(size);
      const text = pdf.toString("latin1");
      const matches = [...text.matchAll(/<< \/Length (\d+) >>\nstream\n/g)];
      const last = matches.at(-1)!;
      const start = last.index + last[0].length;
      randomFillSync(pdf.subarray(start, start + Number(last[1])));
      return pdf;
    }
    const samples = (bytes: Uint8Array, count: number, width = 48) =>
      Array.from({ length: count }, (_, i) => {
        const offset = Math.floor(((i + 0.5) * (bytes.byteLength - width)) / count);
        return Buffer.from(bytes.subarray(offset, offset + width));
      });
    const found = (haystack: Buffer, needles: readonly Buffer[]) =>
      needles.filter((needle) => haystack.indexOf(needle) !== -1).length;

    /** İzole PG'de (sahip = süper kullanıcı) iki LSN arasındaki WAL segmentlerinin ham baytları. */
    async function walBetween(from: string, to: string): Promise<Buffer> {
      const names = await owner.query<{ a: string; b: string }>(
        "SELECT pg_walfile_name($1::pg_lsn) AS a, pg_walfile_name($2::pg_lsn) AS b",
        [from, to],
      );
      const { a, b } = names.rows[0]!;
      const timeline = a.slice(0, 8);
      const segment = (name: string) =>
        BigInt(`0x${name.slice(8, 16)}`) * 256n + BigInt(`0x${name.slice(16)}`);
      const parts: Buffer[] = [];
      for (let n = segment(a); n <= segment(b); n += 1n) {
        const name = `${timeline}${(n / 256n).toString(16).toUpperCase().padStart(8, "0")}${(n % 256n).toString(16).toUpperCase().padStart(8, "0")}`;
        const file = await owner.query<{ data: Buffer }>(
          "SELECT pg_read_binary_file('pg_wal/' || $1) AS data",
          [name],
        );
        parts.push(file.rows[0]!.data);
      }
      return Buffer.concat(parts);
    }

    it("DB ve WAL'da düz metin PDF yok, yalnızca şifreli metin; anahtar DB/WAL/log'a yazılmaz; 10 MiB birebir", async () => {
      const app = await seed(1);
      const file = randomContentPdf(10_485_760);
      const logged: string[] = [];
      const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
        vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
          logged.push(
            args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" "),
          );
        }),
      );
      try {
        const lsnBefore = (await one<{ lsn: string }>("SELECT pg_current_wal_lsn()::text AS lsn"))!
          .lsn;
        const started = await init(app.customer, app.requirementIds[0]!, file);
        if (!started.ok) throw new Error(started.code);
        const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
        for (let index = 0; index < started.chunkCount; index += 1) {
          expect(await putChunk(app.customer, ref, file, index)).toMatchObject({ ok: true });
        }
        const key = keyOf(ref);
        const stored = await owner.query<{ nonce: Buffer; content: Buffer }>(
          "SELECT nonce, content FROM upload_session_chunks WHERE session_id = $1 ORDER BY chunk_index",
          [started.sessionId],
        );
        expect(stored.rows).toHaveLength(3);
        const staged = Buffer.concat(stored.rows.map((row) => row.content));
        const plainSamples = samples(file, 64);
        expect(found(staged, plainSamples)).toBe(0);
        expect(staged.indexOf(Buffer.from("%PDF-"))).toBe(-1);
        expect(new Set(stored.rows.map((row) => row.nonce.toString("hex"))).size).toBe(3);
        // Anahtar hiçbir biçimde staging tablolarında yok.
        const keyForms = [key.toString("hex"), encodeChunkKey(key), key.toString("base64")];
        const rowsText = JSON.stringify(
          (
            await owner.query(
              "SELECT to_jsonb(s) AS s, (SELECT jsonb_agg(jsonb_build_object('sha256', c.sha256, 'size', c.size_bytes)) FROM upload_session_chunks c WHERE c.session_id = s.id) AS c FROM upload_sessions s WHERE s.id = $1",
              [started.sessionId],
            )
          ).rows,
        );
        for (const form of keyForms) expect(rowsText).not.toContain(form);
        expect(staged.indexOf(key)).toBe(-1);

        const finalized = await finalize(deps(), app.customer, ref);
        expect(finalized.ok).toBe(true);
        if (!finalized.ok) return;
        const lsnAfter = (await one<{ lsn: string }>("SELECT pg_current_wal_lsn()::text AS lsn"))!
          .lsn;
        const wal = await walBetween(lsnBefore, lsnAfter);
        // Pozitif kontrol: yöntem şifreli metni WAL'da bulur (sayfa sınırına denk gelen örnek olabilir).
        expect(found(wal, samples(staged, 16))).toBeGreaterThanOrEqual(12);
        expect(found(wal, plainSamples)).toBe(0);
        expect(wal.indexOf(key)).toBe(-1);
        for (const form of keyForms) expect(wal.indexOf(Buffer.from(form))).toBe(-1);

        const bytes = await storedBytes(finalized.fileId);
        expect(Buffer.from(bytes).equals(file)).toBe(true);
        expect(sha(bytes)).toBe(sha(file));
        expect(await chunkCount(started.sessionId)).toBe(0);
        expect(puts()).toBe(1);
        // Başarısız tamamlama yolu da anahtarı loglamaz.
        const other = await seed(1);
        const failedStart = await init(staff(), other.requirementIds[0]!, file);
        if (!failedStart.ok) throw new Error(failedStart.code);
        const failedRef = {
          requirementId: other.requirementIds[0]!,
          sessionId: failedStart.sessionId,
        };
        for (let index = 0; index < 3; index += 1) await putChunk(staff(), failedRef, file, index);
        await finalize(deps(), staff(), failedRef, newChunkKey());
        const allLogs = logged.join("\n");
        for (const candidate of [key, keyOf(failedRef)]) {
          for (const form of [
            candidate.toString("hex"),
            encodeChunkKey(candidate),
            candidate.toString("base64"),
          ]) {
            expect(allLogs).not.toContain(form);
          }
        }
      } finally {
        for (const spy of spies) spy.mockRestore();
      }
    });

    it("yanlış anahtar: TRANSFER_MISMATCH, oturum FAILED, parçalar silinir; dosya kaydı/PUT/audit yok; tekrar denenemez", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(10_485_760);
      const started = await init(app.customer, app.requirementIds[0]!, file);
      if (!started.ok) throw new Error(started.code);
      const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
      for (let index = 0; index < 3; index += 1) await putChunk(app.customer, ref, file, index);
      expect(await finalize(deps(), app.customer, ref, newChunkKey())).toMatchObject({
        ok: false,
        code: "TRANSFER_MISMATCH",
      });
      expect(await sessionRow(started.sessionId)).toMatchObject({
        state: "FAILED",
        result_code: "TRANSFER_MISMATCH",
        filename: null,
        file_id: null,
      });
      expect(await chunkCount(started.sessionId)).toBe(0);
      // Doğru anahtarla sonradan deneme de sonuç vermez (staging silindi).
      expect(await finalize(deps(), app.customer, ref)).toMatchObject({
        ok: false,
        code: "TRANSFER_MISMATCH",
      });
      expect(puts()).toBe(0);
      expect(await uploadAudits(app.applicationId)).toBe(0);
      const rows = await owner.query(
        "SELECT 1 FROM application_document_files WHERE application_id = $1",
        [app.applicationId],
      );
      expect(rows.rowCount).toBe(0);
    });

    it.each([
      ["nonce", () => 0],
      ["şifreli metin", (body: Buffer) => 12 + Math.floor(body.length / 2)],
      ["etiket", (body: Buffer) => body.length - 1],
    ])(
      "değiştirilmiş %s: kayıt kabul edilir (sunucu anahtarı bilmez) ama tamamlama doğrulanmış şifre çözmede düşer",
      async (_label, offsetOf) => {
        const app = await seed(1);
        const file = validPdfOfSize(5_000_000);
        const started = await init(staff(), app.requirementIds[0]!, file);
        if (!started.ok) throw new Error(started.code);
        const ref = { requirementId: app.requirementIds[0]!, sessionId: started.sessionId };
        const tampered = Buffer.from(sealedBody(ref, file, 1));
        const offset = offsetOf(tampered);
        tampered[offset] = tampered[offset]! ^ 0x01;
        expect(await putChunk(staff(), ref, file, 0)).toMatchObject({ ok: true });
        expect(await putChunk(staff(), ref, file, 1, tampered)).toMatchObject({ ok: true });
        expect(await finalize(deps(), staff(), ref)).toMatchObject({
          ok: false,
          code: "TRANSFER_MISMATCH",
        });
        expect(await chunkCount(started.sessionId)).toBe(0);
        expect(puts()).toBe(0);
      },
    );

    it("yanlış bağlam (AAD): yer değiştirilmiş parça sırası, başka oturumun parçası, başka boyutla şifrelenmiş parça", async () => {
      const app = await seed(3);
      const file = validPdfOfSize(10_485_760);
      // 1) Sıra değişimi: 0 ve 1 aynı uzunlukta → yalnızca AAD (indeks) yakalar.
      const swapped = await init(staff(), app.requirementIds[0]!, file);
      if (!swapped.ok) throw new Error(swapped.code);
      const swapRef = { requirementId: app.requirementIds[0]!, sessionId: swapped.sessionId };
      expect(await putChunk(staff(), swapRef, file, 0, sealedBody(swapRef, file, 1))).toMatchObject(
        { ok: true },
      );
      expect(await putChunk(staff(), swapRef, file, 1, sealedBody(swapRef, file, 0))).toMatchObject(
        { ok: true },
      );
      await putChunk(staff(), swapRef, file, 2);
      expect(await finalize(deps(), staff(), swapRef)).toMatchObject({ code: "TRANSFER_MISMATCH" });

      // 2) Aynı anahtarla bile başka oturumun parçası (AAD oturum kimliği) çözülemez.
      const source = await init(app.customer, app.requirementIds[1]!, file);
      const target = await init(staff(), app.requirementIds[2]!, file);
      if (!source.ok || !target.ok) throw new Error("başlatılamadı");
      const sourceRef = { requirementId: app.requirementIds[1]!, sessionId: source.sessionId };
      const targetRef = { requirementId: app.requirementIds[2]!, sessionId: target.sessionId };
      keys.set(target.sessionId, keyOf(sourceRef));
      await putChunk(staff(), targetRef, file, 0, sealedBody(sourceRef, file, 0));
      await putChunk(staff(), targetRef, file, 1);
      await putChunk(staff(), targetRef, file, 2);
      expect(await finalize(deps(), staff(), targetRef)).toMatchObject({
        code: "TRANSFER_MISMATCH",
      });

      // 3) Başka beyan edilen boyutla şifrelenmiş (aynı uzunlukta) parça.
      const sized = await init(app.customer, app.requirementIds[1]!, file);
      if (!sized.ok) throw new Error(sized.code);
      const sizedRef = { requirementId: app.requirementIds[1]!, sessionId: sized.sessionId };
      const wrongContext = sealChunk(
        keyOf(sizedRef),
        validPdfOfSize(10_485_000),
        sized.sessionId,
        0,
        {
          plain: file.subarray(0, 3_999_972),
        },
      );
      await putChunk(app.customer, sizedRef, file, 0, wrongContext);
      await putChunk(app.customer, sizedRef, file, 1);
      await putChunk(app.customer, sizedRef, file, 2);
      expect(await finalize(deps(), app.customer, sizedRef)).toMatchObject({
        code: "TRANSFER_MISMATCH",
      });
      expect(puts()).toBe(0);
    });

    it("anahtar kaybı (sekme kapandı): oturum tamamlanamaz; iptal veya yeni yükleme staging'i siler; aynı dosya yeni anahtarla yüklenir", async () => {
      const app = await seed(1);
      const file = validPdfOfSize(8_500_000);
      const lost = await init(app.customer, app.requirementIds[0]!, file);
      if (!lost.ok) throw new Error(lost.code);
      const lostRef = { requirementId: app.requirementIds[0]!, sessionId: lost.sessionId };
      for (let index = 0; index < 3; index += 1) await putChunk(app.customer, lostRef, file, index);
      keys.delete(lost.sessionId);
      // Yeni seçim: aynı aktör + başvuru → eski açık oturum SUPERSEDED, parçaları silinir.
      const again = await uploadChunked(app.customer, app.requirementIds[0]!, file);
      expect(again.finalized?.ok).toBe(true);
      expect(await sessionRow(lost.sessionId)).toMatchObject({
        state: "CANCELLED",
        result_code: "SUPERSEDED",
      });
      expect(await chunkCount(lost.sessionId)).toBe(0);
      if (again.finalized?.ok) {
        expect(Buffer.from(await storedBytes(again.finalized.fileId)).equals(file)).toBe(true);
      }
      // Açık iptal de staging'i siler.
      const other = await seed(1);
      const staffSession = await init(staff(), other.requirementIds[0]!, file);
      if (!staffSession.ok) throw new Error(staffSession.code);
      const staffRef = {
        requirementId: other.requirementIds[0]!,
        sessionId: staffSession.sessionId,
      };
      await putChunk(staff(), staffRef, file, 0);
      expect(await cancelUploadSession(db, staff(), staffRef)).toMatchObject({
        ok: true,
        state: "CANCELLED",
      });
      expect(await chunkCount(staffSession.sessionId)).toBe(0);
      expect(puts()).toBe(1);
    });
  });

  // ------------------------------------------------------------------ M. Ölçümler

  describe("M — ölçüm (yerel, izole; Vercel ölçümü DEĞİLDİR)", () => {
    it.each([
      ["2 MiB", 2 * 1024 * 1024],
      ["4 MiB", 4 * 1024 * 1024],
      ["5 MiB", 5 * 1024 * 1024],
      ["8 MiB", 8 * 1024 * 1024],
      ["10 MiB", 10 * 1024 * 1024],
    ])("%s", async (label, size) => {
      const app = await seed(1);
      const file = validPdfOfSize(size);
      const requirementId = app.requirementIds[0]!;
      let peak = 0;
      const base = process.memoryUsage();
      const sampler = setInterval(() => {
        const now = process.memoryUsage();
        peak = Math.max(peak, now.rss - base.rss);
      }, 2);
      const startedAt = performance.now();
      let requests = 0;
      let maxBody = 0;
      let stagingPeak = 0;
      let fileId: string;
      if (size <= 4_000_000) {
        requests = 1;
        maxBody = size;
        const result = await uploadDocumentFile(deps(), app.customer, {
          requirementId,
          expectedVersion: await version(requirementId),
          filename: "olcum.pdf",
          bytes: file,
        });
        if (!result.ok) throw new Error(result.code);
        fileId = result.fileId;
      } else {
        const started = await init(app.customer, requirementId, file);
        if (!started.ok) throw new Error(started.code);
        requests += 1;
        const ref = { requirementId, sessionId: started.sessionId };
        for (const slice of chunkLayout(size)!) {
          await putChunk(app.customer, ref, file, slice.index);
          requests += 1;
          maxBody = Math.max(maxBody, sealedChunkSize(slice.size));
        }
        stagingPeak = Number(
          (await one<{ total: string }>(
            "SELECT coalesce(sum(octet_length(content) + octet_length(nonce)), 0)::text AS total FROM upload_session_chunks",
          ))!.total,
        );
        const result = await finalize(deps(), app.customer, ref);
        requests += 1;
        if (!result.ok) throw new Error(result.code);
        fileId = result.fileId;
        expect(await chunkCount(started.sessionId)).toBe(0);
      }
      const durationMs = Math.round(performance.now() - startedAt);
      clearInterval(sampler);
      const ops = metered.calls.map((call) => call.op);
      const sameHash = sha(await storedBytes(fileId)) === sha(file);
      expect(sameHash).toBe(true);
      expect(maxBody).toBeLessThanOrEqual(4_000_000);
      expect(ops.filter((op) => op === "put")).toHaveLength(1);
      console.log(
        `[measure] ${JSON.stringify({
          label,
          size,
          requests,
          maxBody,
          stagingPeak,
          puts: ops.filter((op) => op === "put").length,
          gets: ops.filter((op) => op === "get").length,
          heads: ops.filter((op) => op === "head").length,
          peakRssDeltaMiB: Math.round((peak / 1024 / 1024) * 10) / 10,
          durationMs,
          sha256Match: sameHash,
        })}`,
      );
    });
  });
});
