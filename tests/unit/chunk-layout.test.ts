import { describe, expect, it } from "vitest";

import {
  MAX_PDF_SIZE_BYTES,
  MAX_SINGLE_UPLOAD_BYTES,
  MAX_UPLOAD_CHUNKS,
  UPLOAD_CHUNK_BYTES,
  UPLOAD_CHUNK_OVERHEAD_BYTES,
  UPLOAD_CHUNK_PLAINTEXT_BYTES,
  UPLOAD_STAGING_GLOBAL_MAX_BYTES,
  UPLOAD_STAGING_TTL_SECONDS,
} from "@/config/constants";
import {
  chunkAssociatedData,
  chunkLayout,
  expectedChunkSize,
  sealedChunkSize,
  stagedBytesFor,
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
    // D-153: nonce (12) + etiket (16) gövdeye dahil → düz metin dilim 28 bayt küçük.
    expect(UPLOAD_CHUNK_OVERHEAD_BYTES).toBe(28);
    expect(UPLOAD_CHUNK_PLAINTEXT_BYTES).toBe(3_999_972);
    expect(UPLOAD_CHUNK_PLAINTEXT_BYTES * MAX_UPLOAD_CHUNKS).toBeGreaterThanOrEqual(
      MAX_PDF_SIZE_BYTES,
    );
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
    [4_000_001, [3_999_972, 29]],
    [4 * 1024 * 1024, [3_999_972, 194_332]],
    [5 * 1024 * 1024, [3_999_972, 1_242_908]],
    [7_999_944, [3_999_972, 3_999_972]],
    [7_999_945, [3_999_972, 3_999_972, 1]],
    [8 * 1024 * 1024, [3_999_972, 3_999_972, 388_664]],
    [10_485_760, [3_999_972, 3_999_972, 2_485_816]],
  ])(
    "%d bayt → düz metin parça boyutları %j (toplam eşit, ofsetler bitişik, ≤ 3)",
    (size, sizes) => {
      const layout = chunkLayout(size)!;
      expect(layout.map((slice) => slice.size)).toEqual(sizes);
      expect(layout.reduce((sum, slice) => sum + slice.size, 0)).toBe(size);
      layout.forEach((slice, index) => {
        expect(slice.index).toBe(index);
        expect(slice.offset).toBe(index * UPLOAD_CHUNK_PLAINTEXT_BYTES);
        expect(slice.size).toBeGreaterThan(0);
        // HTTP gövdesi (şifreleme ek yükü dahil) hiçbir zaman 4 000 000 baytı aşmaz.
        expect(sealedChunkSize(slice.size)).toBeLessThanOrEqual(UPLOAD_CHUNK_BYTES);
      });
      expect(layout.length).toBeLessThanOrEqual(MAX_UPLOAD_CHUNKS);
    },
  );

  it("parçalı yol dışındaki boyutlar ve geçersiz indeksler için düzen yok", () => {
    for (const size of [0, 1, 4_000_000, 10_485_761]) expect(chunkLayout(size)).toBeNull();
    expect(expectedChunkSize(10_485_760, 3)).toBeNull();
    expect(expectedChunkSize(10_485_760, -1)).toBeNull();
    expect(expectedChunkSize(5_000_000, 2)).toBeNull();
    expect(expectedChunkSize(5_000_000, 1)).toBe(1_000_028);
  });

  it("şifreli gövde ve staging rezervasyonu ek yükü içerir; AAD bağlamın her alanını taşır", () => {
    expect(chunkLayout(10_485_760)!.map((slice) => sealedChunkSize(slice.size))).toEqual([
      4_000_000, 4_000_000, 2_485_844,
    ]);
    expect(stagedBytesFor(10_485_760)).toBe(10_485_844);
    expect(stagedBytesFor(5_000_000)).toBe(5_000_056);
    expect(stagedBytesFor(4_000_000)).toBeNull();
    // 3 × en büyük oturum 32 MiB bütçesine sığar (E2E semaforu 3 yuva).
    expect(3 * stagedBytesFor(MAX_PDF_SIZE_BYTES)!).toBeLessThan(UPLOAD_STAGING_GLOBAL_MAX_BYTES);
    const base = {
      sessionId: "11111111-1111-4111-8111-111111111111",
      chunkIndex: 1,
      chunkCount: 3,
      chunkSize: 3_999_972,
      declaredSizeBytes: 10_485_760,
    };
    const variants = [
      { ...base, sessionId: "22222222-2222-4222-8222-222222222222" },
      { ...base, chunkIndex: 0 },
      { ...base, chunkCount: 2 },
      { ...base, chunkSize: 3_999_971 },
      { ...base, declaredSizeBytes: 10_485_759 },
    ];
    for (const variant of variants) {
      expect(chunkAssociatedData(variant)).not.toBe(chunkAssociatedData(base));
    }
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
