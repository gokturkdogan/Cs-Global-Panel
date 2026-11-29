import {
  MAX_PDF_SIZE_BYTES,
  MAX_SINGLE_UPLOAD_BYTES,
  MAX_UPLOAD_CHUNKS,
  UPLOAD_CHUNK_OVERHEAD_BYTES,
  UPLOAD_CHUNK_PLAINTEXT_BYTES,
} from "@/config/constants";

/**
 * Yükleme yolu ve parça düzeni (PHASE 12.2, D-152/D-153). Saf fonksiyon: istemci ve sunucu aynı kuralı
 * kullanır, fakat sunucu istemcinin parça düzenine GÜVENMEZ — oturumda beyan edilen boyuttan kendisi hesaplar
 * ve her parçanın indeks/ofset/uzunluğunu buna göre doğrular. Parçalar ham bayt dilimidir (sıkıştırma, sayfa
 * bölme veya kalite kaybı yok); birleştirme sırası indekstir. Her dilim istemcide AES-256-GCM ile şifrelenir;
 * istek gövdesi = nonce ‖ şifreli metin ‖ etiket (`sealedChunkSize`).
 */

export type UploadRoute = "single" | "chunked" | "empty" | "too-large";

export function uploadRouteFor(sizeBytes: number): UploadRoute {
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) return "empty";
  if (sizeBytes > MAX_PDF_SIZE_BYTES) return "too-large";
  return sizeBytes <= MAX_SINGLE_UPLOAD_BYTES ? "single" : "chunked";
}

export type ChunkSlice = { readonly index: number; readonly offset: number; readonly size: number };

/** Parçalı yol için düz metin düzeni; yalnızca 4 000 001…10 485 760 bayt için tanımlıdır (aksi hâlde `null`). */
export function chunkLayout(sizeBytes: number): readonly ChunkSlice[] | null {
  if (uploadRouteFor(sizeBytes) !== "chunked") return null;
  const count = Math.ceil(sizeBytes / UPLOAD_CHUNK_PLAINTEXT_BYTES);
  if (count < 2 || count > MAX_UPLOAD_CHUNKS) return null;
  return Array.from({ length: count }, (_, index) => {
    const offset = index * UPLOAD_CHUNK_PLAINTEXT_BYTES;
    return { index, offset, size: Math.min(UPLOAD_CHUNK_PLAINTEXT_BYTES, sizeBytes - offset) };
  });
}

/** Belirli bir parçanın beklenen düz metin uzunluğu (geçersiz indeks → `null`). */
export function expectedChunkSize(sizeBytes: number, index: number): number | null {
  const layout = chunkLayout(sizeBytes);
  return layout?.[index]?.size ?? null;
}

/** Şifreli parça gövdesinin uzunluğu (nonce + şifreli metin + etiket). */
export const sealedChunkSize = (plaintextBytes: number) =>
  plaintextBytes + UPLOAD_CHUNK_OVERHEAD_BYTES;

/** Bir oturumun staging'de kaplayacağı şifreli bayt (global bütçe bu değerle hesaplanır). */
export function stagedBytesFor(sizeBytes: number): number | null {
  const layout = chunkLayout(sizeBytes);
  return layout === null ? null : sizeBytes + layout.length * UPLOAD_CHUNK_OVERHEAD_BYTES;
}

export type ChunkContext = {
  readonly sessionId: string;
  readonly chunkIndex: number;
  readonly chunkCount: number;
  readonly chunkSize: number;
  readonly declaredSizeBytes: number;
};

/**
 * AES-GCM ek doğrulanmış verisi (AAD): parça şifreli metni oturuma, indekse, parça sayısına ve boyutlara
 * bağlanır — başka oturumdan/indeksten taşınan, yeniden sıralanan veya kırpılan parça çözülemez.
 */
export function chunkAssociatedData(context: ChunkContext): string {
  return [
    "cs-global/upload-chunk/v1",
    context.sessionId,
    context.chunkIndex,
    context.chunkCount,
    context.chunkSize,
    context.declaredSizeBytes,
  ].join("|");
}
