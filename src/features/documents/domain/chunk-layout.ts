import {
  MAX_PDF_SIZE_BYTES,
  MAX_SINGLE_UPLOAD_BYTES,
  MAX_UPLOAD_CHUNKS,
  UPLOAD_CHUNK_BYTES,
} from "@/config/constants";

/**
 * Yükleme yolu ve parça düzeni (PHASE 12.2, D-152). Saf fonksiyon: istemci ve sunucu aynı kuralı kullanır,
 * fakat sunucu istemcinin parça düzenine GÜVENMEZ — oturumda beyan edilen boyuttan kendisi hesaplar ve her
 * parçanın indeks/ofset/uzunluğunu buna göre doğrular. Parçalar ham bayt dilimidir (sıkıştırma, sayfa
 * bölme veya kalite kaybı yok); birleştirme sırası indekstir.
 */

export type UploadRoute = "single" | "chunked" | "empty" | "too-large";

export function uploadRouteFor(sizeBytes: number): UploadRoute {
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) return "empty";
  if (sizeBytes > MAX_PDF_SIZE_BYTES) return "too-large";
  return sizeBytes <= MAX_SINGLE_UPLOAD_BYTES ? "single" : "chunked";
}

export type ChunkSlice = { readonly index: number; readonly offset: number; readonly size: number };

/** Parçalı yol için düzen; yalnızca 4 000 001…10 485 760 bayt için tanımlıdır (aksi hâlde `null`). */
export function chunkLayout(sizeBytes: number): readonly ChunkSlice[] | null {
  if (uploadRouteFor(sizeBytes) !== "chunked") return null;
  const count = Math.ceil(sizeBytes / UPLOAD_CHUNK_BYTES);
  if (count < 2 || count > MAX_UPLOAD_CHUNKS) return null;
  return Array.from({ length: count }, (_, index) => {
    const offset = index * UPLOAD_CHUNK_BYTES;
    return { index, offset, size: Math.min(UPLOAD_CHUNK_BYTES, sizeBytes - offset) };
  });
}

/** Belirli bir parçanın beklenen uzunluğu (geçersiz indeks → `null`). */
export function expectedChunkSize(sizeBytes: number, index: number): number | null {
  const layout = chunkLayout(sizeBytes);
  return layout?.[index]?.size ?? null;
}
