# Yetkilendirme Modeli

> **OD-24 (2026-11-24):** Sistemde yalnızca **iki sabit şirket hesabı** vardır: bir `ADMIN`, bir `EMPLOYEE`. İkisi **birebir aynı uygulama yetkilerine** sahiptir. Rol bazlı (RBAC) veya izin bazlı yetkilendirme, izin matrisi, kullanıcıya özel yetki, rol bazlı menü ve ADMIN-only sayfa/işlem **yoktur**. Hesap türü yalnızca hesabı tanımlamak içindir (ayrı işlem geçmişi yoktur — OD-32).
> Önceki rol × izin matrisi ve `can(role, permission)` tasarımı kaldırıldı (geçmiş: [DECISION_LOG.md](DECISION_LOG.md) OD-24).

## 1. Erişim Kategorileri

| Kategori | Kimlik kaynağı | Kapsam |
|---|---|---|
| **Authenticated Staff** | Better Auth personel oturumu (geçerli, süresi dolmamış, veritabanında doğrulanan) + hesabın mevcut olması + hesap türünün `admin` veya `employee` olması | Şirket panelinin **tamamı** — iki hesap için **eşit** |
| **Customer** | Müşteri oturum cookie'si (bağlantıyla oluşturulur — PHASE 07) | **Yalnızca** oturumun bağlı olduğu tek başvuru; müşteri DTO'su |
| **Unauthenticated** | — | Korumalı hiçbir veri ve işlem yok (yalnızca giriş ekranı, geçersiz bağlantı sayfası) |

`SYSTEM` (yerel bakım komutları `pnpm storage:reconcile`/`storage:cleanup` — PHASE 08) teknik işlerdir; kullanıcı kategorisi değildir, HTTP uç noktası yoktur.

## 2. Authenticated Staff — eşit erişim

Her iki hesap aşağıdakilerin **tamamını** yapabilir. Hesap türüne göre fark yoktur:

- Dashboard; tüm başvuruları görüntüleme, arama, filtreleme (atama yok — OD-03).
- Başvuru oluşturma ve müşteri bilgilerini düzenleme (PHASE 06 — uygulandı; 8 action'ın tamamı `requireStaff()` ile başlar, aktör oturumdan; E2E'de bir hesabın oluşturduğu başvuruyu diğer hesabın düzenlediği/bağlantısını yenilediği doğrulandı).
- ~~Hizmet oluşturma/düzenleme/pasifleştirme/yeniden aktifleştirme; evrak şablonu ekleme/düzenleme/pasifleştirme/yeniden aktifleştirme/sıralama~~ — **kaldırıldı (OD-31, 2026-11-29):** hizmetler ve evrak listeleri kod içindedir; uygulama içinde hizmet yetkisi yoktur. Başvuru oluştururken iki hesap aynı katalogdan seçer (PHASE 05 — uygulandı; her action `requireStaff()`, aktör oturumdan; E2E'de iki hesabın aynı form/aksiyonları gördüğü ve oluşturan/düzenleyen hesabın farklı olabildiği doğrulandı).
- Müşteri adına PDF yükleme ve değiştirme (BR-44; `UNDER_REVIEW` dahil — OD-17), aktif ve önceki geçerli dosya versiyonlarını görüntüleme/indirme, dosya geçmişi (**PHASE 08 — uygulandı**: `POST /api/documents/[requirementId]/file`, `GET /api/files/[fileId]`; her istek `getCurrentStaff()`, aktör oturumdan; E2E'de ADMIN ve EMPLOYEE aynı sonucu alır); evrak inceleme, onay, düzeltme talebi, müşteri adına gönderim, izinli dosya kaldırma, müşteriye görünür yorum ve T2–T12 statü geçişleri (**PHASE 09 — uygulandı**: `src/features/workflow/actions.ts`; her action `requireStaff()`, aktör oturumdan, Zod `.strict()`; E2E'de ADMIN ve EMPLOYEE aynı aksiyonları kullanır).
- Statü geçişleri T1–T12 (iptal, iptal edilmişi/tamamlanmışı yeniden açma, izin verilen önceki statülere dönme dahil).
- Müşteri bağlantısını görüntüleme, kopyalama, WhatsApp ile paylaşma, iptal etme, yenileme (PHASE 06 — uygulandı; OD-32: açığa çıkarma ve paylaşım hazırlığı kaydedilmez).
- Şirket içi notlar; yorumlar; başvurunun statü geçmişi (**PHASE 10 — uygulandı**: `addInternalNoteAction`; her giriş noktası `requireStaff()`). ~~Genel audit log görüntüleme (`/dashboard/audit-logs`, `resolveAuditApplicationAction`)~~ — **kaldırıldı (OD-32, 2026-11-30)**: işlem geçmişi ekranı ve audit kaydı yoktur; adres panel içi 404 döner.
- Başvurunun ve ilgili müşteri verilerinin/PDF'lerinin manuel kalıcı silinmesi (BR-150…BR-155) ve yarım kalan silmenin sürdürülmesi (**PHASE 10 — uygulandı**: `requestDeletionAction`, `resumeDeletionAction`; `requireAdmin` yok; E5 E2E'de EMPLOYEE siler). Silme sürecindeki başvuruda yalnızca ilerleme görüntüleme ve sürdürme vardır; diğer tüm işlemler kapalıdır. Tekil dosya/eski versiyon kalıcı silme hiçbir hesapta yoktur (BR-47).

