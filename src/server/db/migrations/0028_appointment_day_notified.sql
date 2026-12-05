-- D-199 (Product Owner, 2026-12-05): müşterinin randevu günü belge listesi hakkında bilgilendirildiği an.
-- Mevcut tablo; tablo düzeyindeki runtime GRANT'ı yeni kolonu kapsar. Veri taşıma yok.
ALTER TABLE "applications" ADD COLUMN "appointment_day_notified_at" timestamp with time zone;