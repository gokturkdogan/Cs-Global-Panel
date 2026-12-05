# Veritabanı Şeması

> PostgreSQL (Neon) + Drizzle ORM 0.45.4. **PHASE 02'de uygulandı:** şema `src/server/db/schema/*`, migration'lar `src/server/db/migrations/` (0000–0002). Uygulama ayrıntıları, invariant'lar ve yetkiler §9'da. Gerçek veritabanında doğrulama durumu: [PROJECT_STATE.md](PROJECT_STATE.md).
> İş kuralları: [BUSINESS_RULES.md](BUSINESS_RULES.md) · State machine: [STATE_TRANSITIONS.md](STATE_TRANSITIONS.md) · Silme: BR-150…BR-155
> Revizyon (2026-11-24, OD-01…OD-23): 23 → **17 tablo**. Değişiklik özeti §8'de. **PHASE 08 (migration 0005, D-102): 18 tablo** — `storage_quota_state` eklendi (§4.14), `application_document_files.storage_version_id` (§4.6). **PHASE 10 (migration 0007, D-115…D-117): 20 tablo** — `application_deletions` (§4.15), `application_deletion_objects` (§4.16), iç not idempotency (§4.9), silme koruma trigger'ı (§9.4). **PHASE 10.1 (migration 0008, D-121…D-126): 21 tablo**; PHASE 10.2 migration 0009 (`accounting_epoch`, §4.14); **PHASE 11 migration 0010 (D-138): yalnızca indeks** `audit_logs_occurred_at_id_idx` (§9.15) — `storage_write_attempts` (§4.17), `application_deletions.final_listing_started_at`, koruma v2 ve durum makinesi trigger'ları (§9.13). **OD-32 (migration 0014, D-162): 20 tablo** — `audit_logs` kaldırıldı (§4.13, §9.18). **OD-33 (migration 0015, D-163): 19 tablo** — `application_status_history` kaldırıldı (§4.10), `applications.cancelled_from_status` eklendi (§4.4, §9.19). **Migration 0016–0018 (D-168, D-169, D-177):** yeni statüler (`DS160`, `APPOINTMENT_ACCOUNT`, `VISA_FEE`, `APPOINTMENT_DATE`), `application_document_requirements.provided_by`, `applications.visa_fee_status`. **Migration 0019 (D-178): 20 tablo** — `application_appointment_accounts` (§4.18). **Migration 0020–0021 (D-184, D-185):** `applications.preferred_appointment_dates date[]` (tam 3), `applications.appointment_at`/`appointment_consulate`, `APPOINTMENT_BOOKING` statüsü, `application_document_requirements.staff_kind` (personel belgesi türü; kısmi UNIQUE `(application_id, staff_kind)`).

## 1. Genel Kurallar

