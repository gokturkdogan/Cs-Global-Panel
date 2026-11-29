import { describe, expect, it } from "vitest";

import {
  MAX_PDF_SIZE_BYTES,
  MAX_SINGLE_UPLOAD_BYTES,
  MAX_UPLOAD_CHUNKS,
  UPLOAD_CHUNK_BYTES,
  UPLOAD_STAGING_GLOBAL_MAX_BYTES,
  UPLOAD_STAGING_TTL_SECONDS,
} from "@/config/constants";
import {
  chunkLayout,
  expectedChunkSize,
  uploadRouteFor,
} from "@/features/documents/domain/chunk-layout";
import { messages } from "@/lib/messages";

/** PHASE 12.2 (D-152) — boyut sözleşmesi ve parça düzeni (Test grubu A). */
describe("yükleme boyut sözleşmesi", () => {
  it("sabitler Product Owner sözleşmesiyle birebir; iş sınırı 10 MiB değişmedi", () => {
    expect(MAX_PDF_SIZE_BYTES).toBe(10_485_760);
    expect(MAX_SINGLE_UPLOAD_BYTES).toBe(4_000_000);
    expect(UPLOAD_CHUNK_BYTES).toBe(4_000_000);
    expect(MAX_UPLOAD_CHUNKS).toBe(3);
    expect(UPLOAD_STAGING_GLOBAL_MAX_BYTES).toBe(33_554_432);
    expect(UPLOAD_STAGING_TTL_SECONDS).toBe(1800);
    // Hiçbir istek gövdesi Vercel'in 4,5 MB sınırına ulaşamaz (ondalık ve ikili MB yorumunda da).
    expect(Math.max(MAX_SINGLE_UPLOAD_BYTES, UPLOAD_CHUNK_BYTES)).toBeLessThan(4_500_000);
  });

  it.each([
    [0, "empty"],
    [-1, "empty"],
    [1.5, "empty"],
    [1, "single"],
    [2 * 1024 * 1024, "single"],
    [3_999_999, "single"],
    [4_000_000, "single"],
    [4_000_001, "chunked"],
    [4 * 1024 * 1024, "chunked"],
    [8_000_000, "chunked"],
    [8_000_001, "chunked"],
    [10_485_759, "chunked"],
    [10_485_760, "chunked"],
    [10_485_761, "too-large"],
    [20 * 1024 * 1024, "too-large"],
  ])("%d bayt → %s", (size, route) => {
    expect(uploadRouteFor(size)).toBe(route);
  });

  it.each([
    [4_000_001, [4_000_000, 1]],
    [4 * 1024 * 1024, [4_000_000, 194_304]],
    [5 * 1024 * 1024, [4_000_000, 1_242_880]],
    [8_000_000, [4_000_000, 4_000_000]],
    [8_000_001, [4_000_000, 4_000_000, 1]],
    [8 * 1024 * 1024, [4_000_000, 4_000_000, 388_608]],
    [10_485_760, [4_000_000, 4_000_000, 2_485_760]],
  ])("%d bayt → parça boyutları %j (toplam eşit, ofsetler bitişik, ≤ 3)", (size, sizes) => {
    const layout = chunkLayout(size)!;
    expect(layout.map((slice) => slice.size)).toEqual(sizes);
    expect(layout.reduce((sum, slice) => sum + slice.size, 0)).toBe(size);
    layout.forEach((slice, index) => {
      expect(slice.index).toBe(index);
      expect(slice.offset).toBe(index * UPLOAD_CHUNK_BYTES);
      expect(slice.size).toBeGreaterThan(0);
      expect(slice.size).toBeLessThanOrEqual(UPLOAD_CHUNK_BYTES);
    });
    expect(layout.length).toBeLessThanOrEqual(MAX_UPLOAD_CHUNKS);
  });

  it("parçalı yol dışındaki boyutlar ve geçersiz indeksler için düzen yok", () => {
    for (const size of [0, 1, 4_000_000, 10_485_761]) expect(chunkLayout(size)).toBeNull();
    expect(expectedChunkSize(10_485_760, 3)).toBeNull();
    expect(expectedChunkSize(10_485_760, -1)).toBeNull();
    expect(expectedChunkSize(5_000_000, 2)).toBeNull();
    expect(expectedChunkSize(5_000_000, 1)).toBe(1_000_000);
  });
});

describe("yükleme mesajları (Product Owner metinleri birebir)", () => {
  it("hata mesajları", () => {
    expect(messages.files.tooLarge).toBe(
      "Yüklemek istediğiniz PDF dosyası maksimum 10 MB boyutunda olabilir. Lütfen dosya boyutunu küçülterek tekrar deneyiniz.",
    );
    expect(messages.files.notPdf).toBe("Lütfen geçerli bir PDF dosyası yükleyiniz.");
    expect(messages.files.uploadExpired).toBe(
      "Yükleme süresi doldu. Lütfen dosyanızı yeniden seçiniz.",
    );
    expect(messages.files.uploadUncertain).toBe(
      "Yükleme sonucu kontrol ediliyor. Lütfen aynı dosyayı tekrar yüklemeyiniz.",
    );
    expect(messages.files.uploadCapacity).toBe(
      "Şu anda yükleme kapasitesi dolu. Lütfen kısa bir süre sonra tekrar deneyiniz.",
    );
  });

  it("durum metinleri ve kuyruk özeti", () => {
    expect([
      messages.files.stateQueued,
      messages.files.stateUploading,
      messages.files.stateProcessing,
      messages.files.stateDone,
      messages.files.stateFailed,
      messages.files.stateCancelled,
      messages.files.stateExpired,
      messages.files.stateUncertain,
    ]).toEqual([
      "Yükleme bekleniyor",
      "Yükleniyor",
      "Dosya doğrulanıyor",
      "Yükleme tamamlandı",
      "Yükleme başarısız",
      "Yükleme iptal edildi",
      "Yükleme oturumunun süresi doldu",
      "Yükleme sonucu kontrol ediliyor",
    ]);
    expect(messages.files.queueProgress(3, 10)).toBe("3 / 10 dosya yüklendi");
  });
});
