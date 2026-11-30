import { createHash } from "node:crypto";

import { encodeChunkKey, newChunkKey, sealChunk } from "../support/chunk-cipher";

import type { Locator, Page } from "@playwright/test";

import { validPdfOfSize } from "../support/pdf-fixtures";
import { acquireStagingSlot } from "../support/staging-slots";
import { isIsolatedTestDatabase, ISOLATION_SKIP_REASON } from "../support/isolation";
import { seedApplication } from "../support/portal-seed";
import { openCustomerLink } from "./customer-link";
import { expect, sessionsAvailable, test } from "./fixtures";

/**
 * PHASE 12.2 — serverless uyumlu yükleme (D-152…D-156), müşteri paneli (mobil projeler dahil). YALNIZCA
 * izole veritabanı + geçici yerel private depolama (gerçek B2 yok); sentetik PDF'ler. Gövde boyutları
 * tarayıcının gönderdiği isteklerden ölçülür (yerel sunucu — Vercel ölçümü değildir).
 */
const isolated = isIsolatedTestDatabase();
const MAX_BODY = 4_000_000;

const pdf = (name: string, bytes: Buffer) => ({ name, mimeType: "application/pdf", buffer: bytes });
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

async function choose(card: Locator, file: ReturnType<typeof pdf>) {
  await expect(async () => {
    await card.getByTestId("pdf-upload-input").setInputFiles(file);
    await expect(card.getByTestId("pdf-upload-status")).not.toBeEmpty({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

type UploadRecord = {
  readonly method: string;
  readonly kind: string;
  readonly bytes: number;
  /** Parça gövdesi `%PDF-` ile başlıyor mu (düz metin göstergesi; şifreli gövdede `false`). */
  pdfMagic?: boolean;
  /** Tamamlama gövdesi yalnızca `{ key }` biçiminde mi (anahtarın kendisi kaydedilmez). */
  keyOnlyBody?: boolean;
};

/**
 * Yükleme isteklerini SAYFA İÇİNDE kaydeder (XHR düzeyi): yöntem, yol türü, tarayıcının gönderdiği gövde
 * uzunluğu ve aynı anda uçuştaki en fazla yükleme isteği. Playwright ağ olayları Blob gövde boyutunu
 * vermez ve gecikmeli geldiği için eşzamanlılık ölçümünde kullanılmaz. Uygulamaya test kodu eklenmez.
 * D-153: parça gövdesinin düz metin PDF imzası taşıyıp taşımadığı ve tamamlama gövdesinin biçimi de
 * kaydedilir (anahtar değeri kaydedilmez).
 */
async function recordUploads(page: Page) {
  await page.addInitScript(() => {
    const state = { records: [] as UploadRecord[], inflight: 0, maxInflight: 0 };
    (window as unknown as { __uploadRecord: typeof state }).__uploadRecord = state;
    const pattern = /\/api\/portal\/[^/]+\/documents\/[^/]+\/(file|uploads)/;
    const meta = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
    const open = XMLHttpRequest.prototype.open;
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (
      this: XMLHttpRequest,
      ...args: [method: string, url: string | URL, ...rest: unknown[]]
    ) {
      const url = String(args[1]);
      if (pattern.test(url)) {
        meta.set(this, { method: args[0], url });
        // Uygulamanın onload işleyicisinden ÖNCE kaydedilir → sonraki istek başlamadan sayaç düşer.
        const done = () => {
          state.inflight -= 1;
        };
        for (const type of ["load", "error", "abort", "timeout"]) {
          this.addEventListener(type, done, { once: true });
        }
      }
      return (open as (...rest: unknown[]) => void).apply(this, args);
    };
    XMLHttpRequest.prototype.send = function (
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ) {
      const info = meta.get(this);
      if (info) {
        const path = new URL(info.url, location.href).pathname;
        const kind = path.endsWith("/file")
          ? "single"
          : path.includes("/chunks/")
            ? "chunk"
            : path.endsWith("/finalize")
              ? "finalize"
              : path.endsWith("/uploads")
                ? "init"
                : "session";
        const bytes =
          body instanceof Blob
            ? body.size
            : typeof body === "string"
              ? new TextEncoder().encode(body).length
              : 0;
        const entry: UploadRecord = { method: info.method, kind, bytes };
        if (kind === "chunk" && body instanceof Blob) {
          void body
            .slice(0, 5)
            .arrayBuffer()
            .then((head) => {
              entry.pdfMagic = String.fromCharCode(...new Uint8Array(head)) === "%PDF-";
            });
        }
        if (kind === "finalize") {
          entry.keyOnlyBody =
            typeof body === "string" && /^\{"key":"[A-Za-z0-9_-]{43}"\}$/.test(body);
        }
        state.records.push(entry);
        state.inflight += 1;
        state.maxInflight = Math.max(state.maxInflight, state.inflight);
      }
      return send.call(this, body);
    };
  });
  const read = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            __uploadRecord: { records: UploadRecord[]; maxInflight: number };
          }
        ).__uploadRecord,
    );
  return read;
}

test.describe("parçalı yükleme (izole veritabanı)", () => {
  test.skip(!isolated || !sessionsAvailable, ISOLATION_SKIP_REASON);

  // Global staging bütçesi tüm paralel projelerde ortaktır → her test 3 yuvalı test semaforundan bir yuva
  // alır (tests/support/staging-slots.ts). Süre sınırı yuva beklemesini kapsar (tek test ≈ 2–6 sn).
  test.describe.configure({ timeout: 120_000 });
  let userId: string;
  test.beforeEach(async ({ runtimeDb }) => {
    await acquireStagingSlot(runtimeDb);
    userId = (await runtimeDb.query<{ id: string }>("SELECT id FROM users ORDER BY role LIMIT 1"))
      .rows[0]!.id;
  });

  test("10 MiB PDF: sıralı parçalar (≤ 4 000 000 bayt gövde), gerçek ilerleme, 'Yükleme tamamlandı' yalnızca kayıttan sonra; SHA-256 birebir", async ({
    page,
    runtimeDb,
  }) => {
    const app = await seedApplication(runtimeDb, userId, { documents: [{ title: "Pasaport" }] });
    const readUploads = await recordUploads(page);
    await openCustomerLink(page, app.token);
    const card = page.getByTestId("portal-document").first();
    const status = card.getByTestId("pdf-upload-status");
    const texts: string[] = [];
    const observer = setInterval(() => {
      void status
        .textContent()
        .then((text) => text && texts.push(text))
        .catch(() => undefined);
    }, 20);
    const file = validPdfOfSize(10 * 1024 * 1024);
    const cookiesBefore = (await page.context().cookies()).map((cookie) => cookie.name).sort();
    await choose(card, pdf("buyuk-pasaport.pdf", file));
    await expect(card.getByTestId("portal-active-file")).toContainText("buyuk-pasaport.pdf", {
      timeout: 60_000,
    });
    clearInterval(observer);
    expect((await page.context().cookies()).map((cookie) => cookie.name).sort()).toEqual(
      cookiesBefore,
    );
    expect(texts.join("|")).toMatch(/Yükleniyor — %\d+/);
    const record = await readUploads();
    expect(record.records.map((entry) => entry.kind)).toEqual([
      "init",
      "chunk",
      "chunk",
      "chunk",
      "finalize",
    ]);
    // Tarayıcının gerçekten gönderdiği gövdeler (tüm projelerde ölçülür).
    expect(
      record.records.filter((entry) => entry.kind === "chunk").map((entry) => entry.bytes),
    ).toEqual([4_000_000, 4_000_000, 2_485_844]);
    for (const entry of record.records) expect(entry.bytes).toBeLessThanOrEqual(MAX_BODY);
    // D-153: tarayıcı yalnızca şifreli parça gönderir; anahtar yalnızca tamamlama gövdesinde gider ve
    // tarayıcı depolamasına/cookie'ye yazılmaz.
    expect(
      record.records.filter((entry) => entry.kind === "chunk").map((entry) => entry.pdfMagic),
    ).toEqual([false, false, false]);
    expect(
      record.records.filter((entry) => entry.kind === "finalize").map((entry) => entry.keyOnlyBody),
    ).toEqual([true]);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
    expect(record.maxInflight).toBe(1);
    const row = await runtimeDb.query<{ size_bytes: number; sha256: string }>(
      "SELECT size_bytes, sha256 FROM application_document_files WHERE application_id = $1 AND status = 'ACTIVE'",
      [app.applicationId],
    );
    expect(row.rows).toEqual([{ size_bytes: file.length, sha256: sha(file) }]);
    const staged = await runtimeDb.query(
      "SELECT 1 FROM upload_session_chunks c JOIN upload_sessions s ON s.id = c.session_id WHERE s.application_id = $1",
      [app.applicationId],
    );
    expect(staged.rowCount).toBe(0);
  });

  test("çoklu dosya: kuyruk sıralı yükler (aynı anda tek istek), '3 / 3 dosya yüklendi'", async ({
    page,
    runtimeDb,
  }) => {
    const app = await seedApplication(runtimeDb, userId, {
      documents: [{ title: "Pasaport" }, { title: "Banka Dökümü" }, { title: "Fotoğraf" }],
    });
    const readUploads = await recordUploads(page);
    await openCustomerLink(page, app.token);
    const cards = page.getByTestId("portal-document");
    await choose(cards.nth(0), pdf("a.pdf", validPdfOfSize(5 * 1024 * 1024)));
    await choose(cards.nth(1), pdf("b.pdf", validPdfOfSize(300_000)));
    await choose(cards.nth(2), pdf("c.pdf", validPdfOfSize(6_000_000)));
    await expect(page.getByTestId("upload-queue-summary")).toHaveText("3 / 3 dosya yüklendi", {
      timeout: 90_000,
    });
    const record = await readUploads();
    expect(record.maxInflight).toBe(1);
    expect(record.records.filter((entry) => entry.kind === "single")).toHaveLength(1);
    expect(record.records.filter((entry) => entry.kind === "finalize")).toHaveLength(2);
    for (const entry of record.records) expect(entry.bytes).toBeLessThanOrEqual(MAX_BODY);
    const active = await runtimeDb.query(
      "SELECT 1 FROM application_document_files WHERE application_id = $1 AND status = 'ACTIVE'",
      [app.applicationId],
    );
    expect(active.rowCount).toBe(3);
  });

  test("bekleyen dosya iptal edilir ('Yükleme iptal edildi'); önceki yükleme etkilenmez", async ({
    page,
    runtimeDb,
  }) => {
    const app = await seedApplication(runtimeDb, userId, {
      documents: [{ title: "Pasaport" }, { title: "Banka Dökümü" }],
    });
    await openCustomerLink(page, app.token);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    // İlk dosyanın tamamlama isteği bekletilir → ikinci dosya kuyrukta kalır (deterministik).
    await page.route("**/uploads/*/finalize", async (route) => {
      await held;
      await route.continue();
    });
    const cards = page.getByTestId("portal-document");
    await choose(cards.nth(0), pdf("a.pdf", validPdfOfSize(5_000_000)));
    await choose(cards.nth(1), pdf("b.pdf", validPdfOfSize(200_000)));
    await expect(cards.nth(1).getByTestId("pdf-upload-status")).toContainText("Yükleme bekleniyor");
    // İlk dosya bekletilen tamamlamada ("Dosya doğrulanıyor") → düzen artık değişmez; tıklama kaymaz.
    await expect(cards.nth(0).getByTestId("pdf-upload-status")).toContainText(
      "Dosya doğrulanıyor",
      { timeout: 30_000 },
    );
    await cards.nth(1).getByRole("button", { name: "İptal Et" }).click();
    await expect(cards.nth(1).getByTestId("pdf-upload-status")).toContainText(
      "Yükleme iptal edildi",
    );
    release();
    await expect(cards.nth(0).getByTestId("portal-active-file")).toBeVisible({ timeout: 60_000 });
    await expect(cards.nth(1).getByRole("button", { name: "Tekrar Dene" })).toBeVisible();
    const files = await runtimeDb.query<{ requirement_id: string }>(
      "SELECT requirement_id FROM application_document_files WHERE application_id = $1",
      [app.applicationId],
    );
    expect(files.rowCount).toBe(1);
  });

  test("tamamlama yanıtı kaybolursa: 'Yükleme sonucu kontrol ediliyor', dosya yeniden yüklenmez, durum sorgusuyla tamamlanır", async ({
    page,
    runtimeDb,
  }) => {
    const app = await seedApplication(runtimeDb, userId, { documents: [{ title: "Pasaport" }] });
    const readUploads = await recordUploads(page);
    await openCustomerLink(page, app.token);
    // Sunucu isteği işler; tarayıcı yanıtı alamaz (ağ hatası).
    await page.route("**/uploads/*/finalize", async (route) => {
      await route.fetch();
      await route.abort("connectionreset");
    });
    const card = page.getByTestId("portal-document").first();
    await choose(card, pdf("kayip.pdf", validPdfOfSize(5_000_000)));
    await expect(card.getByTestId("pdf-upload-status")).toContainText(
      "Yükleme sonucu kontrol ediliyor. Lütfen aynı dosyayı tekrar yüklemeyiniz.",
      { timeout: 60_000 },
    );
    await expect(card.getByTestId("pdf-upload-status")).toContainText("Yükleme tamamlandı", {
      timeout: 30_000,
    });
    const record = await readUploads();
    expect(record.records.filter((entry) => entry.kind === "chunk")).toHaveLength(2);
    expect(record.records.filter((entry) => entry.kind === "finalize")).toHaveLength(1);
    expect(record.records.filter((entry) => entry.kind === "session").length).toBeGreaterThan(0);
    const active = await runtimeDb.query(
      "SELECT 1 FROM application_document_files WHERE application_id = $1 AND status = 'ACTIVE'",
      [app.applicationId],
    );
    expect(active.rowCount).toBe(1);
  });

  test("HTTP sözleşmesi: köken, oturum, kapsam, boyut, uzunluk, özet ve içerik türü her uç noktada denetlenir", async ({
    page,
    request,
    runtimeDb,
  }) => {
    test.skip(test.info().project.name !== "Desktop Chrome", "tarayıcıdan bağımsız API sözleşmesi");
    const a = await seedApplication(runtimeDb, userId, { documents: [{ title: "Pasaport" }] });
    const b = await seedApplication(runtimeDb, userId, { documents: [{ title: "Pasaport" }] });
    await openCustomerLink(page, a.token);
    const context = new URL(page.url()).pathname.split("/portal/")[1]!;
    const origin = new URL(page.url()).origin;
    const req = async (applicationId: string) =>
      (
        await runtimeDb.query<{ id: string; version: number }>(
          "SELECT id, version FROM application_document_requirements WHERE application_id = $1",
          [applicationId],
        )
      ).rows[0]!;
    const reqA = await req(a.applicationId);
    const reqB = await req(b.applicationId);
    const base = `/api/portal/${context}/documents/${reqA.id}`;
    const file = validPdfOfSize(5_000_000);
    const initBody = {
      expectedVersion: reqA.version,
      sizeBytes: file.length,
      sha256: sha(file),
      filename: "a.pdf",
    };
    const init = (
      data: unknown,
      headers: Record<string, string> = { origin },
      client = page.request,
    ) => client.post(`${base}/uploads`, { data, headers });

    // Tek istek yolu 4 000 000 bayttan büyük gövdeyi okumadan reddeder.
    const single = await page.request.post(`${base}/file?expectedVersion=${reqA.version}`, {
      data: validPdfOfSize(4_000_001),
      headers: { "content-type": "application/pdf", "x-upload-filename": "a.pdf", origin },
    });
    expect(single.status()).toBe(413);
    expect(((await single.json()) as { code: string }).code).toBe("CHUNKED_UPLOAD_REQUIRED");
    // Başlatma: köken, oturum, kapsam, boyut.
    expect((await init(initBody, { origin: "https://evil.example" })).status()).toBe(403);
    expect((await init(initBody, {})).status()).toBe(403);
    expect((await init(initBody, { origin }, request)).status()).toBe(401);
    expect(
      (
        await page.request.post(`/api/portal/${context}/documents/${reqB.id}/uploads`, {
          data: { ...initBody, expectedVersion: reqB.version },
          headers: { origin },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await page.request.post(`/api/documents/${reqA.id}/uploads`, {
          data: initBody,
          headers: { origin },
        })
      ).status(),
    ).toBe(401);
    const oversize = await init({ ...initBody, sizeBytes: 10_485_761 });
    expect(oversize.status()).toBe(413);
    expect(((await oversize.json()) as { message: string }).message).toBe(
      "Yüklemek istediğiniz PDF dosyası maksimum 10 MB boyutunda olabilir. Lütfen dosya boyutunu küçülterek tekrar deneyiniz.",
    );
    expect((await init({ ...initBody, sizeBytes: 4_000_000 })).status()).toBe(400);
    expect((await init({ ...initBody, extra: true })).status()).toBe(400);

    const opened = await init(initBody);
    expect(opened.status()).toBe(201);
    const { sessionId } = (await opened.json()) as { sessionId: string };
    const key = newChunkKey();
    const chunk0 = sealChunk(key, file, sessionId, 0);
    expect(chunk0.length).toBe(4_000_000);
    const put = (
      index: number,
      data: Buffer,
      headers: Record<string, string> = {},
      client = page.request,
    ) =>
      client.put(`${base}/uploads/${sessionId}/chunks/${index}`, {
        data,
        headers: {
          "content-type": "application/octet-stream",
          "x-chunk-sha256": sha(data),
          origin,
          ...headers,
        },
      });
    expect((await put(0, chunk0, { origin: "https://evil.example" })).status()).toBe(403);
    expect((await put(0, chunk0, {}, request)).status()).toBe(401);
    expect((await put(0, chunk0, { "content-type": "application/pdf" })).status()).toBe(415);
    expect((await put(0, chunk0.subarray(0, 1000))).status()).toBe(400);
    const corrupted = await put(0, chunk0, { "x-chunk-sha256": "0".repeat(64) });
    expect(corrupted.status()).toBe(400);
    expect(((await corrupted.json()) as { code: string }).code).toBe("CHECKSUM_MISMATCH");
    expect((await put(3, chunk0)).status()).toBe(400);
    expect((await put(0, chunk0)).status()).toBe(200);
    const again = await put(0, chunk0);
    expect(((await again.json()) as { duplicate?: boolean }).duplicate).toBe(true);
    // Tamamlama yalnızca `{ key }` gövdesiyle (anahtarsız/biçimsiz → 400); eksik parçayla reddedilir.
    const finalize = (data: unknown) =>
      page.request.post(`${base}/uploads/${sessionId}/finalize`, { data, headers: { origin } });
    expect(
      (
        await page.request.post(`${base}/uploads/${sessionId}/finalize`, { headers: { origin } })
      ).status(),
    ).toBe(400);
    expect((await finalize({ key: "kisa" })).status()).toBe(400);
    expect((await finalize({ key: encodeChunkKey(key), extra: 1 })).status()).toBe(400);
    const early = await finalize({ key: encodeChunkKey(key) });
    expect(early.status()).toBe(409);
    expect(await early.text()).not.toContain(encodeChunkKey(key));
    const status = await page.request.post(`${base}/uploads/${sessionId}`, { headers: { origin } });
    expect(await status.json()).toMatchObject({ ok: true, state: "OPEN", receivedChunks: [0] });
    expect(
      (
        await page.request.post(`${base}/uploads/${sessionId}`, {
          headers: { origin: "https://evil.example" },
        })
      ).status(),
    ).toBe(403);
    // İptal: parçalar silinir; sonraki parça reddedilir.
    expect(
      (await page.request.delete(`${base}/uploads/${sessionId}`, { headers: { origin } })).status(),
    ).toBe(200);
    expect((await put(1, sealChunk(key, file, sessionId, 1))).status()).toBe(409);
    const staged = await runtimeDb.query(
      "SELECT 1 FROM upload_session_chunks WHERE session_id = $1",
      [sessionId],
    );
    expect(staged.rowCount).toBe(0);
  });
});
