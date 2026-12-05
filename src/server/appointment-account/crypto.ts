import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  type CipherGCMTypes,
} from "node:crypto";

/**
 * Randevu hesabı gizli alanları (şifre + güvenlik sorusu cevapları) için AES-256-GCM (D-178). Yalnızca
 * Node.js `crypto`. Anahtar ayrı bir env değişkeni gerektirmez: mevcut `ACCESS_TOKEN_ENCRYPTION_KEYS`
 * anahtarından HKDF-SHA256 ile amaca özgü (`info` ayrımı) türetilir — token şifrelemesiyle aynı anahtar
 * doğrudan kullanılmaz; rotasyon aynı `keyId` haritasıyla çalışır. AAD = başvuru kimliği (şifreli metin
 * başka başvuruya taşınırsa çözülmez). Biçim: `v1:<keyId>:<iv>:<ciphertext>:<tag>` (base64url).
 * Hata mesajları değer/anahtar içermez.
 */

const ALGORITHM: CipherGCMTypes = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const FORMAT_VERSION = "v1";
const HKDF_INFO = "cs-appointment-account:v1";
const PART_PATTERN = /^[A-Za-z0-9_-]+$/;

export type AppointmentAccountSecrets = {
  readonly password: string;
  readonly answers: readonly [string, string, string];
};

export type EncryptionKeys = {
  readonly encryptionKeys: ReadonlyMap<string, Buffer>;
  readonly activeKeyId: string;
};

export class AppointmentAccountCryptoError extends Error {
  constructor(reason: string) {
    super(`Randevu hesabı bilgisi işlenemedi (${reason})`);
    this.name = "AppointmentAccountCryptoError";
  }
}

function deriveKey(master: Buffer): Buffer {
  return Buffer.from(hkdfSync("sha256", master, Buffer.alloc(0), HKDF_INFO, 32));
}

function aad(applicationId: string): Buffer {
  return Buffer.from(`${HKDF_INFO}:${applicationId}`, "utf8");
}

export function encryptAppointmentSecrets(
  secrets: AppointmentAccountSecrets,
  applicationId: string,
  keys: EncryptionKeys,
): string {
  const master = keys.encryptionKeys.get(keys.activeKeyId);
  if (master === undefined) throw new AppointmentAccountCryptoError("anahtar");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, deriveKey(master), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad(applicationId));
  const plaintext = JSON.stringify({ password: secrets.password, answers: secrets.answers });
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [FORMAT_VERSION, keys.activeKeyId, iv, ciphertext, cipher.getAuthTag()]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(":");
}

export function decryptAppointmentSecrets(
  value: string,
  applicationId: string,
  keys: EncryptionKeys,
): AppointmentAccountSecrets {
  const parts = value.split(":");
  if (
    parts.length !== 5 ||
    parts[0] !== FORMAT_VERSION ||
    !parts.every((p) => PART_PATTERN.test(p))
  )
    throw new AppointmentAccountCryptoError("biçim");
  const [, keyId, iv, ciphertext, tag] = parts as [string, string, string, string, string];
  const master = keys.encryptionKeys.get(keyId);
  if (master === undefined) throw new AppointmentAccountCryptoError("anahtar");
  try {
    const decipher = createDecipheriv(ALGORITHM, deriveKey(master), Buffer.from(iv, "base64url"), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(aad(applicationId));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(ciphertext, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(plaintext) as { password?: unknown; answers?: unknown };
    const { password, answers } = parsed;
    if (
      typeof password !== "string" ||
      !Array.isArray(answers) ||
      answers.length !== 3 ||
      !answers.every((a) => typeof a === "string")
    )
      throw new Error();
    return { password, answers: answers as [string, string, string] };
  } catch {
    throw new AppointmentAccountCryptoError("çözme");
  }
}
