-- D-184 (Product Owner, 2026-12-05): Randevu Tarihi aşamasında danışandan alınan 3 uygun tarih.
-- Mevcut tablo; tablo düzeyindeki runtime GRANT'ı yeni kolonu kapsar. Veri taşıma yok (NULL başlar).
ALTER TABLE "applications" ADD COLUMN "preferred_appointment_dates" date[];--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_preferred_dates_check" CHECK ("applications"."preferred_appointment_dates" IS NULL OR cardinality("applications"."preferred_appointment_dates") = 3);