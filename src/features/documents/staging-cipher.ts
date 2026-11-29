import "server-only";

import { createDecipheriv } from "node:crypto";

import {
  UPLOAD_CHUNK_KEY_BYTES,
  UPLOAD_CHUNK_NONCE_BYTES,
  UPLOAD_CHUNK_TAG_BYTES,
} from "@/config/constants";

import { chunkAssociatedData, type ChunkContext } from "./domain/chunk-layout";

/**
 * Şifreli geçici staging (D-153) — sunucu tarafı şifre ÇÖZME. Şifreleme yalnızca tarayıcıda (Web Crypto)
 * yapılır; sunucu düz metin parçayı hiçbir zaman veritabanına yazmaz. Anahtar (oturum başına 256 bit,
 * istemcide üretilir) yalnızca tamamlama isteğinin gövdesinde gelir, bellekte kullanılır ve hiçbir yere
 * yazılmaz/loglanmaz. Doğrulama hatası ayrıntı vermez (hangi kontrolün düştüğü açıklanmaz).
 *
 * Kapsam: bu yalnızca staging verisini (Neon tablo/WAL/geçmiş penceresi) korur; çalışan uygulamanın ele
 * geçirilmesine karşı mutlak koruma DEĞİLDİR (tamamlama anında anahtar ve düz metin süreç belleğindedir).
 */

/** base64url (dolgusuz) 256 bit anahtar → bayt; biçim/uzunluk hatalıysa `null`. */
export function decodeChunkKey(encoded: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(encoded)) return null;
  const key = Buffer.from(encoded, "base64url");
  return key.byteLength === UPLOAD_CHUNK_KEY_BYTES ? key : null;
}

/**
 * Tek parçayı doğrulayarak çözer (AES-256-GCM, 128 bit etiket, AAD = oturum/indeks/boyut bağlamı).
 * Yanlış anahtar, değiştirilmiş şifreli metin/etiket/nonce veya farklı bağlam → `null`.
 */
export function openChunk(
  key: Buffer,
  nonce: Uint8Array,
  sealed: Uint8Array,
  context: ChunkContext,
): Buffer | null {
  if (
    key.byteLength !== UPLOAD_CHUNK_KEY_BYTES ||
    nonce.byteLength !== UPLOAD_CHUNK_NONCE_BYTES ||
    sealed.byteLength !== context.chunkSize + UPLOAD_CHUNK_TAG_BYTES
  ) {
    return null;
  }
  const tagOffset = sealed.byteLength - UPLOAD_CHUNK_TAG_BYTES;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, nonce, {
      authTagLength: UPLOAD_CHUNK_TAG_BYTES,
    });
    decipher.setAAD(Buffer.from(chunkAssociatedData(context), "utf8"));
    decipher.setAuthTag(sealed.subarray(tagOffset));
    const plain = Buffer.concat([decipher.update(sealed.subarray(0, tagOffset)), decipher.final()]);
    return plain.byteLength === context.chunkSize ? plain : null;
  } catch {
    return null;
  }
}
