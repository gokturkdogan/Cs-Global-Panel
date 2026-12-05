-- D-187 (Product Owner, 2026-12-05): müşterinin alınan randevu hakkında bilgilendirildiği an (personel
-- işaretler). Mevcut tablo; tablo düzeyindeki runtime GRANT'ı yeni kolonu kapsar. Veri taşıma yok.
ALTER TABLE "applications" ADD COLUMN "appointment_notified_at" timestamp with time zone;