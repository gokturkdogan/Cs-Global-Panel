# Personel eğitim videoları

Bu klasör personel paneli için eğitim videolarının (statik dosya, `public/`) bulunduğu yerdir.

- **DS-160 eğitim videosu** → `ds160-egitim.mp4` adıyla bu klasöre konur
  (`src/features/applications/components/training-video-dialog.tsx` bu dosyayı
  `/videos/staff/ds160-egitim.mp4` yolundan okur; başka bir kod değişikliği gerekmez).

- **Rezervasyonlar adımları** (D-195) → aynı klasöre:
  - `otel-rezervasyonu.mp4` — otel rezervasyonu
  - `ucak-bileti-rezervasyonu.mp4` — uçak bileti rezervasyonu (gidiş-dönüş)
  - `seyahat-saglik-sigortasi.mp4` — seyahat sağlık sigortası
  (`src/features/applications/components/reservations-panel.tsx`; dosya yoksa modalda "Video yakında
  eklenecek." gösterilir).

Gerçek müşteri verisi/kişisel veri içermemelidir (dev/test ortamlarında da kullanılmaz).
