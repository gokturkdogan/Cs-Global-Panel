-- D-195 (Product Owner, 2026-12-05): Rezervasyonlar belgeleri (otel, uçak bileti, seyahat sağlık sigortası,
-- dilekçe) yeni personel belgesi türleri; "Randevu Günü" (APPOINTMENT_DAY) statüsü; rezervasyon
-- bilgilendirme işareti. Statü ve staff_kind CHECK'leri genişletildi (aynı migration'da yeniden eklenir).
-- Veri: zaten Rezervasyonlar aşamasında (veya o aşamadan iptal edilmiş) başvurulara dört belge satırı
-- eklenir (yeni girişlerde uygulama aynı satırları oluşturur). Tablo düzeyindeki runtime GRANT'ları
-- yeni kolonu kapsar.
ALTER TABLE "applications" DROP CONSTRAINT "applications_status_check";--> statement-breakpoint
ALTER TABLE "applications" DROP CONSTRAINT "applications_cancelled_from_status_check";--> statement-breakpoint
ALTER TABLE "application_document_requirements" DROP CONSTRAINT "app_doc_reqs_staff_kind_check";--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "reservations_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_status_check" CHECK ("applications"."status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'DS160', 'APPOINTMENT_ACCOUNT', 'VISA_FEE', 'APPOINTMENT_DATE', 'APPOINTMENT_BOOKING', 'PREPARATION_PLANNING', 'MOCK_INTERVIEW', 'RESERVATIONS', 'APPOINTMENT_DAY', 'IN_PROCESS', 'COMPLETED', 'CANCELLED'));--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_cancelled_from_status_check" CHECK ("applications"."cancelled_from_status" IS NULL OR ("applications"."status" = 'CANCELLED' AND "applications"."cancelled_from_status" IN ('AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'DOCUMENTS_APPROVED', 'DS160', 'APPOINTMENT_ACCOUNT', 'VISA_FEE', 'APPOINTMENT_DATE', 'APPOINTMENT_BOOKING', 'PREPARATION_PLANNING', 'MOCK_INTERVIEW', 'RESERVATIONS', 'APPOINTMENT_DAY', 'IN_PROCESS')));--> statement-breakpoint
ALTER TABLE "application_document_requirements" ADD CONSTRAINT "app_doc_reqs_staff_kind_check" CHECK (("application_document_requirements"."provided_by" = 'STAFF') = ("application_document_requirements"."staff_kind" IS NOT NULL) AND ("application_document_requirements"."staff_kind" IS NULL OR "application_document_requirements"."staff_kind" IN ('DS160_CONFIRMATION', 'APPOINTMENT_CONFIRMATION', 'HOTEL_RESERVATION', 'FLIGHT_RESERVATION', 'TRAVEL_INSURANCE', 'PETITION')));--> statement-breakpoint
INSERT INTO "application_document_requirements" ("application_id", "title", "is_required", "provided_by", "staff_kind", "sort_order")
SELECT a."id", k."title", false, 'STAFF', k."kind", k."sort_order"
FROM "applications" a
CROSS JOIN (VALUES
  ('HOTEL_RESERVATION', 'Otel Rezervasyonu', 1002),
  ('FLIGHT_RESERVATION', 'Uçak Bileti Rezervasyonu', 1003),
  ('TRAVEL_INSURANCE', 'Seyahat Sağlık Sigortası', 1004),
  ('PETITION', 'Dilekçe', 1005)
) AS k("kind", "title", "sort_order")
WHERE a."status" = 'RESERVATIONS' OR a."cancelled_from_status" = 'RESERVATIONS'
ON CONFLICT ("application_id", "staff_kind") WHERE "staff_kind" IS NOT NULL DO NOTHING;
