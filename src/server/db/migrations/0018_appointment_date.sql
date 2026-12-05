-- D-177 (Product Owner, 2026-12-05): Vize Harcı aşamasında personelin işaretlediği alt statü
-- (visa_fee_status: danışana ulaşılamadı / ödeme bekleniyor / ödeme tamamlandı) ve sonraki aşama
-- "Randevu Tarihi" (APPOINTMENT_DATE). Mevcut tablo; tablo düzeyindeki runtime GRANT'ı yeni kolonu
-- kapsar — ek GRANT gerekmez. Veri taşıma yok (yeni kolon NULL başlar).
ALTER TABLE "applications" DROP CONSTRAINT "applications_status_check";--> statement-breakpoint
ALTER TABLE "applications" DROP CONSTRAINT "applications_cancelled_from_status_check";--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "visa_fee_status" text;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_visa_fee_status_check" CHECK ("applications"."visa_fee_status" IS NULL OR "applications"."visa_fee_status" IN ('CUSTOMER_UNREACHABLE', 'PAYMENT_PENDING', 'PAYMENT_COMPLETED'));--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_status_check" CHECK ("applications"."status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'DS160', 'APPOINTMENT_ACCOUNT', 'VISA_FEE', 'APPOINTMENT_DATE', 'IN_PROCESS', 'COMPLETED', 'CANCELLED'));--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_cancelled_from_status_check" CHECK ("applications"."cancelled_from_status" IS NULL OR ("applications"."status" = 'CANCELLED' AND "applications"."cancelled_from_status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'DS160', 'APPOINTMENT_ACCOUNT', 'VISA_FEE', 'APPOINTMENT_DATE', 'IN_PROCESS')));