Eşit ve tam yetki şu anlama **gelmez**:
- Keyfî statü değişikliği: her iki hesap da yalnızca [STATE_TRANSITIONS.md](STATE_TRANSITIONS.md) matrisindeki geçişleri, guard'larıyla yapar.
- Hassas işlemlerdeki onay, gerekçe ve transaction gereksinimlerinin atlanması (iptal gerekçesi, silmede başvuru numarası onayı, bağlantı yenileme onayı).
- ~~Audit kayıtlarının değiştirilmesi veya silinmesi (hiçbir hesap yapamaz — D-039).~~ OD-32: audit kaydı yoktur. Değiştirilemez iş kayıtları (statü geçmişi, evrak kararları, yorumlar, iç notlar) runtime rolüyle güncellenemez/silinemez (yalnızca başvuruyla birlikte CASCADE).
- Veritabanı sahip yetkisi (uygulama her zaman en az yetkili `cs_app_runtime` ile çalışır — D-054).
- Müşterilerin şirket paneline erişmesi.

**Hesap yönetimi uygulamada yoktur.** Hiçbir hesap uygulama içinden kendi veya diğer hesabın şifresini değiştiremez, kullanıcı oluşturamaz/silemez/pasifleştiremez, rol değiştiremez. Hesaplar yalnızca yerel CLI ile oluşturulur (`pnpm auth:bootstrap`) ve şifre yalnızca yerel CLI ile sıfırlanır (`pnpm auth:reset-password`) — SECURITY §2.

## 3. Customer (PHASE 07)

