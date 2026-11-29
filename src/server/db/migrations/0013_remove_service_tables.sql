-- OD-31 (Product Owner, 2026-11-29): hizmetler ve evrak şablonları kod içi katalogdadır
-- (`src/config/service-catalog.ts`); uygulama içi hizmet yönetimi ve hizmet/şablon tabloları kaldırılır.
-- KALICI VERİ ETKİSİ: `services` ve `service_document_requirements` satırları silinir (development `neondb`'de
-- 3 demo hizmet + 12 demo şablon; başvuru 0). Başvuruların hizmet adı (`service_name_snapshot`) ve evrak
-- listesi (`application_document_requirements`) zaten kopyadır — korunur. Geçmiş audit kayıtlarına dokunulmaz
-- (SERVICE_* işlem türleri ve `serviceId` metadata anahtarı geçmiş için geçerli kalır).
-- `service_key` NOT NULL eklenir: `applications` boş olmalıdır; değilse migration tümüyle geri alınır
-- (sessiz varsayılan değer yazılmaz). Tablolar CASCADE OLMADAN silinir: beklenmeyen bir bağımlılık varsa
-- migration hata verir (sessiz zincirleme silme yok).
ALTER TABLE "applications" DROP CONSTRAINT "applications_service_id_services_id_fk";--> statement-breakpoint
ALTER TABLE "application_document_requirements" DROP CONSTRAINT "app_doc_reqs_source_requirement_fk";--> statement-breakpoint
DROP INDEX "applications_service_created_at_idx";--> statement-breakpoint
ALTER TABLE "applications" DROP COLUMN "service_id";--> statement-breakpoint
ALTER TABLE "application_document_requirements" DROP COLUMN "source_requirement_id";--> statement-breakpoint
DROP TABLE "service_document_requirements";--> statement-breakpoint
DROP TABLE "services";--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "service_key" text NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_service_key_check" CHECK (char_length("applications"."service_key") <= 200 AND "applications"."service_key" ~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*$');--> statement-breakpoint
CREATE INDEX "applications_service_key_created_at_idx" ON "applications" USING btree ("service_key","created_at" DESC NULLS LAST);--> statement-breakpoint
-- Audit metadata izin listesine `serviceKey` eklenir (kısıt yeniden tanımlanır; mevcut satırlar doğrulanır, veri değişmez).
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_metadata_check";--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_metadata_check" CHECK (jsonb_typeof("audit_logs"."metadata") = 'object' AND ("audit_logs"."metadata" - ARRAY['accessTokenId', 'changedFields', 'count', 'counts', 'fileCount', 'fileId', 'from', 'id', 'onBehalfOfCustomer', 'reason', 'requirementId', 'reviewId', 'serviceId', 'serviceKey', 'to', 'transitionCode', 'versionNumber']::text[]) = '{}'::jsonb);
