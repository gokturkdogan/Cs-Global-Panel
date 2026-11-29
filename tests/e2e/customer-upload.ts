import { createHash } from "node:crypto";

import type { APIRequestContext, Browser } from "@playwright/test";
import type pg from "pg";

import { encodeChunkKey, newChunkKey, sealChunk } from "../support/chunk-cipher";
import { acquireStagingSlot } from "../support/staging-slots";
import { openCustomerLink } from "./customer-link";
import { expect } from "./fixtures";

/**
 * Sentetik PDF yüklemesi MÜŞTERİ yolundan (ayrı tarayıcı bağlamı, `/b/<token>` → oturum bağlamı). Yükleme
 * rate limit'i aktör başınadır: personel hesabı tüm E2E paketinde ortak olduğundan (iki hesap modeli)
 * görüntüleyici testleri personel kotasını tüketmez; her tohum başvurusunun kendi token anahtarı vardır.
 * Uygulamadaki sınır gevşetilmez.
 */
export async function uploadAsCustomer(
  browser: Browser,
  db: pg.Client,
  baseURL: string,
  token: string,
  requirementId: string,
  bytes: Buffer,
): Promise<string> {
  const { version } = (
    await db.query<{ version: number }>(
      "SELECT version FROM application_document_requirements WHERE id = $1",
      [requirementId],
    )
  ).rows[0]!;
  const customer = await browser.newContext({ baseURL });
  try {
    const page = await customer.newPage();
    await openCustomerLink(page, token);
    await expect(page).toHaveURL(/\/portal\//);
    const context = new URL(page.url()).pathname.split("/portal/")[1]!;
    return await uploadBytes(
      db,
      customer.request,
      baseURL,
      `/api/portal/${context}/documents/${requirementId}`,
      version,
      bytes,
    );
  } finally {
    await customer.close();
  }
}

/**
 * PHASE 12.2: uygulamanın istemcisiyle aynı protokol — ≤ 4 000 000 bayt tek istek (`/file`), daha büyük
 * dosya parçalı (`/uploads` → sıralı şifreli parçalar → `{ key }` ile tamamlama; D-153). Hiçbir istek
 * 4 000 000 bayttan uzun gövde taşımaz (sunucu da reddeder).
 */
export async function uploadBytes(
  db: pg.ClientBase,
  request: APIRequestContext,
  origin: string,
  documentEndpoint: string,
  expectedVersion: number,
  bytes: Buffer,
): Promise<string> {
  if (bytes.length <= 4_000_000) {
    const response = await request.post(
      `${documentEndpoint}/file?expectedVersion=${expectedVersion}`,
      {
        data: bytes,
        headers: { "content-type": "application/pdf", "x-upload-filename": "sentetik.pdf", origin },
        timeout: 60_000,
      },
    );
    expect(response.status(), await response.text()).toBe(200);
    return ((await response.json()) as { fileId: string }).fileId;
  }
  // Global staging bütçesi paralel worker'larda ortak → test semaforu (tests/support/staging-slots.ts).
  const release = await acquireStagingSlot(db);
  try {
    return await uploadChunked(request, origin, documentEndpoint, expectedVersion, bytes);
  } finally {
    await release();
  }
}

async function uploadChunked(
  request: APIRequestContext,
  origin: string,
  documentEndpoint: string,
  expectedVersion: number,
  bytes: Buffer,
): Promise<string> {
  const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");
  const init = await request.post(`${documentEndpoint}/uploads`, {
    data: {
      expectedVersion,
      sizeBytes: bytes.length,
      sha256: sha(bytes),
      filename: "sentetik.pdf",
    },
    headers: { origin },
  });
  expect(init.status(), await init.text()).toBe(201);
  const { sessionId, chunkCount } = (await init.json()) as {
    sessionId: string;
    chunkCount: number;
  };
  const key = newChunkKey();
  for (let index = 0; index < chunkCount; index += 1) {
    const chunk = sealChunk(key, bytes, sessionId, index);
    const response = await request.put(`${documentEndpoint}/uploads/${sessionId}/chunks/${index}`, {
      data: chunk,
      headers: {
        "content-type": "application/octet-stream",
        "x-chunk-sha256": sha(chunk),
        origin,
      },
      timeout: 60_000,
    });
    expect(response.status(), await response.text()).toBe(200);
  }
  const finalized = await request.post(`${documentEndpoint}/uploads/${sessionId}/finalize`, {
    data: { key: encodeChunkKey(key) },
    headers: { origin },
    timeout: 120_000,
  });
  expect(finalized.status(), await finalized.text()).toBe(200);
  return ((await finalized.json()) as { fileId: string }).fileId;
}
