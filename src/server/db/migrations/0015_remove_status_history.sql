-- OD-33 (Product Owner, 2026-11-30): başvuru statü geçmişi tutulmaz; personel "Başvuru geçmişi" bölümü,
-- müşteri süreç zaman çizelgesi ve `application_status_history` tablosu kaldırılır. Geçiş gerekçesi de
-- (yalnızca bu tabloda tutuluyordu) artık toplanmaz.
-- T8 (iptal edilen başvuruyu yeniden açma) hedefini geçmişten okuyordu: iptal öncesi statü artık başvuru
-- satırında tutulur (`cancelled_from_status`, yalnızca CANCELLED iken dolu). Şu an iptal edilmiş başvurular
-- için değer, tablo kaldırılmadan ÖNCE son "→ CANCELLED" kaydından kopyalanır (aynı transaction).
-- KALICI VERİ ETKİSİ: statü geçmişi satırları ve geçiş gerekçeleri silinir (geri alınamaz; OD-27).
-- Tablo CASCADE OLMADAN silinir: beklenmeyen bir bağımlılık varsa migration hata verir. Tablonun kendi
-- FK'leri, indeksi, CHECK'leri ve runtime GRANT'ı tabloyla birlikte düşer.
ALTER TABLE "applications" ADD COLUMN "cancelled_from_status" text;--> statement-breakpoint
UPDATE "applications" a
   SET "cancelled_from_status" = (
     SELECT h."from_status" FROM "application_status_history" h
      WHERE h."application_id" = a."id" AND h."to_status" = 'CANCELLED'
      ORDER BY h."created_at" DESC, h."id" DESC
      LIMIT 1)
 WHERE a."status" = 'CANCELLED';--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_cancelled_from_status_check" CHECK ("applications"."cancelled_from_status" IS NULL OR ("applications"."status" = 'CANCELLED' AND "applications"."cancelled_from_status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'IN_PROCESS')));--> statement-breakpoint
DROP TABLE "application_status_history";
