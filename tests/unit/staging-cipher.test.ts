import { describe, expect, it } from "vitest";

import { UPLOAD_CHUNK_BYTES } from "@/config/constants";
import {
  finalizeBody,
  newChunkKey,
  sealChunk,
} from "@/features/documents/components/chunk-encryption";
import {
  chunkAssociatedData,
  chunkLayout,
  sealedChunkSize,
} from "@/features/documents/domain/chunk-layout";
import { decodeChunkKey, openChunk } from "@/features/documents/staging-cipher";

/**
 * D-153 — tarayıcı istemcisinin GERÇEK şifreleme kodu (Web Crypto; Node 24'te aynı API) ile sunucunun
 * şifre çözme kodu (node:crypto) birlikte çalışır; her kurcalama doğrulanmış şifre çözmede düşer.
 */
describe("şifreli staging parçası (AES-256-GCM)", () => {
  const sessionId = "0b7c2f7e-5d1a-4c3e-9f6b-2a8d4e1c7b90";
  const declaredSizeBytes = 10_485_760;
  const layout = chunkLayout(declaredSizeBytes)!;
  const context = (chunkIndex: number) => ({
    sessionId,
    chunkIndex,
    chunkCount: layout.length,
    chunkSize: layout[chunkIndex]!.size,
    declaredSizeBytes,
  });
  const plainOf = (index: number) => {
    const plain = new Uint8Array(layout[index]!.size);
    for (let i = 0; i < plain.length; i += 65_536) {
      crypto.getRandomValues(plain.subarray(i, Math.min(plain.length, i + 65_536)));
    }
    return plain;
  };

  async function sealed(index = 2) {
    const key = await newChunkKey();
    const plain = plainOf(index);
    const body = await sealChunk(key, plain, chunkAssociatedData(context(index)));
    const parsed = JSON.parse(await finalizeBody(key)) as { key: string };
    return { key: decodeChunkKey(parsed.key)!, encodedKey: parsed.key, plain, body };
  }
  const open = (key: Buffer, body: Uint8Array, index = 2) =>
    openChunk(key, body.subarray(0, 12), body.subarray(12), context(index));

  it("tarayıcı şifrelemesi sunucuda birebir çözülür; gövde = nonce + şifreli metin + etiket", async () => {
    const { key, encodedKey, plain, body } = await sealed(0);
    expect(body.byteLength).toBe(sealedChunkSize(plain.byteLength));
    expect(body.byteLength).toBeLessThanOrEqual(UPLOAD_CHUNK_BYTES);
    expect(encodedKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(key.byteLength).toBe(32);
    const opened = open(key, body, 0);
    expect(opened && Buffer.from(opened).equals(Buffer.from(plain))).toBe(true);
    // Şifreli metin düz metnin hiçbir 32 baytlık penceresini içermez (örnekleme).
    const haystack = Buffer.from(body);
    for (let offset = 0; offset < plain.length - 32; offset += 499_999) {
      expect(haystack.indexOf(Buffer.from(plain.subarray(offset, offset + 32)))).toBe(-1);
    }
  });

  it("her parça için yeni nonce: aynı düz metin iki kez farklı gövde üretir", async () => {
    const key = await newChunkKey();
    const plain = plainOf(2);
    const aad = chunkAssociatedData(context(2));
    const [a, b] = [await sealChunk(key, plain, aad), await sealChunk(key, plain, aad)];
    expect(Buffer.from(a.subarray(0, 12)).equals(Buffer.from(b.subarray(0, 12)))).toBe(false);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
  });

  it("yanlış anahtar, değiştirilmiş şifreli metin/etiket/nonce, yanlış bağlam ve kesik gövde → çözülemez", async () => {
    const { key, body } = await sealed(2);
    const flip = (offset: number) => {
      const copy = new Uint8Array(body);
      copy[offset] = copy[offset]! ^ 0x01;
      return copy;
    };
    const wrongKey = Buffer.from(key);
    wrongKey[0] = wrongKey[0]! ^ 0x01;
    expect(open(wrongKey, body)).toBeNull();
    expect(open(key, flip(0))).toBeNull(); // nonce
    expect(open(key, flip(12 + 1_000))).toBeNull(); // şifreli metin
    expect(open(key, flip(body.byteLength - 1))).toBeNull(); // etiket
    expect(open(key, body.subarray(0, body.byteLength - 1))).toBeNull(); // kesik
    const other = { ...context(2) };
    for (const variant of [
      { ...other, sessionId: "1b7c2f7e-5d1a-4c3e-9f6b-2a8d4e1c7b90" },
      { ...other, chunkIndex: 1 },
      { ...other, declaredSizeBytes: declaredSizeBytes - 1 },
    ]) {
      expect(openChunk(key, body.subarray(0, 12), body.subarray(12), variant)).toBeNull();
    }
  });

  it("anahtar biçimi sıkı: yalnızca 43 karakter base64url (256 bit)", () => {
    for (const bad of ["", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}=`, "+".repeat(43)]) {
      expect(decodeChunkKey(bad)).toBeNull();
    }
    expect(decodeChunkKey("A".repeat(43))?.byteLength).toBe(32);
  });
});