- Müşteri oturumu tam olarak **bir** `application_id`'ye bağlıdır. Tüm müşteri sorguları oturumdan gelen `applicationId` ile kapsanır; istemciden gelen `applicationId` **kabul edilmez**.
- Müşteri oturumu YALNIZCA ara sayfadaki açık giriş `POST /b/enter` ile açılır (PHASE 12.1, D-141); `GET /b/<token>` hiçbir yetki vermez.
- Her müşteri isteğinde: oturum imzası + süresi + **URL bağlamının cookie bağlamına eşitliği** + bağlı bağlantının iptal edilmemiş olması + başvurunun silinme sürecinde olmaması kontrol edilir (BR-104, D-089, D-090). Tek giriş noktası `requireCustomerAccess(context)` — **PHASE 07'de uygulandı** (yalnızca okuma: panel görüntüleme).
- PHASE 08 kapsamındaki müşteri yetkisi: görüntülemeye ek olarak kendi başvurusunda izinli statülerde PDF **yükleme/değiştirme** (`POST /api/portal/[context]/documents/[requirementId]/file`) ve yalnızca kendi `ACTIVE` dosyalarını **görüntüleme/indirme** (`GET /api/portal/[context]/files/[fileId]`). **PHASE 09:** incelemeye gönder/yeniden gönder ve izinli dosya kaldırma (`src/features/customer-portal/actions.ts` → `workflow/customer-entry.ts`; `requireCustomerAccess(contextId)` + kilit altında token/süre); yorumlar salt okunur (yazamaz — BR-122); evrak kararı ve statü geçişi yapamaz. (Önceki not: Yükleme, kaldırma, dosya görüntüleme ve gönderim PHASE 08/09'da (D-095 sözleşmesiyle).
- Müşteri oturumu personel paneline, personel action'larına veya Better Auth oturumuna erişim sağlamaz; personel oturumu müşteri kapsamını belirlemez (E2E).
- Müşteri yalnızca kendi başvurusunda: bilgileri ve statüyü görme, izinli durumlarda yükleme/değiştirme/kaldırma (BR-44), gönderme (BR-50), kendi `ACTIVE` dosyalarını görüntüleme/indirme, kendisine yazılan yorumları okuma.
- Müşteri dosya isteği: dosyanın `application_id`'si oturumla eşleşmiyorsa veya dosya `ACTIVE` değilse **404**. **PHASE 11 (D-135):** aynı kural `Range` (206/416) ve `HEAD` istekleri için de geçerlidir; yetkisiz/kapsam dışı istekte sağlayıcıya istek yapılmaz. Personel dosya route'u da `GET` + `HEAD` (aynı `getCurrentStaff()` kontrolü; iki hesap eşit).
- Müşteri DTO'ları whitelist alanlardan oluşur; iç notlar, personel adları, aktörler, gerekçeler, `rejection_reason` kodu, eski versiyonlar **hiçbir zaman** dahil edilmez (BR-121).

## 4. Uygulama Kuralları (kod)

1. Tek ortak personel kontrolü: `getCurrentStaff()` (oturum yoksa `null`) ve `requireStaff()` (yoksa `/login`'e yönlendirir; Route Handler'da 401). `requireAdmin()`, `requirePermission()`, `can()` veya rol bazlı guard **yoktur**.
2. Her Server Action / Route Handler / hassas veri okuyan Server Component kontrolü **kendi içinde** yapar. `proxy.ts`, layout, menü gizleme veya istemci kontrolü güvenlik sınırı değildir.
3. Akış: **(1) Zod doğrula → (2) personel/müşteri oturumunu sunucuda çöz → (3) kaynak kontrolü → (4) domain guard (kilit altında) → (5) transaction → (6) DTO** (OD-32: ayrı audit adımı yok).
4. İstemciden gelen kullanıcı ID'si, rol, `status`, `version`, `created_by` kabul edilmez (Zod `.strict()`); kayıtlardaki aktör kimliği yalnızca doğrulanmış oturumdan alınır.
5. Oturumu olmayan istek: sayfada `/login`'e yönlendirme, Route Handler'da 401. Müşteri için kapsam dışı kaynak = 404.
6. Testler: her korumalı giriş noktası için oturumsuz erişim reddi; her iki hesabın aynı kontrolden geçtiği; manipüle edilmiş rol/aktör bilgisinin etkisiz olduğu ([TESTING_STRATEGY.md](TESTING_STRATEGY.md)).

## 5. PHASE 12 Denetimi
Giriş noktası envanteri ve aktör × işlem sonuçları [SECURITY_AUDIT.md](SECURITY_AUDIT.md) §3–§4'tedir. Dosya uç noktalarının (GET/HEAD/Range) anonim, çapraz müşteri, çapraz oturum türü ve iptal senaryoları `security-audit.spec.ts` ile 4 tarayıcı projesinde doğrulandı; yetkisiz isteklerde sağlayıcıya istek yapılmadığı `file-delivery.test.ts` ile kanıtlandı. Matris değişmedi (eşit iki hesap, RBAC yok).

## 6. PHASE 12.1

- **Çalışma zamanı rolü (D-144, migration 0011 — izole + `neondb`, 2026-11-27):** `users`, `accounts`, `verifications` yalnızca SELECT. Personel hesabı oluşturma/değiştirme/silme ve credential değişikliği yalnızca operatör (sahip) bağlantısıyla yerel CLI'dan. Negatif testler: `privileges.test.ts`.
- **Müşteri girişi (D-141):** `GET /b/<token>` → yetki yok (genel sayfa); `POST /b/enter` → aynı köken + geçerli token → müşteri oturumu. Personel cookie'si müşteri kapsamını genişletmez; müşteri oturumu personel yetkisi vermez (`customer-link.spec.ts` C11).
- **Operatör komutları:** `ops:rate-limit-cleanup` (runtime, yalnızca süresi dolmuş satırlar) — uygulama içinde karşılığı yoktur. (`ops:post-restore` OD-27 ile kaldırıldı.)

## 7. PHASE 12.2 — Parçalı yükleme

| İşlem | Personel (iki hesap eşit) | Müşteri |
|---|---|---|
| Oturum başlatma | Mevcut yükleme kuralları (STAFF_UPLOADABLE) | Mevcut yükleme kuralları (CUSTOMER_UPLOADABLE), yalnızca oturum başvurusu |
| Parça / tamamlama / durum / iptal | Yalnızca KENDİ oturumu (diğer personel hesabının oturumu → 404) | Yalnızca kendi token'ının + oturum başvurusunun oturumu |
Oturum kimliği yetki değildir; her istek `getCurrentStaff()` / `requireCustomerAccess(context)` ile yeniden yetkilendirilir. Tamamlamada rezervasyon yetki/durum/sürümü kilit altında yeniden doğrular. Yeni rol/izin yok.
