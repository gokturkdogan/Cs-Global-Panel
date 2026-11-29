import { createCipheriv, randomBytes } from "node:crypto";

import { chunkAssociatedData, chunkLayout } from "@/features/documents/domain/chunk-layout";

/**
 * Testlerde tarayıcı istemcisinin (upload-queue.tsx, Web Crypto) parça şifrelemesinin Node eşdeğeri (D-153):
 * gövde = nonce (12) ‖ AES-256-GCM şifreli metin ‖ etiket (16), AAD = `chunkAssociatedData`. Yalnızca
 * sentetik test verisi; anahtarlar test sürecinin belleğinde kalır.
 */

export const newChunkKey = () => randomBytes(32);

export const encodeChunkKey = (key: Uint8Array) => Buffer.from(key).toString("base64url");

export function sealChunk(
  key: Uint8Array,
  file: Uint8Array,
  sessionId: string,
  index: number,
  options: { readonly nonce?: Uint8Array; readonly plain?: Uint8Array } = {},
): Buffer {
  const layout = chunkLayout(file.byteLength)!;
  const slice = layout[index]!;
  const plain = options.plain ?? file.subarray(slice.offset, slice.offset + slice.size);
  const nonce = options.nonce ?? randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
  cipher.setAAD(
    Buffer.from(
      chunkAssociatedData({
        sessionId,
        chunkIndex: index,
        chunkCount: layout.length,
        chunkSize: plain.byteLength,
        declaredSizeBytes: file.byteLength,
      }),
      "utf8",
    ),
  );
  return Buffer.concat([nonce, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
}