| Konu | Karar |
|---|---|
| İsimlendirme | Tablo/kolon `snake_case`, çoğul. Drizzle TS tarafında `camelCase`; kolon adları şemada açıkça yazılır (`casing` seçeneğine bağlı değil — D-058). |
| PK (domain) | `uuid DEFAULT gen_random_uuid()` (D-007). |
| PK (Better Auth) | Kütüphanenin ürettiği `text` ID'ler (Better Auth varsayılan ID üretimi; `generateId` değiştirilmez). Domain → `users` FK'ları `text`. |
| PK (audit) | `bigint GENERATED ALWAYS AS IDENTITY`. |
| Public referans | `applications.application_number`. Personel URL'lerinde UUID; her istekte yetki kontrolü. |
| Statü/enum | `text` + `CHECK (col IN (...))` (PostgreSQL enum değil: değer ekleme/çıkarma basit migration'dır). Değer listeleri ve TS union tipleri tek kaynak `src/config/statuses.ts`. |
| Zaman | Tümü `timestamptz` UTC, `DEFAULT now()`; `updated_at` veritabanı trigger'ıyla güncellenir (D-058). Gösterim `Europe/Istanbul`. |
| Silme davranışı | Kullanıcılar ve hizmetler silinmez → FK `ON DELETE RESTRICT`. Başvuruya ait tüm alt kayıtlar `ON DELETE CASCADE` — **yalnızca personelin manuel silmesi** tetikler (BR-150; iki hesap eşit — OD-24). |
| Soft delete | Yok. Arşiv yok (OD-23). `deletion_requested_at` yalnızca devam eden gerçek silme işleminin işaretidir (BR-153), soft delete değildir. |
| Sabit limitler | Dosya tipi/boyutu/sayısı şemada **kolon değildir** (OD-16); `src/config/constants.ts` + DB kısıtları (tek aktif dosya). |
| Kişisel teknik veri | IP, hash'lenmiş IP, user-agent, cihaz/tarayıcı bilgisi **saklanmaz** (OD-09). |
| Optimistic locking | `applications.version`, `application_document_requirements.version`. |

## 2. ER Diyagramı

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o{ accounts : has
    users ||--o{ applications : "created_by"
    users ||--o{ document_reviews : reviews
    users ||--o{ document_comments : writes
    users ||--o{ application_internal_notes : writes

    services ||--o{ service_document_requirements : defines
    services ||--o{ applications : "for"

    applications ||--|{ application_document_requirements : "snapshot"
    service_document_requirements |o--o{ application_document_requirements : "source (nullable)"
    application_document_requirements ||--o{ application_document_files : "versions (max 1 ACTIVE)"
    application_document_requirements ||--o{ document_reviews : reviewed
    application_document_files ||--o{ document_reviews : "reviewed version"
    applications ||--o{ document_comments : has
    applications ||--o{ application_internal_notes : has
    applications ||--o{ application_access_tokens : "max 1 active"

    users {
        text id PK
        text username UK
        text email UK
        text role UK
    }
    services {
        uuid id PK
        text name UK
        boolean is_active
        int sort_order
    }
    service_document_requirements {
        uuid id PK
        uuid service_id FK
        text title
        boolean is_required
        boolean is_active
    }
    applications {
        uuid id PK
        text application_number UK
        text customer_first_name
        text customer_last_name
        text customer_phone_e164
        text customer_email
        uuid service_id FK
        text service_name_snapshot
        text status
        int version
        timestamptz deletion_requested_at
    }
    application_document_requirements {
        uuid id PK
        uuid application_id FK
        uuid source_requirement_id FK
        text title
        boolean is_required
        text status
        int version
    }
    application_document_files {
        uuid id PK
        uuid application_id FK
        uuid requirement_id FK
        text status
        int version_number
        text blob_pathname UK
    }
    document_reviews {
        uuid id PK
        uuid requirement_id FK
        uuid file_id FK
        text decision
        text customer_message
    }
    application_access_tokens {
        uuid id PK
        uuid application_id FK
        text token_hash UK
        text token_ciphertext
        timestamptz revoked_at
    }
    audit_logs {
        bigint id PK
        text action
        text actor_type
        text resource_type
        jsonb metadata
    }
```

İlişkisiz (diyagramda gösterilmeyen) tablolar: `verifications` (Better Auth), `application_number_counters`, `rate_limit_buckets`.

## 3. Better Auth Tabloları (4)

> Better Auth 1.7.27 (yalnızca username plugin — D-060/D-061). Adapter `schema: { user: users, session: sessions, account: accounts, verification: verifications }` ile çoğul tablo adlarını kullanır (PHASE 03'te gerçek veritabanında doğrulandı). **İki hesap modeli (OD-24):** en fazla bir `admin` ve bir `employee`.

### 3.1 `users`
| Kolon | Tip | Null | Default | Not |
|---|---|---|---|---|
| `id` | text | ✗ | Better Auth | PK |
| `name` | text | ✗ | | Ad Soyad |
| `email` | text | ✗ | | UNIQUE. Better Auth zorunlu kılar; sistem e-posta göndermez (OD-08). CHECK `email = id || '@staff.invalid'` — kişisel veri değil, değişmez (D-061). |
| `email_verified` | boolean | ✗ | false | Kullanılmaz |
| `image` | text | ✓ | | Kullanılmaz |
| `username` | text | ✗ | | UNIQUE, NOT NULL, CHECK `^[a-z0-9_.]{3,30}$` (küçük harfe normalize). Tek giriş yolu. |
| `display_username` | text | ✓ | | Plugin alanı |
| `role` | text | ✗ | — | CHECK `IN ('admin','employee')` + **UNIQUE** (`users_one_account_per_role`) → en fazla iki hesap (OD-24). Yetki farkı yok; yalnızca hesap türü. |
| `created_at` / `updated_at` | timestamptz | ✗ | now() | |

`must_change_password`, `banned`, `ban_reason`, `ban_expires` **kaldırıldı** (OD-11, OD-24 — pasifleştirme yok; migration 0003). Silme: yapılmaz (runtime rolünde `users` DELETE yetkisi yok).

### 3.2 `sessions`
`id` PK, `token` UNIQUE, `user_id` FK CASCADE, `expires_at`, `ip_address` (✓), `user_agent` (✓), `created_at`, `updated_at`. `impersonated_by` kaldırıldı (migration 0003).
**OD-09 kısıtı:** `CHECK (ip_address IS NULL AND user_agent IS NULL)` — kütüphane bu alanlara değer yazmaya çalışırsa kayıt **başarısız olur** (sessiz veri toplama yerine görünür hata). Doldurulmaması için yapılandırma: SECURITY §2. Süresi dolan oturumlar günlük temizlik işiyle silinir.

### 3.3 `accounts`
`id` PK, `account_id`, `provider_id` (`credential`), `user_id` FK CASCADE, `password` (scrypt hash), OAuth alanları (null), `created_at`, `updated_at`.

### 3.4 `verifications`
`id`, `identifier`, `value`, `expires_at`, `created_at`, `updated_at`. Kütüphanenin çekirdek tablosu; e-posta akışı olmadığından fiilen boş kalması beklenir.

Better Auth `rateLimit` tablosu **oluşturulmaz**: `disableIpTracking` yerleşik HTTP rate limiter'ı kapattığı için giriş sınırlaması `rate_limit_buckets` ile yapılır (SECURITY §2).

## 4. Domain Tabloları (14 — OD-31 ile 2 tablo kaldırıldı)

> **OD-31 (2026-11-29, migration 0013):** §4.1 `services` ve §4.2 `service_document_requirements` **kaldırıldı** — hizmetler ve evrak listeleri kod içindedir (`src/config/service-catalog.ts`). Aşağıdaki iki tablo tanımı geçmiş için korunur. Başvuru `service_id` yerine `service_key` taşır (§4.4); `application_document_requirements.source_requirement_id` kaldırıldı.

### 4.1 `services` (KALDIRILDI — OD-31)
| Kolon | Tip | Null | Default | Kısıt |
|---|---|---|---|---|
| `id` | uuid | ✗ | gen | PK |
| `name` | text | ✗ | | 2–150; UNIQUE INDEX `lower(name)` |
| `description` | text | ✓ | | ≤2000 |
| `is_active` | boolean | ✗ | true | |
| `sort_order` | integer | ✗ | 0 | Yeni kayıtta `max+10`; hizmet listesi ada göre sıralanır (D-072) |
| `version` | integer | ✗ | 1 | CHECK `>= 1`; optimistic lock (migration 0004, D-074) |
| `created_by_user_id` / `updated_by_user_id` | text | ✓ / ✓ | | FK users RESTRICT. NULL = sistem/seed kaydı (D-053); personel işlemlerinde uygulama zorunlu doldurur (PHASE 05'te uygulandı) |
| `created_at` / `updated_at` | timestamptz | ✗ | now() | |

Index `(is_active, sort_order)`. Silme yok (BR-22).

### 4.2 `service_document_requirements` (şablon — KALDIRILDI, OD-31)
| Kolon | Tip | Null | Default | Kısıt |
|---|---|---|---|---|
| `id` | uuid | ✗ | gen | PK |
| `service_id` | uuid | ✗ | | FK services RESTRICT |
| `title` | text | ✗ | | 2–150 |
| `description` | text | ✓ | | ≤2000 |
| `instructions` | text | ✓ | | ≤4000, düz metin |
| `is_required` | boolean | ✗ | true | |
| `sort_order` | integer | ✗ | 0 | |
| `is_active` | boolean | ✗ | true | |
| `version` | integer | ✗ | 1 | CHECK `>= 1`; optimistic lock; sıralama artırmaz (migration 0004, D-074) |
| `created_by_user_id` / `updated_by_user_id` | text | ✓ / ✓ | | FK users RESTRICT (D-053) |
| `created_at` / `updated_at` | timestamptz | ✗ | now() | |

Index `(service_id, is_active, sort_order)`. Sıra: `ORDER BY sort_order, created_at, id` (belirleyici); `sort_order` benzersiz değildir, taşıma 10'ar yeniden numaralar (D-075). **Kaldırılan alanlar:** `allowed_mime_type`, `max_file_size_bytes`, `max_file_count` (OD-16).

### 4.3 `application_number_counters`
`year smallint PK`, `last_value integer NOT NULL`. Başvuru transaction'ında:
```sql
INSERT INTO application_number_counters (year, last_value) VALUES ($1, 1)
ON CONFLICT (year) DO UPDATE SET last_value = application_number_counters.last_value + 1
RETURNING last_value;
```
Satır kilidi eşzamanlı oluşturmaları sıraya koyar; geri alınan transaction sayacı da geri alır (D-008).

### 4.4 `applications` (müşteri bilgileri dahil — OD-10)
| Kolon | Tip | Null | Default | Kısıt / Not |
|---|---|---|---|---|
| `id` | uuid | ✗ | gen | PK |
| `application_number` | text | ✗ | | UNIQUE; CHECK `~ '^CS-[0-9]{4}-[0-9]{6,}$'` |
| `customer_first_name` | text | ✗ | | 1–100 |
| `customer_last_name` | text | ✗ | | 1–100 |
| `customer_phone_e164` | text | ✗ | | CHECK `~ '^\+[1-9][0-9]{7,14}$'`; **UNIQUE değil** |
| `customer_email` | text | ✗ | | Normalize, ≤254; **UNIQUE değil** |
| `search_text` | text | ✗ | | BR-80 (uygulama üretir) |
| `service_key` | text | ✗ | | Kod içi katalog anahtarı (OD-31; migration 0013 — eskiden `service_id` FK services). CHECK ≤200 + `^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*$`; katalogda seçilebilir olduğu uygulamada doğrulanır |
| `visa_fee_status` | text | ✓ | | D-177 (migration 0018): Vize Harcı alt statüsü — `CUSTOMER_UNREACHABLE` / `PAYMENT_PENDING` / `PAYMENT_COMPLETED` (CHECK); yalnızca `VISA_FEE`'de personel yazar; T16 guard'ı |
| `cancelled_from_status` | text | ✓ | OD-33 (migration 0015): T7 anındaki statü — T8 hedefi; yalnızca `status = CANCELLED` iken dolu, değer iptal edilebilir 5 statüden biri (CHECK `applications_cancelled_from_status_check`); T8'de temizlenir |
| `service_name_snapshot` | text | ✗ | | Oluşturma anındaki hizmet adı |
| `status` | text | ✗ | `'AWAITING_DOCUMENTS'` | CHECK 7 değer |
| `status_changed_at` | timestamptz | ✗ | now() | |
| `submitted_at` | timestamptz | ✓ | | Son gönderim |
| `created_by_user_id` | text | ✗ | | FK users RESTRICT |
| `updated_by_user_id` | text | ✓ | | FK users RESTRICT |
| `idempotency_key` | uuid | ✓ | | UNIQUE (form tekrar gönderimine karşı) |
| `version` | integer | ✗ | 1 | Optimistic lock |
| `deletion_requested_at` | timestamptz | ✓ | | BR-153 — dolu ise başvuru **tüm okumalarda erişilemez** |
| `deletion_requested_by_user_id` | text | ✓ | | FK users RESTRICT |
| `created_at` / `updated_at` | timestamptz | ✗ | now() | |

Index:
- `(created_at DESC)` — varsayılan liste
- `(status, created_at DESC)` — statü filtresi + dashboard sayaçları
- `(service_key, created_at DESC)` — hizmet filtresi (OD-31; eski `(service_id, …)` kaldırıldı)
- `(customer_phone_e164)`, `(customer_email)` — arama
- `GIN (search_text gin_trgm_ops)` — `pg_trgm` (Neon desteği PHASE 02'de doğrulanır; yoksa btree + `ILIKE 'prefix%'` yedek)
- `(deletion_requested_at) WHERE deletion_requested_at IS NOT NULL` — yarım kalan silmeleri bulmak

**Kaldırılan alanlar:** `customer_id`, `assigned_user_id`, `archived_at`, `archived_by_user_id`, `terminal_at`.

### 4.5 `application_document_requirements` (snapshot + statü)
| Kolon | Tip | Null | Default | Kısıt / Not |
|---|---|---|---|---|
| `id` | uuid | ✗ | gen | PK |
| `application_id` | uuid | ✗ | | FK applications CASCADE |
| `source_requirement_id` | uuid | ✓ | | FK service_document_requirements SET NULL |
| `title`, `description`, `instructions`, `is_required`, `sort_order` | | | | **Snapshot** — §4.2 kısıtları |
| `provided_by` | text | ✗ | `CUSTOMER` | CHECK `CUSTOMER`/`STAFF` (D-168, migration 0016). `STAFF`: personelin yüklediği, müşterinin yalnızca indirdiği belge (DS-160 onay belgesi); müşteri guard'larına ve ilerlemeye girmez |
| `status` | text | ✗ | `'NOT_UPLOADED'` | CHECK 5 değer |
| `status_changed_at` | timestamptz | ✗ | now() | |
| `version` | integer | ✗ | 1 | Optimistic lock; her dosya aktivasyonunda ve kararda artar |
| `created_at` / `updated_at` | timestamptz | ✗ | now() | |

Index `(application_id, sort_order)`. **Kaldırılan alanlar:** `allowed_mime_type`, `max_file_size_bytes`, `max_file_count`, `added_after_creation`.

### 4.6 `application_document_files` (versiyonlar)
| Kolon | Tip | Null | Default | Kısıt / Not |
|---|---|---|---|---|
| `id` | uuid | ✗ | gen | PK |
| `application_id` | uuid | ✗ | | FK applications CASCADE (yetki sorgusu için denormalize) |
| `requirement_id` | uuid | ✗ | | FK application_document_requirements CASCADE |
| `status` | text | ✗ | `'UPLOAD_PENDING'` | CHECK `IN ('UPLOAD_PENDING','VALIDATING','ACTIVE','SUPERSEDED','REMOVED','REJECTED','EXPIRED')` |
| `version_number` | integer | ✓ | | Aktif olunca atanır (BR-71) |
| `blob_pathname` | text | ✗ | | UNIQUE. Storage nesne anahtarı (ad tarihsel; sağlayıcıdan bağımsız): `applications/{applicationId}/{requirementId}/{fileId}.pdf` — kişisel veri yok |
| `storage_version_id` | text | ✓ | | **PHASE 08 (0005):** sağlayıcı fiziksel versiyon kimliği (B2 `x-amz-version-id`), 1–255; `ACTIVE` için zorunlu (CHECK). Görüntüleme tam bu versiyonu okur; temizlik versiyona özgü siler |
| `original_filename` | text | ✗ | | Sanitize, ≤200 |
| `size_bytes` | integer | ✓ | | Sunucuda okunan gerçek bayt sayısı (rezervasyonda yazılır — kotaya dahil); CHECK `0 < size_bytes <= 10485760` |
| `sha256` | text | ✓ | | Sunucuda gerçek baytlardan (D-107); rezervasyonda yazılır |
| `rejection_reason` | text | ✓ | | `NOT_PDF`, `ACTIVE_CONTENT`, `EMBEDDED_FILE`, `ENCRYPTED`, `MALFORMED`, `TOO_LARGE`, `RESOURCE_LIMIT`, `STATE_CHANGED`, `VALIDATION_ERROR` — personel içi |
| `uploaded_by_actor_type` | text | ✗ | | CHECK `IN ('USER','CUSTOMER')` |
| `uploaded_by_user_id` | text | ✓ | | FK users RESTRICT |
| `uploaded_by_access_token_id` | uuid | ✓ | | Bileşik FK `(uploaded_by_access_token_id, application_id)` → tokens, **ON DELETE CASCADE** (0005; önceden NO ACTION — başvuru silmede zincirleme silmeyi düşürüyordu, D-102) |
| `upload_expires_at` | timestamptz | ✗ | | Rezervasyon süresi (15 dk); dolmuş `UPLOAD_PENDING` temizlikte `EXPIRED` |
| `uploaded_at` | timestamptz | ✓ | | Storage yazımı + aktivasyon |
| `activated_at` | timestamptz | ✓ | | ACTIVE oldu |
| `ended_at` | timestamptz | ✓ | | SUPERSEDED / REMOVED oldu |
| `ended_by_actor_type` / `ended_by_user_id` | text | ✓ | | Kaldıran/değiştiren |
| `blob_deleted_at` | timestamptz | ✓ | | Tüm fiziksel versiyonlar silindi ve doğrulandı (REJECTED/EXPIRED). Kota: `blob_deleted_at IS NULL` kayıtlar sayılır (D-101) |
| `created_at` | timestamptz | ✗ | now() | |

Kısıtlar ve index'ler:
- **Tek aktif PDF:** `UNIQUE (requirement_id) WHERE status = 'ACTIVE'` (OD-16)
- **Tek devam eden yükleme:** `UNIQUE (requirement_id) WHERE status IN ('UPLOAD_PENDING','VALIDATING')`
- `UNIQUE (requirement_id, version_number) WHERE version_number IS NOT NULL`
- CHECK `(uploaded_by_actor_type = 'USER') = (uploaded_by_user_id IS NOT NULL)`
- CHECK `(status IN ('ACTIVE','SUPERSEDED','REMOVED')) = (version_number IS NOT NULL)`
- `(status, upload_expires_at) WHERE status = 'UPLOAD_PENDING'` — teknik temizlik
- `(application_id)` — silme ve yetki

`mime_type` kolonu yoktur: kabul edilen tek tip `application/pdf`'tir ve doğrulama ile garanti edilir.

### 4.7 `document_reviews`
| Kolon | Tip | Null | Kısıt |
|---|---|---|---|
| `id` | uuid | ✗ | PK |
| `application_id` | uuid | ✗ | FK CASCADE |
| `requirement_id` | uuid | ✗ | FK CASCADE |
| `file_id` | uuid | ✗ | FK application_document_files CASCADE — **incelenen versiyon** (BR-57) |
| `decision` | text | ✗ | CHECK `IN ('APPROVED','REVISION_REQUIRED')` |
| `customer_message` | text | ✓ | CHECK `decision <> 'REVISION_REQUIRED' OR char_length(customer_message) BETWEEN 10 AND 1000` |
| `reviewed_by_user_id` | text | ✗ | FK users RESTRICT |
| `created_at` | timestamptz | ✗ | now() |

Index `(requirement_id, created_at DESC)`. Immutable. Tek aktif dosya kuralıyla `document_review_files` bağlantı tablosu gereksizleşti (D-034).

### 4.8 `document_comments` (müşteriye görünür)
`id` uuid PK · `application_id` FK CASCADE · `requirement_id` FK CASCADE ✓ (null = başvuru geneli) · `body` text 1–2000 · `author_user_id` FK RESTRICT · `created_at`. Index `(application_id, created_at)`. Immutable.

### 4.9 `application_internal_notes` (yalnızca personel)
`id` uuid PK · `application_id` FK CASCADE · `requirement_id` FK CASCADE ✓ · `body` text 1–5000 · `author_user_id` FK RESTRICT · `idempotency_key` uuid UNIQUE ✓ (PHASE 10, D-115) · `payload_hash` text ✓ (SHA-256; anahtarla birlikte dolu/boş — CHECK `app_internal_notes_idempotency_check`) · `created_at`. Index `(application_id, created_at)`. Immutable (runtime: SELECT, INSERT). Müşteri yolu kodundan erişilmez (BR-121, ESLint). Notlar başvuru detayındaki "Şirket İçi Notlar" bölümünden eklenir (PHASE 10); başvuru oluşturma formunda not alanı yoktur (PHASE 06).

### 4.15 `application_deletions` (PHASE 10 — migration 0007, D-116)
| Kolon | Tip | Null | Not |
|---|---|---|---|
| `application_id` | uuid | ✗ | PK, FK applications **CASCADE** (başvuruyla birlikte silinir) |
| `reason` | text | ✗ | 1–1000, personel içi; audit'e yazılmaz |
| `requested_by_user_id` | text | ✗ | FK users RESTRICT |
| `settle_after` | timestamptz | ✗ | PHASE 10.1'den itibaren yalnızca bilgi amaçlı (= talep zamanı); güvenlik koşulu değildir (D-124) |
| `final_listing_started_at` | timestamptz | ✓ | PHASE 10.1: sonlandırmayı mümkün kılan eksiksiz boş listelemenin başlangıcı; tüm yazım girişimleri bundan önce çözülmüş olmalı (D-124, D-125) |
| `inventory_completed_at` | timestamptz | ✓ | İlk eksiksiz önek listelemesi |
| `storage_verified_at` | timestamptz | ✓ | Önekte fiziksel versiyon kalmadığı doğrulandı (sonlandırma TX'inde) |
| `attempt_count` / `last_attempt_at` | integer / timestamptz | ✗ / ✓ | Adım sayısı |
| `last_error` | text | ✓ | CHECK `DELETION_ERROR_CODES` (güvenli kod) |
| `lease_id` / `lease_expires_at` | uuid / timestamptz | ✓ | Tek adım kirası; ikisi birlikte dolu/boş (CHECK) |
| `created_at` / `updated_at` | timestamptz | ✗ | `updated_at` trigger |

### 4.16 `application_deletion_objects` (PHASE 10 — migration 0007, D-116)
`id` uuid PK · `application_id` FK → `application_deletions` **CASCADE** · `object_key` (CHECK: `applications/{application_id}/{requirement}/{file_id}.pdf`) · `version_id` (1–255) · `size_bytes` bigint ≥ 0 · `is_delete_marker` · `file_id` (sahiplik doğrulanmış dosya kaydı) · `state` `PENDING`/`DELETED` · `attempts` · `last_error` · `discovered_at` · `deleted_at` (`state = DELETED` ⇔ dolu). UNIQUE `(object_key, version_id)`; index `(application_id, state)`. `DELETED` yalnızca eksiksiz listelemede yokluk görülünce yazılır.

Runtime rolü: her iki tabloda `SELECT, INSERT, UPDATE` — DELETE yok (yalnızca başvuruyla CASCADE).

### 4.17 `storage_write_attempts` (PHASE 10.1 — migration 0008, D-121…D-123)
| Kolon | Tip | Null | Not |
|---|---|---|---|
| `id` | uuid | ✗ | PK — fiziksel PUT girişiminin dayanıklı kimliği |
| `application_id` | uuid | ✗ | FK applications CASCADE |
| `file_id` | uuid | ✗ | FK application_document_files CASCADE |
| `object_key` | text | ✗ | CHECK `applications/{application_id}/%/{file_id}.pdf` |
| `state` | text | ✗ | `ADMITTED` / `IN_PROGRESS` / `CONFIRMED` / `FAILED` / `FENCED` / `UNKNOWN` |
| `outcome` | text | ✓ | `PROVIDER_CONFIRMED`, `OBSERVED`, `NOT_SENT`, `FENCED_BY_DELETION`, `RESERVATION_EXPIRED`, `RESPONSE_LOST`, `PROVIDER_ERROR`, `NO_VERSION_ID`, `INTEGRITY_MISMATCH` |
| `version_id` | text | ✓ | `CONFIRMED` ⇔ dolu; UNIQUE `(object_key, version_id)` (bir versiyon tek girişime atanır) |
| `admitted_at` / `started_at` / `settled_at` | timestamptz | ✗ / ✓ / ✓ | `started_at` boş ⇔ `ADMITTED`/`FENCED`; `settled_at` dolu ⇔ çözülmüş |

CHECK: `FAILED` ⇒ `outcome = NOT_SENT`. Index `(application_id, state)`, `(file_id)`. Trigger `storage_write_attempts_guard_update` (tüm roller): kimlik alanları değişmez; yalnızca `ADMITTED→IN_PROGRESS|FENCED`, `IN_PROGRESS→CONFIRMED|FAILED|UNKNOWN`, `UNKNOWN→CONFIRMED`. Runtime: `SELECT, INSERT, UPDATE` (DELETE yok).

### 4.10 `application_status_history` (KALDIRILDI — OD-33)

> **OD-33 (2026-11-30, migration 0015):** tablo kaldırıldı; T8 hedefi `applications.cancelled_from_status`'ta (§4.4). Aşağıdaki tanım geçmiş için korunur.

| Kolon | Tip | Null | Kısıt |
|---|---|---|---|
| `id` | uuid | ✗ | PK |
| `application_id` | uuid | ✗ | FK CASCADE |
| `from_status` | text | ✓ | NULL = oluşturma |
| `to_status` | text | ✗ | CHECK 7 değer |
| `transition_code` | text | ✗ | `CREATE`, `SUBMIT`, …, `REVERT_FOR_REVISION` (T-kodları) |
| `actor_type` | text | ✗ | CHECK `IN ('USER','CUSTOMER')` |
| `actor_user_id` | text | ✓ | FK users RESTRICT |
| `actor_access_token_id` | uuid | ✓ | Bileşik FK `(actor_access_token_id, application_id)` → tokens, NO ACTION (D-052) |
| `on_behalf_of_customer` | boolean | ✗ | false |
| `reason` | text | ✓ | ≤1000; personel içi; T7–T12'de zorunlu (CHECK `transition_code NOT IN (...) OR reason IS NOT NULL`) |
| `created_at` | timestamptz | ✗ | now() |

CHECK `(actor_type = 'USER') = (actor_user_id IS NOT NULL)`; `on_behalf_of_customer → actor_type = 'USER'`. Index `(application_id, created_at)`.
T8 hedefi: `SELECT from_status FROM application_status_history WHERE application_id = $1 AND to_status = 'CANCELLED' ORDER BY created_at DESC LIMIT 1`.

### 4.11 `application_access_tokens`
| Kolon | Tip | Null | Not |
|---|---|---|---|
| `id` | uuid | ✗ | PK |
| `application_id` | uuid | ✗ | FK CASCADE |
| `token_hash` | text | ✗ | UNIQUE. `HMAC-SHA256(ACCESS_TOKEN_HMAC_KEY, token)` hex — doğrulama |
| `token_ciphertext` | text | ✗ | AES-256-GCM (`v1:<keyId>:<iv>:<ct>:<tag>`, AAD = `application_id`) — tekrar görüntüleme (OD-19) |
| `encryption_key_id` | text | ✗ | Anahtar rotasyonu |
| `revoked_at` | timestamptz | ✓ | |
| `revoked_by_user_id` | text | ✓ | FK users RESTRICT |
| `revoke_reason` | text | ✓ | CHECK `IN ('ROTATED','REVOKED','APPLICATION_DELETION')` |
| `created_by_user_id` | text | ✗ | FK users RESTRICT |
| `created_at` | timestamptz | ✗ | now() |

**Tek aktif bağlantı (OD-18):** `UNIQUE (application_id) WHERE revoked_at IS NULL` + yenileme transaction'ında `applications FOR UPDATE` kilidi. Eşzamanlı iki yenileme isteğinden ikincisi kilidi bekler, ardından `expectedVersion`/güncel token kontrolünde ya kendi yenilemesini sırayla yapar ya da reddedilir; her durumda **en fazla bir** aktif satır kalır (constraint son savunma).
**Kaldırılan alanlar:** `expires_at` (OD-04), `last_used_at` (GET isteği veri değiştirmesin — BR-105). Düz token hiçbir kolonda yoktur.

### 4.12 `rate_limit_buckets` (kısa ömürlü teknik anahtarlar)
| Kolon | Tip | Not |
|---|---|---|
| `key` | text PK | Ör. `login:ip:<hmac>`, `login:user:<hmac(username)>`, `link:ip:<hmac>`, `upload:actor:<id>`, `file:actor:<id>` |
| `window_started_at` | timestamptz | |
| `count` | integer | |
| `expires_at` | timestamptz | Pencere sonu. Index; süresi dolan satırlar aynı anahtarın sonraki isteğinde üzerine yazılır ve günlük temizlikte silinir |

OD-09 istisnası: IP'den türetilen anahtarlar yalnızca HMAC'lenmiş, pencere süresiyle sınırlı **teknik** verilerdir; audit veya kullanıcı izleme için kullanılmaz, başka tabloya kopyalanmaz. Ömür: pencere süresi + en fazla ~24 saat (günlük temizlik).

### 4.14 `storage_quota_state` (PHASE 08 — migration 0005, D-101)
| Kolon | Tip | Null | Default | Kısıt / Not |
|---|---|---|---|---|
| `id` | smallint | ✗ | | PK, CHECK `id = 1` (tek satır; migration ile eklenir) |
| `untracked_bytes` | bigint | ✗ | 0 | CHECK ≥ 0. `storage:reconcile --apply` ile: DB kaydına eşlenemeyen fiziksel kullanım |
| `reconciled_at` | timestamptz | ✓ | | Son mutabakat |
| `accounting_epoch` | bigint | ✗ | 0 | PHASE 10.2 (D-130): CHECK ≥ 0. Fiziksel silme/kayıt sonlandırmada artar; mutabakat yalnızca değişmemişse yazar |
| `updated_at` | timestamptz | ✗ | now() | trigger |

Global kota kilidi: rezervasyon transaction'ı bu satırı `FOR UPDATE` kilitler (kilit sırası: applications → requirements → files → storage_quota_state). Kullanım miktarı burada tutulmaz (dosya metadata'sından hesaplanır). Runtime rolü: yalnızca `SELECT, UPDATE` (satır ekleyemez/silemez).

### 4.15 `upload_sessions` (PHASE 12.2 — migration 0012, D-152…D-156)
Parçalı yükleme oturumu (geçici). Alanlar: `id` (UUIDv4, sunucu), `application_id`, `requirement_id` (bileşik FK evrak+başvuru, CASCADE), `actor_type` + `actor_user_id` | `actor_access_token_id` (bileşik FK token+başvuru, CASCADE), `state` (OPEN/FINALIZING/COMPLETED/FAILED/CANCELLED/EXPIRED), `expected_version`, `filename` (yalnızca OPEN/FINALIZING'de dolu), `declared_size_bytes` (4 000 001…10 485 760), `chunk_count` (= ⌈boyut/3 999 972⌉, 2…3 — D-157), `sha256` (istemci beyanı: tüm dosyanın düz metin SHA-256'sı; `application_document_files.sha256` ile aynı bilgi), `file_id` (tamamlamada ayrılan dosya kimliği; FK yok), `result_code`, `result_pdf_reason`, `expires_at`, `claimed_at`, `finished_at`, `created_at`. Kısmi benzersiz indeks: `(application_id, coalesce(actor_user_id, actor_access_token_id::text)) WHERE state IN ('OPEN','FINALIZING')`. Trigger `upload_sessions_guard_update`: kimlik alanları değişmez; yalnızca OPEN → FINALIZING|FAILED|CANCELLED|EXPIRED ve FINALIZING → COMPLETED|FAILED.

### 4.16 `upload_session_chunks` (PHASE 12.2 — migration 0012)
Geçici, **şifreli** parça içeriği (D-157): PK `(session_id, chunk_index)`, `size_bytes` (düz metin dilim 1…3 999 972), `sha256` (aktarılan şifreli gövdenin özeti — düz metin özeti değil), `nonce bytea` (12 bayt, CHECK; `(session_id, nonce)` benzersiz), `content bytea` (AES-256-GCM şifreli metin + 16 baytlık etiket; `octet_length(content) = size_bytes + 16`; `STORAGE EXTERNAL`), `created_at`. Anahtar hiçbir tabloda yoktur. Trigger `upload_session_chunks_guard_insert`: yalnızca süresi dolmamış OPEN oturuma; indeks < parça sayısı; boyut = beyan edilen boyuttan hesaplanan değer (3 999 972'lik dilimler). Runtime rolünün UPDATE yetkisi yoktur.

### 4.18 `application_appointment_accounts` (migration 0019, D-178)
Personelin müşteri adına ABD vize randevu sisteminde oluşturduğu hesap — başvuru başına tek satır. PK/FK `application_id` → `applications` **ON DELETE CASCADE**; `username` (1–100), `email` (3–254), `given_name`, `surname` (1–100), `security_question_1…3` (1–200) düz metin; **şifre ve üç güvenlik cevabı yalnızca** `secrets_ciphertext` içinde (AES-256-GCM, `v1:<keyId>:<iv>:<ct>:<tag>`; anahtar `ACCESS_TOKEN_ENCRYPTION_KEYS`'ten HKDF-SHA256 ile amaca özgü türetilir, AAD = başvuru kimliği — `src/server/appointment-account/crypto.ts`). `updated_by_user_id` FK users RESTRICT, `created_at`/`updated_at` (uygulama yazar). Runtime: SELECT, INSERT, UPDATE (DELETE yok — yalnızca CASCADE). Müşteri yolu bu tabloyu içe aktaramaz (ESLint).

### 4.13 `audit_logs` (KALDIRILDI — OD-32)

> **OD-32 (2026-11-30, migration 0014):** Tablo, `audit_logs_block_*` trigger'ları ve `audit_logs_block_mutation()` fonksiyonu kaldırıldı; uygulama ayrı işlem kaydı tutmaz. Aşağıdaki tanım geçmiş için korunur.

| Kolon | Tip | Null | Not |
|---|---|---|---|
| `id` | bigint identity | ✗ | PK |
| `occurred_at` | timestamptz | ✗ | now() |
| `action` | text | ✗ | [SECURITY.md](SECURITY.md) §8 |
| `actor_type` | text | ✗ | `USER` / `CUSTOMER` / `SYSTEM` / `ANONYMOUS` |
| `actor_user_id` | text | ✓ | FK yok |
| `actor_access_token_id` | uuid | ✓ | FK yok |
| `resource_type` | text | ✗ | `application`, `document`, `file`, `user`, `service`, `document_template`, `access_link`, `session` |
| `resource_id` | text | ✓ | |
| `application_id` | uuid | ✓ | FK yok — başvuru silinse de minimum kayıt kalır |
| `metadata` | jsonb | ✗ | `'{}'`; whitelist anahtarlar; PII/token/şifre yok |

IP / user-agent / `ip_hash` / `request_id` kolonları **yoktur** (OD-09). Index: `(occurred_at DESC)`, `(action, occurred_at DESC)`, `(actor_user_id, occurred_at DESC)`, `(application_id, occurred_at DESC)`.
**Değiştirilemezlik (D-039):** uygulama runtime rolü yalnızca `INSERT, SELECT` (`REVOKE UPDATE, DELETE, TRUNCATE`) + `BEFORE UPDATE OR DELETE` trigger'ı hata fırlatır. Otomatik saklama/silme işi **yoktur** (OD-06). Neon'da SQL ile oluşturulan rolün `neon_superuser` üyeliği almadığı dokümandan doğrulandı (D-054). Metadata CHECK'i yalnızca izinli üst düzey anahtarları kabul eder (`src/config/statuses.ts` → `AUDIT_METADATA_KEYS`).

## 5. Normalizasyon ve Arama
- Telefon: E.164 (BR-07); arama girdisi de normalize edilir.
- E-posta: lowercase + trim (BR-08).
- Türkçe arama: `src/lib/search.ts` (yazma + sorgu tarafında aynı fonksiyon).
- Liste: `applications JOIN services` gereksiz — `service_name_snapshot` kullanılır; tek tablo sorgusu + `LIMIT/OFFSET` (≤50) + `COUNT(*)`. Evrak özetleri tek aggregate alt sorgu. N+1 yok.
- Tüm sorgular `deletion_requested_at IS NULL` filtresi içerir (silme sürecindeki başvuruları bulan ayrı personel sorgusu hariç).

## 6. Transaction Sınırları

| İşlem | İçerik | Kilit |
|---|---|---|
| Başvuru oluştur | sayaç, başvuru (müşteri bilgileri dahil), snapshot, token | sayaç satırı; `idempotency_key` |
| Gönder (T1/T4) | başvuru, evrak statüleri, geçmiş | `applications FOR UPDATE` + version |
| Evrak kararı (D4–D6) | review (`file_id`), evrak statüsü | `applications FOR SHARE` + requirement `FOR UPDATE` + aktif dosya eşleşmesi + version |
| Statü geçişi (T2–T12) | başvuru, geçmiş, (T12: seçilen evraklar + review), (T7: devam eden yüklemeler `EXPIRED`) | `applications FOR UPDATE` + version |
| Upload token | önceki pending'i `EXPIRED`, yeni `UPLOAD_PENDING` | requirement `FOR UPDATE` |
| Upload claim | `UPLOAD_PENDING → VALIDATING` | file `FOR UPDATE` |
| Aktivasyon | BR-45 kontrolü, eski ACTIVE → SUPERSEDED, yeni → ACTIVE + version_number, evrak statüsü (D1/D7/D9) | `applications FOR SHARE` → requirement `FOR UPDATE` → files |
| Bağlantı yenile/iptal | eski token revoke (+ yeni token) | `applications FOR UPDATE` |
| Silme aşama 1 | `deletion_requested_at`, aktif token revoke, devam eden yüklemeler `EXPIRED` | `applications FOR UPDATE` |
| Silme aşama 2 | başvuru satırını sil (CASCADE) | `applications FOR UPDATE` |
| Şablon mutasyonları (PHASE 05) | hizmet/evrak alanı, aktiflik, sıra, audit | `services FOR NO KEY UPDATE` → `service_document_requirements FOR UPDATE` + `version` (D-074) |
| Başvuru snapshot'ı (PHASE 06 sözleşmesi) | aktif şablonların kopyası | `services FOR SHARE` (başvuru kilitlerinden önce) → şablonları belirleyici sırada oku |

Transaction içinde ağ çağrısı yok (storage ve PDF doğrulama dışarıda); kilit sırası **applications → requirements → files → storage_quota_state** (PHASE 08). Şablon tabloları (`services → service_document_requirements`) bu zincirden önce gelir; başvuru tarafındaki işlemler şablon kilidi almaz (snapshot hariç).

## 7. Migration Stratejisi (PHASE 02 — uygulandı, D-056)
- `pnpm db:generate` (`drizzle-kit generate`) → SQL migration'lar repoya; SQL her seferinde incelenir. `push` hiçbir ortamda kullanılmaz.
- CHECK, partial unique index ve bileşik FK'lar Drizzle şemasından üretilir; extension, trigger, fonksiyon ve GRANT/REVOKE elle yazılan migration'lardadır (`--custom`).
- Uygulama: `pnpm db:migrate` — pooler olmayan URL, sahip rol, tek transaction; önce `pnpm db:init` (runtime rolü). Tek veritabanı (D-059).
- Uygulanmış migration dosyası **değiştirilmez**; düzeltme yeni migration ile yapılır. Yeni tablo ekleyen migration GRANT'larını da içerir (integration testi yakalar).
- Expand → migrate → contract. `db:reset` / `db:drop` / `DROP SCHEMA` kullanılmaz.

## 8. Önceki ve Yeni Model Farkı

| | Önceki (ilk PHASE 00) | Yeni |
|---|---|---|
| Tablo sayısı | **23** (Better Auth 5 + domain 18) | **17** (Better Auth 4 + domain 13) |
| Kaldırılan tablolar | — | `customers`, `customer_otp_challenges`, `customer_sessions`, `document_review_files`, `system_settings`, Better Auth `rate_limits` |
| Müşteri bilgisi | `customers` tablosu, `applications.customer_id` | `applications.customer_*` kolonları |
| Müşteri oturumu | `customer_sessions` tablosu | İmzalı cookie + her istekte token durumu kontrolü (D-032) |
| Dosya modeli | çoklu dosya, `upload_status` + `scan_status` iki eksen | tek aktif dosya, tek `status` ekseni, partial unique index'ler |
| İnceleme → dosya | `document_review_files` (N:N) | `document_reviews.file_id` (N:1) |
| Kaldırılan alanlar | — | `assigned_user_id`, `archived_*`, `terminal_at`, `must_change_password`, `expires_at`/`last_used_at` (token), `max_file_*`/`allowed_mime_type`, `added_after_creation`, `ip_hash`/`request_id` (audit), tüm ayar kolonları |
| Eklenen alanlar | — | `applications.customer_*`, `search_text` (taşındı), `deletion_requested_*`, `application_status_history.transition_code`, `document_reviews.file_id`, `sessions` CHECK (IP/UA null) |

## 9. PHASE 02 Uygulama Notları

### 9.1 Invariant'lar → mekanizma → test

| ID | Invariant | Veritabanı mekanizması | Doğrulama |
|---|---|---|---|
| INV-01 | Başvuru numarası benzersiz, biçimli | `applications_number_unique` + CHECK `^CS-[0-9]{4}-[0-9]{6,}$` | constraints, concurrency (10 eşzamanlı) |
| INV-02 | Başvuru başına tek aktif token | Partial unique `(application_id) WHERE revoked_at IS NULL` | constraints, concurrency (2 bağlantı) |
| INV-03 | Token hash benzersiz; düz token yok | `access_tokens_hash_unique` + 64 hex CHECK; `token`/`expires_at` kolonu yok | constraints |
| INV-04 | Evrak başına tek ACTIVE PDF | Partial unique `(requirement_id) WHERE status = 'ACTIVE'` | constraints, concurrency |
| INV-05 | Evrak başına tek devam eden yükleme | Partial unique `WHERE status IN ('UPLOAD_PENDING','VALIDATING')` | constraints |
| INV-06 | 0 < boyut ≤ 10 485 760 | CHECK (yapısal PDF doğrulamasının yerine geçmez — PHASE 08) | constraints |
| INV-07 | Yalnızca PDF metadata'sı | `mime_type` kolonu yok (tek tür); storage yolu kimliklerden türetilmiş `.pdf` (CHECK) | constraints |
| INV-08 | Versiyon evrak içinde benzersiz, ≥ 1; yalnızca doğrulanmış dosyada | Partial unique `(requirement_id, version_number)` + CHECK | constraints, concurrency |
| INV-09 | İnceleme yalnızca aynı evrağın/başvurunun dosyasına | Bileşik FK `(file_id, requirement_id, application_id)` (D-052) | constraints |
| INV-10 | Snapshot/yorum/not başka başvuruya bağlanamaz; şablon değişikliği snapshot'ı etkilemez | Bileşik FK'lar; şablona yalnızca `SET NULL` referans | constraints |
| INV-11 | Personel kullanıcı adı benzersiz, küçük harf; en fazla iki hesap (OD-24) | UNIQUE + CHECK `^[a-z0-9_.]{3,30}$` + `users_one_account_per_role` | auth |
| INV-12 | IP/UA kalıcı tutulmaz | `sessions` CHECK `ip_address IS NULL AND user_agent IS NULL` + Better Auth hook | auth |
| ~~INV-13~~ | ~~Audit değiştirilemez~~ — **kaldırıldı (OD-32)** | Runtime: yalnızca SELECT+INSERT; trigger UPDATE/DELETE/TRUNCATE'i herkes için reddeder; metadata anahtar beyaz listesi | privileges |
| INV-14 | Geçersiz FK reddedilir | Tüm FK'lar | constraints |
| INV-15 | Silme bütünlüğü | Başvuru → alt kayıtlar CASCADE; hizmet/kullanıcı RESTRICT; audit'te FK yok | transactions-and-deletion |
| INV-16 | Optimistic lock | `version >= 1` CHECK; desen §9.3 | constraints, concurrency |
| INV-17 | Zaman tutarlılığı | Tümü `timestamptz`; `updated_at` trigger | privileges (tip), constraints |

### 9.2 Runtime rolü yetkileri (D-054)

| Yetki | Tablolar |
|---|---|
| SELECT, INSERT, UPDATE, DELETE | `applications`, `sessions`, `rate_limit_buckets`, `upload_sessions` (PHASE 12.2) |
| SELECT, INSERT, DELETE | `upload_session_chunks` (PHASE 12.2 — içerik güncellenemez) |
| SELECT, INSERT, UPDATE | `users`, `accounts`, `services`, `service_document_requirements`, `application_number_counters`, `application_document_requirements`, `application_document_files`, `application_access_tokens`, `application_deletions`, `application_deletion_objects` (PHASE 10), `storage_write_attempts` (PHASE 10.1) |
| SELECT, UPDATE | `storage_quota_state` (PHASE 08) |
| SELECT, INSERT | `document_reviews`, `document_comments`, `application_internal_notes` (OD-32/OD-33: `audit_logs` ve `application_status_history` kaldırıldı) |
| Hiçbiri | TRUNCATE, REFERENCES, TRIGGER, DDL, `drizzle` şeması, `public`'te CREATE, TEMP |

Bu yetkiler sunucu tarafı yetkilendirmenin yerine geçmez: her erişim yine personel/müşteri oturumuyla uygulama katmanında denetlenir (AUTHORIZATION_MATRIX); müşteri yolu audit veya iç not okumaz.

### 9.3 Mutasyon desenleri (sonraki fazlar için)
- **Optimistic lock:** `UPDATE … SET …, version = version + 1 WHERE id = $1 AND version = $expected RETURNING …` → 0 satır = `CONFLICT` (kullanıcıya "kayıt başka biri tarafından değiştirildi"). Eşzamanlı ikinci güncelleme ilk commit'i bekler ve 0 satır döner (integration testiyle doğrulandı).
- **Kilit sırası:** `applications` → `application_document_requirements` → `application_document_files` → `storage_quota_state` (PHASE 08) (`SELECT … FOR UPDATE/SHARE`). Ters sıra yasaktır (deadlock).
- **Hata kodları:** `23505` unique → `CONFLICT`; `23514` check / `23503` FK → uygulama hatası, `INTERNAL_ERROR` (girdi doğrulaması Zod'da yapılmış olmalı); `40001` serialization / `40P01` deadlock → en fazla 1 kez yeniden deneme, sonra `CONFLICT`; `55P03` lock timeout / `57014` statement timeout → `CONFLICT`/`INTERNAL_ERROR`, yeniden deneme yok. Sonsuz retry yoktur. Hata mesajları kullanıcıya iletilmez, PII/SQL parametresi loglanmaz.
- **Başvuru numarası:** §4.3 sayaç sorgusu; numara boşluksuz değildir (geri alınan transaction aynı numarayı bir sonrakine bırakabilir; silinen başvurunun numarası tekrar kullanılmaz — sayaç geri gitmez). 7+ haneye taşma biçimce desteklenir.

### 9.4 Silme ve storage
Veritabanı CASCADE'i storage nesnelerini **silmez**. BR-153 sırası korunur: aşama 1 `deletion_requested_*` + token iptali → storage nesneleri silinip doğrulanır (PHASE 08/10) → aşama 2 DB satırı silinir. Storage silme başarısızsa DB kaydı silinmez (aksi halde sahipsiz kişisel veri kalır). `audit_logs` FK içermez ve kişisel veri içermediği için başvuru silinince kalır.
**PHASE 10 (D-116, D-117):** iş akışı `application_deletions` + `application_deletion_objects` ile kalıcı durumludur; `applications_guard_delete` BEFORE DELETE trigger'ı tablo sahibi dışındaki her rol için başvuru satırının yalnızca (a) `deletion_requested_at` dolu, (b) işlem kaydında `storage_verified_at` dolu, (c) hiçbir dosya kaydında `blob_deleted_at IS NULL` yok, (d) envanterde `PENDING` yokken silinmesine izin verir (`55000`). CASCADE kapsamı: evrak snapshot'ları, dosya kayıtları (tüm versiyonlar), kararlar, yorumlar, iç notlar, statü geçmişi, token'lar, silme işlemi + envanter, yazım girişimleri (PHASE 10.1). **PHASE 10.1 (D-125):** koruma ayrıca çözülmemiş yazım girişimi, yazım girişimi olmayan dosya kaydı ve `final_listing_started_at` sonrasında çözülmüş girişim olmamasını şart koşar; silme işareti geri alınamaz (`applications_guard_deletion_flag`). Kalanlar: `audit_logs`, `application_number_counters` (numara tekrar kullanılmaz), hizmetler/şablonlar, personel hesapları, diğer başvurular.

### 9.5 Türkçe arama
Veritabanının `lower()`/`ILIKE` davranışı collation'a bağlıdır ve Türkçe `I/ı`, `İ/i` kurallarını uygulamaz (integration testi bunu gösterir). Bu nedenle arama **uygulamada** yapılan Türkçe katlama ile çalışır (BR-80): `search_text` yazılırken ve sorgu metni aynı fonksiyondan (`src/lib/search.ts`, PHASE 06) geçer; veritabanında `pg_trgm` GIN index'i bu katlanmış metin üzerindedir. Full-text search altyapısı kurulmaz. `services_name_lower_unique` ASCII dışı büyük/küçük harf eşleşmesini garanti etmez (Türkçe harfli hizmet adlarında aynı adın farklı yazımı ayrı kayıt sayılabilir — PHASE 05'te uygulama normalizasyonuyla ele alınır).

### 9.6 Kimlik doğrulama tabloları (PHASE 03 — uygulandı)
Migration `0003_fixed_two_account_model`: hesap türü başına tek hesap, `email` iç kimlik CHECK'i, `username` NOT NULL, admin plugin kolonlarının kaldırılması (D-061). Gerçek veritabanında doğrulananlar: Better Auth Drizzle adapter'ı bu tablolarla giriş/oturum/çıkış yapar; oturumlarda IP/UA NULL kalır; üçüncü hesap ve eşzamanlı bootstrap reddedilir; kullanıcı adı benzersizliği/biçimi ve rol CHECK'i çalışır (tests/integration/auth.test.ts).

### 9.4 PHASE 05 — migration 0004 (D-074)
`0004_template_optimistic_lock.sql`: `services.version`, `service_document_requirements.version` (`integer DEFAULT 1 NOT NULL` + CHECK `>= 1`). Yalnızca ekleme; mevcut 3 demo hizmet ve 12 şablon `version = 1` aldı; yeni tablo yok, GRANT değişmedi. `db:check` temiz; neondb'de toplam 5 migration. Tablo sayısı 17.

### 9.5 PHASE 06 — başvuru yönetimi (şema değişikliği yok)
Mevcut tablolar yeterli; migration eklenmedi (5 migration, 17 tablo). Kullanılanlar: `application_number_counters` (yıllık sayaç), `applications` (müşteri alanları, `search_text`, `service_name_snapshot`, `idempotency_key`, `version`), `application_document_requirements` (snapshot, `NOT_UPLOADED`), `application_status_history` (`CREATE`), `application_access_tokens` (HMAC hash UNIQUE, `v1:` şifreli kopya, `encryption_key_id`, `revoke_reason` `ROTATED`/`REVOKED`, tek aktif partial unique). Oluşturma ve bağlantı işlemlerinin kilit sırası §6 + D-078/D-084. Liste sorgusundaki aktif token alt sorgusu dış tabloyu açıkça niteler (D-085 notu).

### 9.7 PHASE 07 — müşteri paneli (şema değişikliği yok)
Migration eklenmedi (5 migration, 17 tablo). Müşteri oturumu için tablo yoktur (imzalı cookie — D-088). Okunanlar: `application_access_tokens` (`token_hash`, `revoked_at` — her istekte), `applications` (ad, soyad, numara, hizmet snapshot adı, statü, `created_at`, `deletion_requested_at`), `application_document_requirements` (snapshot), `document_reviews` (yalnızca `REVISION_REQUIRED` kararlarının `customer_message`'ı). Müşteri yolu hiçbir tabloya yazmaz; `application_internal_notes`, `audit_logs`, kimlik doğrulama tabloları müşteri modülünde ESLint ile yasaklıdır (D-091).

### 9.10 PHASE 09.1 — migration 0006 (D-113)
`0006_comment_idempotency.sql` (yalnızca ekleme): `document_comments.idempotency_key uuid` (UNIQUE `document_comments_idempotency_key_unique`), `payload_hash text`, CHECK `document_comments_idempotency_check` (ikisi birlikte dolu/boş; hash `^[0-9a-f]{64}$`). Runtime yetkileri değişmedi (SELECT, INSERT). Önce izole Docker'da (tüm integration/E2E), sonra `neondb`'de uygulandı (7 migration, 18 tablo; veri parmak izi aynı).

### 9.11 PHASE 10 — migration 0007 (D-115…D-117)
`0007_deletion_and_internal_notes.sql` (drizzle-kit üretimi + elle eklenen trigger/fonksiyon/GRANT; yalnızca ekleme, DROP/DELETE yok): `application_internal_notes.idempotency_key` (UNIQUE) + `payload_hash` + CHECK; `application_deletions` ve `application_deletion_objects` tabloları (+ `updated_at` trigger'ı); `applications_guard_delete()` fonksiyonu ve trigger'ı; iki yeni tabloya `SELECT, INSERT, UPDATE`. Önce izole Docker'da (tüm integration/E2E), sonra `neondb`'de uygulandı (8 migration, 20 tablo; veri parmak izi aynı). Yeni enum/statü değeri yok; audit metadata anahtarları değişmedi.

### 9.13 PHASE 10.1 — migration 0008 (D-121…D-126)
`0008_upload_write_tracking.sql` (drizzle-kit üretimi + elle eklenen fonksiyon/trigger/GRANT): `storage_write_attempts` tablosu + CHECK/index; `application_deletions.final_listing_started_at`; iki tablodaki `last_error` CHECK'i yeni kodlarla (`UPLOAD_OUTCOME_UNKNOWN`, `LEGACY_UNVERIFIED`) yeniden tanımlandı (DROP/ADD aynı migration'da, veri silinmez — migration testindeki gerekçeli izin listesinde); `storage_write_attempts_guard_update`, `applications_guard_deletion_flag` trigger'ları; `applications_guard_delete()` `CREATE OR REPLACE` ile genişletildi; yeni tabloya `SELECT, INSERT, UPDATE`. Backfill yok (eski dosya kayıtları kanıtsız sayılır — D-126). Önce izole Docker'da, sonra `neondb`'de uygulandı (9 migration, 21 tablo; veri parmak izi aynı).

### 9.14 PHASE 10.2 — migration 0009 (D-130)
`0009_reconcile_accounting_epoch.sql` (drizzle-kit üretimi; yalnızca ekleme): `storage_quota_state.accounting_epoch bigint DEFAULT 0 NOT NULL` + CHECK ≥ 0. GRANT değişmedi (runtime `SELECT, UPDATE`). Önce izole Docker'da, sonra `neondb`'de (10 migration, 21 tablo; veri parmak izi aynı — `storage_quota_state` satırının yeni kolonu 0).

### 9.15 PHASE 11 — migration 0010 (D-138)
`0010_audit_logs_keyset_index.sql` (drizzle-kit üretimi; yalnızca ekleme): `CREATE INDEX audit_logs_occurred_at_id_idx ON audit_logs (occurred_at DESC NULLS FIRST, id DESC NULLS FIRST)`. Tablo/kolon/GRANT değişmedi. Gerekçe ölçümdür (`pnpm perf:db:isolated`, sentetik izole veri): 100 000 audit satırında liste 26–29 ms → 0,05 ms, keyset 2. sayfa 39 ms → 0,05 ms, işlem türü filtresi 10 ms → 0,06 ms (plan: tam tarama + hash join + sıralama → `Index Scan(audit_logs_occurred_at_id_idx)` + nested loop, LIMIT 21). Sıra yönü sorgudaki `ORDER BY … DESC` (NULLS FIRST) ile birebir olmalıdır — Drizzle varsayılanı `NULLS LAST` ile üretilen ilk deneme indeksi kullanılmadı (ölçüldü; migration uygulanmadan yeniden üretildi). `audit_logs_occurred_at_idx` artık gereksiz; kaldırma ayrı onay konusu. Başvuru listesi/arama/pano sorguları 10 000 başvuruda ≤ 7,4 ms (sıralı tarama kabul edilebilir) → ek indeks yok. Önce izole Docker'da doğrulandı; ardından `neondb`'ye uygulanır (11 migration, 21 tablo).

`0011_runtime_auth_least_privilege.sql` (PHASE 12.1, D-144; `drizzle-kit generate --custom`; yalnızca yetki daraltma — şema/veri değişmez): `REVOKE INSERT, UPDATE ON users, accounts FROM cs_app_runtime`; `REVOKE INSERT, UPDATE, DELETE ON verifications FROM cs_app_runtime` (SELECT kalır; `sessions` değişmez). Hesap oluşturma/şifre sıfırlama CLI'ları ve testlerin geçici hesapları sahip rolüne taşındı. İzole Docker'da tam regresyon PASS; ardından kullanıcı onayıyla **`neondb`'ye uygulandı (2026-11-27)** — 12 migration, 21 tablo; yetki farkı yalnızca `users`/`accounts` (INSERT, SELECT, UPDATE → SELECT) ve `verifications` (DELETE, INSERT, SELECT, UPDATE → SELECT); diğer yetkiler/tetikleyiciler/fonksiyonlar ve veri parmak izi aynı. Testler ortak veritabanına migration uygulamaz (D-149). Geri alma: `GRANT INSERT, UPDATE ON users, accounts TO cs_app_runtime; GRANT INSERT, UPDATE, DELETE ON verifications TO cs_app_runtime;` (yeni migration ile).

### 9.16 PHASE 12.2 — migration 0012 (D-152…D-156)
`0012_upload_staging.sql` (drizzle-kit üretimi — D-157 şifreli şeması için hiçbir kalıcı ortamda uygulanmamışken yeniden üretildi, yeni migration eklenmedi — + elle eklenen `SET STORAGE EXTERNAL`, iki trigger fonksiyonu, GRANT; yalnızca ekleme, DROP/DELETE yok): `upload_sessions`, `upload_session_chunks` (§4.15–4.16). 23 tablo. İzole Docker veritabanında uygulandı ve test edildi; **development `neondb`'ye 2026-11-29'da Product Owner onayıyla `pnpm db:migrate` ile uygulandı** (13 migration, 23 tablo; önceki 12 migration özeti değişmedi; mevcut veri/şema/yetki parmak izi önce = sonra; yeni şema katalog + runtime yasak işlem denetimi 27/27). D-149 koruması korunur. Geri alma (ayrı onayla, yeni migration): iki tablo ve iki fonksiyon kaldırılır; staging geçicidir — açık oturumlar iptal sayılır, kalıcı veri kaybı olmaz; parçalı yol kapanır, ≤ 4 000 000 bayt tek istekli yol etkilenmez. Not: §9.2'deki `verifications` satırı 0011 ile SELECT'e indirildi (D-144).


### 9.17 OD-31 — migration 0013 (hizmet/şablon tablolarının kaldırılması)
`0013_remove_service_tables.sql` (drizzle-kit üretimi; sıra elle düzeltildi — üretilen `DROP TABLE … CASCADE` bağlı FK'leri sessizce silip sonraki `DROP CONSTRAINT`'i başarısız kılardı; gereksiz `DISABLE ROW LEVEL SECURITY` satırları çıkarıldı): FK'ler, `applications_service_created_at_idx`, `applications.service_id`, `application_document_requirements.source_requirement_id` kaldırılır; `service_document_requirements` ve `services` **CASCADE olmadan** silinir (trigger ve GRANT'ler tabloyla düşer); `applications.service_key text NOT NULL` + CHECK + `(service_key, created_at DESC)` indeksi; `audit_logs_metadata_check` `serviceKey` anahtarıyla yeniden tanımlanır (geçmiş `serviceId` anahtarı geçerli kalır). **Kalıcı veri etkisi:** hizmet ve şablon satırları silinir. `service_key NOT NULL` boş `applications` gerektirir; değilse migration tümüyle geri alınır (sessiz varsayılan yok). `tests/unit/migrations.test.ts` izin listesine gerekçeyle eklendi. 21 tablo. **Development `neondb`'ye 2026-11-29'da Product Owner onayıyla uygulandı** (14 migration; önce: 3 hizmet + 12 şablon, başvuru 0; sonra: iki tablo yok, kalan 21 tablonun verisi değişmedi, audit 155 / son id 970; katalog denetimi 8/8). Geri alma: yeni migration ile tablolar boş olarak yeniden oluşturulabilir; silinen demo satırları geri gelmez (sağlayıcı geri yüklemesi dışında).

### 9.18 OD-32 — migration 0014 (audit tablosunun kaldırılması, D-162)
`0014_remove_audit_logs.sql` (drizzle-kit üretimi; üretilen `DROP TABLE … CASCADE` elle CASCADE'siz yapıldı — beklenmeyen bağımlılık migration'ı durdurur — ve yalnızca bu tabloya ait trigger fonksiyonu için `DROP FUNCTION audit_logs_block_mutation()` eklendi): `DROP TABLE "audit_logs"` (trigger'lar, indeksler, CHECK'ler ve runtime GRANT'ı tabloyla düşer). Uygulanmış 0001/0002/0010/0013 değiştirilmedi. **Kalıcı veri etkisi:** tüm audit satırları silinir (geri alınamaz; OD-27). İş tabloları etkilenmez. Doğrulama: izole veritabanında 15 migration sıfırdan uygulandı; `to_regclass('public.audit_logs')` ve `to_regprocedure('audit_logs_block_mutation()')` NULL (integration `privileges.test.ts`); unit `migrations.test.ts` CASCADE yokluğunu ve izin listesini denetler.

### 9.19 OD-33 — migration 0015 (statü geçmişinin kaldırılması, D-163)
`0015_remove_status_history.sql` (drizzle-kit üretimi elle sıralandı ve CASCADE'siz yapıldı; üretilen gereksiz `DISABLE ROW LEVEL SECURITY` satırı çıkarıldı): `ADD COLUMN cancelled_from_status` → mevcut `CANCELLED` başvurular için son "→ CANCELLED" geçmiş kaydından kopyalama (`UPDATE`) → CHECK → `DROP TABLE "application_status_history"` (FK'ler, indeks, CHECK'ler ve GRANT tabloyla düşer). **Kalıcı veri etkisi:** statü geçmişi satırları ve geçiş gerekçeleri silinir. Development `neondb` ön kontrolü (salt okunur): 1 başvuru, 0 iptal edilmiş, 1 geçmiş satırı → kopyalama adımı satır değiştirmez. Doğrulama: izole DB'de 16 migration sıfırdan; unit `migrations.test.ts` sıra (ekle → kopyala → sil) ve CASCADE yokluğunu, integration `constraints.test.ts` yeni CHECK'i denetler.

### 9.9 PHASE 09 — iş akışı (şema değişikliği yok)
Migration eklenmedi (6 migration, 18 tablo). Kullanılanlar: `applications` (`status`, `status_changed_at`, `submitted_at`, `version`, `updated_by_user_id`), `application_document_requirements` (`status`, `version`), `document_reviews` (değiştirilemez; bileşik FK dosya → evrak → başvuru), `document_comments`, `application_status_history` (T7–T12 gerekçe CHECK; müşteri aktörü token FK), `application_document_files` (`REMOVED`, `EXPIRED`). Review/yorum/geçmiş tabloları runtime rolünde yalnızca SELECT+INSERT (append-only).

### 9.8 PHASE 08 — migration 0005 (D-102)
`0005_storage_b2.sql` (drizzle-kit üretimi + elle eklenen tek satır INSERT, trigger, GRANT): `storage_quota_state` tablosu; `application_document_files.storage_version_id` + CHECK'ler (biçim; `ACTIVE` ⇒ dolu); `app_doc_files_access_token_fk` ve `app_status_history_access_token_fk` **ON DELETE CASCADE** ile yeniden tanımlandı (veri silinmez; DROP/ADD aynı migration'da — unit testteki gerekçeli izin listesine eklendi). Önce izole Docker ortamında uygulandı (tüm integration/E2E), sonra `neondb`'ye (`pnpm db:migrate`; 6 migration, 18 tablo; veri parmak izi önce/sonra aynı). Yeni enum değeri yok; `VALIDATING` statüsü sunucu üzerinden yükleme akışında kullanılmaz (D-103). Kilit sırası §6'ya `storage_quota_state` eklendi.
