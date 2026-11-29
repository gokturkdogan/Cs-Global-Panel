import { UPLOAD_CHUNK_NONCE_BYTES, UPLOAD_CHUNK_TAG_BYTES } from "@/config/constants";

/**
 * Tarayıcı tarafı parça şifrelemesi (D-153) — yalnızca yerleşik Web Crypto API (bağımlılık yok).
 * - Dosya başına geçici AES-256-GCM anahtarı (`generateKey`); yalnızca bellekte tutulur, localStorage/
 *   sessionStorage/cookie/URL'ye yazılmaz. Dışa aktarım yalnızca tamamlama isteğinin gövdesi içindir.
 * - Parça başına kriptografik rastgele 96 bit nonce; gövde = nonce ‖ şifreli metin ‖ 128 bit etiket.
 * - AAD = `chunkAssociatedData` (oturum/indeks/parça sayısı/boyutlar).
 * JavaScript'te fiziksel bellek temizliği garanti edilemez; yalnızca referanslar bırakılır ve dışa aktarılan
 * ham anahtar tamponu sıfırlanır (en iyi çaba).
 */

export const newChunkKey = () =>
  crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);

export async function sealChunk(
  key: CryptoKey,
  plain: BufferSource,
  additionalData: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = crypto.getRandomValues(new Uint8Array(UPLOAD_CHUNK_NONCE_BYTES));
  const sealed = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: nonce,
      additionalData: new TextEncoder().encode(additionalData),
      tagLength: UPLOAD_CHUNK_TAG_BYTES * 8,
    },
    key,
    plain,
  );
  const body = new Uint8Array(nonce.byteLength + sealed.byteLength);
  body.set(nonce, 0);
  body.set(new Uint8Array(sealed), nonce.byteLength);
  return body;
}

/** Tamamlama gövdesi `{ key }` (base64url, dolgusuz). Dışa aktarılan ham bayt hemen sıfırlanır. */
export async function finalizeBody(key: CryptoKey): Promise<string> {
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);
  raw.fill(0);
  const encoded = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return JSON.stringify({ key: encoded });
}
