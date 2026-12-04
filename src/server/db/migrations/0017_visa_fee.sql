-- OD-37 (Product Owner, 2026-12-04): DS-160'tan sonraki aşama "Randevu Hesabı" (APPOINTMENT ↦
-- APPOINTMENT_ACCOUNT olarak yeniden adlandırıldı); personel müşteri adına randevu sisteminde hesap
-- oluşturunca "Vize Harcı" (VISA_FEE) aşamasına geçer. Veri: varsa APPOINTMENT kayıtları yeni ada taşınır
-- (kısıtlar düşürüldükten sonra, yeniden eklenmeden önce; aynı transaction).
ALTER TABLE "applications" DROP CONSTRAINT "applications_status_check";--> statement-breakpoint
ALTER TABLE "applications" DROP CONSTRAINT "applications_cancelled_from_status_check";--> statement-breakpoint
UPDATE "applications" SET "status" = 'APPOINTMENT_ACCOUNT' WHERE "status" = 'APPOINTMENT';--> statement-breakpoint
UPDATE "applications" SET "cancelled_from_status" = 'APPOINTMENT_ACCOUNT' WHERE "cancelled_from_status" = 'APPOINTMENT';--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_status_check" CHECK ("applications"."status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'DS160', 'APPOINTMENT_ACCOUNT', 'VISA_FEE', 'IN_PROCESS', 'COMPLETED', 'CANCELLED'));--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_cancelled_from_status_check" CHECK ("applications"."cancelled_from_status" IS NULL OR ("applications"."status" = 'CANCELLED' AND "applications"."cancelled_from_status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'DS160', 'APPOINTMENT_ACCOUNT', 'VISA_FEE', 'IN_PROCESS')));