-- OD-32 (Product Owner, 2026-11-30): ayrıntılı işlem kaydı (audit) tutulmaz; "İşlem Geçmişi" ekranı ve
-- `audit_logs` tablosu kaldırılır (veritabanı yazma/compute ve depolama büyümesini azaltmak için).
-- KALICI VERİ ETKİSİ: `audit_logs` satırlarının tamamı silinir (geri alınamaz; uygulamaya özel yedek yok — OD-27).
-- İş kayıtları korunur: statü geçmişi, evrak kararları, yorumlar, iç notlar ve silme işlem kaydı ayrı
-- tablolardadır ve bu migration'dan etkilenmez.
-- Tablo CASCADE OLMADAN silinir: beklenmeyen bir bağımlılık varsa migration hata verir (sessiz zincirleme
-- silme yok). Tablonun trigger'ları (0002) tabloyla birlikte düşer; yalnızca bu tabloya ait trigger
-- fonksiyonu ayrıca kaldırılır. Runtime rolünün GRANT'ı tabloyla birlikte ortadan kalkar.
DROP TABLE "audit_logs";--> statement-breakpoint
DROP FUNCTION audit_logs_block_mutation();
