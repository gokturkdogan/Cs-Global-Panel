-- D-185 (Product Owner, 2026-12-05): yeni "Randevu Alma" (APPOINTMENT_BOOKING) aşaması; alınan randevunun
-- zamanı + konsolosluğu (applications) ve personel belgesi türü (staff_kind). Veri: mevcut personel
-- belgeleri (yalnızca DS-160 onay belgesi vardı) 'DS160_CONFIRMATION' olarak işaretlenir — kısıt ve benzersiz
-- indeksten önce, aynı transaction. Statü CHECK'leri genişletildi (aynı migration'da yeniden eklenir).
-- Mevcut tablolar; tablo düzeyindeki runtime GRANT'ları yeni kolonları kapsar.
ALTER TABLE "applications" DROP CONSTRAINT "applications_status_check";--> statement-breakpoint
ALTER TABLE "applications" DROP CONSTRAINT "applications_cancelled_from_status_check";--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "appointment_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "appointment_consulate" text;--> statement-breakpoint
ALTER TABLE "application_document_requirements" ADD COLUMN "staff_kind" text;--> statement-breakpoint
UPDATE "application_document_requirements" SET "staff_kind" = 'DS160_CONFIRMATION' WHERE "provided_by" = 'STAFF';--> statement-breakpoint
CREATE UNIQUE INDEX "app_doc_reqs_staff_kind_unique" ON "application_document_requirements" USING btree ("application_id","staff_kind") WHERE "application_document_requirements"."staff_kind" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_appointment_check" CHECK (("applications"."appointment_at" IS NULL) = ("applications"."appointment_consulate" IS NULL) AND ("applications"."appointment_consulate" IS NULL OR char_length("applications"."appointment_consulate") BETWEEN 1 AND 200));--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_status_check" CHECK ("applications"."status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'DS160', 'APPOINTMENT_ACCOUNT', 'VISA_FEE', 'APPOINTMENT_DATE', 'APPOINTMENT_BOOKING', 'IN_PROCESS', 'COMPLETED', 'CANCELLED'));--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_cancelled_from_status_check" CHECK ("applications"."cancelled_from_status" IS NULL OR ("applications"."status" = 'CANCELLED' AND "applications"."cancelled_from_status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'DS160', 'APPOINTMENT_ACCOUNT', 'VISA_FEE', 'APPOINTMENT_DATE', 'APPOINTMENT_BOOKING', 'IN_PROCESS')));--> statement-breakpoint
ALTER TABLE "application_document_requirements" ADD CONSTRAINT "app_doc_reqs_staff_kind_check" CHECK (("application_document_requirements"."provided_by" = 'STAFF') = ("application_document_requirements"."staff_kind" IS NOT NULL) AND ("application_document_requirements"."staff_kind" IS NULL OR "application_document_requirements"."staff_kind" IN ('DS160_CONFIRMATION', 'APPOINTMENT_CONFIRMATION')));