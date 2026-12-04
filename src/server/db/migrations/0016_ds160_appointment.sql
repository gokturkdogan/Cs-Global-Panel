-- OD-36 / D-168 (Product Owner, 2026-12-04): evraklar onaylanınca başvuru otomatik "DS-160" aşamasına
-- geçer; personel DS-160 onay belgesini (PDF) yükleyince "Randevu" (APPOINTMENT) aşamasına geçilir.
-- Personelin yüklediği, müşterinin yalnızca indirebildiği belgeler `provided_by = 'STAFF'` evrak satırıdır
-- (mevcut tablo; tablo düzeyindeki runtime GRANT'ı yeni kolonu kapsar — ek GRANT gerekmez).
-- VERİ ETKİSİ: "Evraklar Onaylandı" (DOCUMENTS_APPROVED) aşamasındaki başvurular DS-160'a taşınır (iptal
-- edilmiş olanların iptal öncesi statüsü dahil); DS-160'taki başvurulara "DS-160 Onay Belgesi" satırı eklenir.
-- DOCUMENTS_APPROVED değeri geçmiş uyumluluk için CHECK listesinde kalır (yeni akış bu aşamaya girmez).
ALTER TABLE "applications" DROP CONSTRAINT "applications_status_check";--> statement-breakpoint
ALTER TABLE "applications" DROP CONSTRAINT "applications_cancelled_from_status_check";--> statement-breakpoint
ALTER TABLE "application_document_requirements" ADD COLUMN "provided_by" text DEFAULT 'CUSTOMER' NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_status_check" CHECK ("applications"."status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'DS160', 'APPOINTMENT', 'IN_PROCESS', 'COMPLETED', 'CANCELLED'));--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_cancelled_from_status_check" CHECK ("applications"."cancelled_from_status" IS NULL OR ("applications"."status" = 'CANCELLED' AND "applications"."cancelled_from_status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'DS160', 'APPOINTMENT', 'IN_PROCESS')));--> statement-breakpoint
ALTER TABLE "application_document_requirements" ADD CONSTRAINT "app_doc_reqs_provided_by_check" CHECK ("application_document_requirements"."provided_by" IN ('CUSTOMER', 'STAFF'));--> statement-breakpoint
UPDATE "applications"
   SET "status" = 'DS160', "status_changed_at" = now(), "version" = "version" + 1
 WHERE "status" = 'DOCUMENTS_APPROVED';--> statement-breakpoint
UPDATE "applications"
   SET "cancelled_from_status" = 'DS160', "version" = "version" + 1
 WHERE "status" = 'CANCELLED' AND "cancelled_from_status" = 'DOCUMENTS_APPROVED';--> statement-breakpoint
INSERT INTO "application_document_requirements"
       ("application_id", "title", "is_required", "provided_by", "sort_order")
SELECT a."id", 'DS-160 Onay Belgesi', false, 'STAFF', 1000
  FROM "applications" a
 WHERE (a."status" = 'DS160' OR a."cancelled_from_status" = 'DS160')
   AND NOT EXISTS (
     SELECT 1 FROM "application_document_requirements" r
      WHERE r."application_id" = a."id" AND r."provided_by" = 'STAFF');
