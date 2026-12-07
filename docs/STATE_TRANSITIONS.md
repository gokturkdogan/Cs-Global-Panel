# State Machine'ler ve Geçiş Matrisleri

> Tüm geçişler **sunucu tarafında**, merkezi domain modüllerinde (`src/features/applications/domain/application-status.ts`, `src/features/documents/domain/document-status.ts`, `src/features/documents/domain/file-status.ts`) doğrulanır. Frontend yalnızca sunucunun döndürdüğü "izin verilen aksiyonlar" listesini gösterir.
> İki şirket hesabı (ADMIN, EMPLOYEE) eşit yetkilidir (OD-24); "Personel" ikisini birlikte ifade eder. Tam yetki keyfî statü değişikliği değildir: personel yalnızca bu matristeki geçişleri yapabilir (OD-05).
> Guard'lar [BUSINESS_RULES.md](BUSINESS_RULES.md) kurallarına referans verir.

## 1. Başvuru Statüleri

| Kod | Türkçe | Açıklama (müşteriye) | Terminal* |
|---|---|---|---|
| `AWAITING_DOCUMENTS` | Evrak Bekleniyor | Gerekli evraklarınızı yükleyip incelemeye gönderin. | Hayır |
| `UNDER_REVIEW` | İncelemede | Evraklarınız ekibimiz tarafından inceleniyor. | Hayır |
| `REVISION_REQUIRED` | Düzeltme Bekleniyor | Bazı evraklarınızın düzeltilmesi gerekiyor. | Hayır |
| `DOCUMENTS_APPROVED` | Evraklar Onaylandı | Evraklarınız onaylandı. Başvuru işlemlerine geçilecek. | Hayır — **OD-36:** yeni akış bu aşamaya girmez (yalnızca eski kayıtlar; 0016 migration'ı mevcutları `DS160`'a taşıdı) |
| `DS160` | DS-160 | Evraklarınız onaylandı. DS-160 formunuz danışmanlarımız tarafından hazırlanıyor. | Hayır |
| `APPOINTMENT_ACCOUNT` | Randevu Hesabı | DS-160 formunuz tamamlandı. Başvurunuz vize harcı aşamasında. *(müşteriye "Vize Harcı" aşaması olarak görünür — D-219)* | Hayır |
| `VISA_FEE` | Vize Harcı | DS-160 formunuz tamamlandı. Başvurunuz vize harcı aşamasında. | Hayır |
| `APPOINTMENT_DATE` | Randevu Tarihi | Vize harcı ödemeniz alındı. Randevu tarihiniz danışmanlarımız tarafından belirleniyor. | Hayır |
| `APPOINTMENT_BOOKING` | Randevu Alma | Vize harcı ödemeniz alındı. Randevu tarihiniz danışmanlarımız tarafından belirleniyor. *(müşteriye "Randevu Tarihi" aşaması olarak görünür — D-219)* | Hayır |
| `PREPARATION_PLANNING` | Hazırlık Planlaması | Randevunuz alındı. Mülakat hazırlığınız danışmanlarımız tarafından planlanıyor. | Hayır |
| `MOCK_INTERVIEW` | Prova | Mülakat provanız planlandı. Prova günü danışmanlarımız sizi arayacak. | Hayır |
| `RESERVATIONS` | Rezervasyonlar | Mülakat provanız tamamlandı. Rezervasyon işlemleriniz danışmanlarımız tarafından yürütülüyor. | Hayır |
| `APPOINTMENT_DAY` | Randevu Günü | Rezervasyon belgeleriniz hazır. Randevu gününüz yaklaşıyor. | Hayır |
| `FOLLOW_UP` | Geri Bildirim | Rezervasyon belgeleriniz hazır. Randevu gününüz yaklaşıyor. *(müşteriye "Randevu Günü" aşaması olarak görünür — D-219)* | Hayır |
| `COMPLETED` | Tamamlandı | CS Global danışmanlık süreciniz tamamlandı. *(Resmî vize sonucu değildir.)* | Evet* |
| `CANCELLED` | İptal Edildi | Bu başvuru iptal edilmiştir. | Evet* |

\* "Terminal": normal akışta çıkışı olmayan, müşteri paneli salt okunur statü. Personel yalnızca yeniden açma geçişleriyle (T8, T9) çıkarabilir.

Başlangıç statüsü: `AWAITING_DOCUMENTS` (OD-33: geçmiş satırı yazılmaz). **PHASE 06'da uygulandı:** başvuru oluşturma transaction'ında `NULL → AWAITING_DOCUMENTS` (`CREATE`, aktör personel) yazılır; snapshot evrakları `NOT_UPLOADED` başlar. T1–T12 geçişleri **PHASE 09'da uygulandı** (D-108…D-110). Arşiv statüsü **yoktur** (OD-23). **PHASE 07:** müşteri paneli yukarıdaki müşteri açıklamalarını birebir gösterir (`CUSTOMER_STATUS_MESSAGE`, unit testli); hiçbir statü geçişi yapmaz; yükleme yer tutucusu yalnızca `AWAITING_DOCUMENTS`/`REVISION_REQUIRED`'da görünür, diğer statüler salt okunurdur (D-092). **D-219:** müşteri DTO'su iç statüyü değil müşteriye görünen karşılığını taşır — `APPOINTMENT_ACCOUNT` → `VISA_FEE`, `APPOINTMENT_BOOKING` → `APPOINTMENT_DATE`, `FOLLOW_UP` → `APPOINTMENT_DAY`; rozet, açıklama ve süreç göstergesi bu değerden çizilir.

> **D-197 (Product Owner, 2026-12-05):** "Başvuru İşlemleri / Başvuru İşlemde" (`IN_PROCESS`) statüsü ve ona bağlı T5 (`START_PROCESSING`), T6 (`COMPLETE`), T9 (`REOPEN_COMPLETED`), T10 (`REVERT_TO_DOCUMENTS_APPROVED`) kaldırıldı (migration 0027). `COMPLETED` ("Tamamlandı") süreç göstergesinin son adımı olarak durur; D-201 ile Geri Bildirim'den (T31) ulaşılır.

### 1.1 Diyagram

```mermaid
stateDiagram-v2
    [*] --> AWAITING_DOCUMENTS: Başvuru oluşturuldu
    AWAITING_DOCUMENTS --> UNDER_REVIEW: T1 Gönder
    UNDER_REVIEW --> REVISION_REQUIRED: T2 Düzeltmeye gönder
    UNDER_REVIEW --> DS160: T3 Son evrak onaylanınca otomatik (OD-36)
    DS160 --> APPOINTMENT_ACCOUNT: T13 Randevu Hesabı aşamasına geç (onay belgesi yüklü)
    APPOINTMENT_ACCOUNT --> VISA_FEE: T14 Vize Harcı aşamasına geç (hesap bilgileri kayıtlı)
    APPOINTMENT_ACCOUNT --> DS160: T15 Geri al
    VISA_FEE --> APPOINTMENT_DATE: T16 Randevu Tarihi aşamasına geç (ödeme tamamlandı)
    VISA_FEE --> APPOINTMENT_ACCOUNT: T17 Geri al
    APPOINTMENT_DATE --> APPOINTMENT_BOOKING: T18 Randevu Alma aşamasına geç (3 uygun tarih kayıtlı)
    APPOINTMENT_DATE --> VISA_FEE: T19 Geri al
    APPOINTMENT_BOOKING --> APPOINTMENT_DATE: T20 Geri al
    APPOINTMENT_BOOKING --> CANCELLED: T7 İptal
    APPOINTMENT_BOOKING --> PREPARATION_PLANNING: T21 Hazırlık Planlaması'na geç (randevu kayıtlı + müşteri bilgilendirildi)
    PREPARATION_PLANNING --> APPOINTMENT_BOOKING: T22 Geri al
    PREPARATION_PLANNING --> CANCELLED: T7 İptal
    PREPARATION_PLANNING --> MOCK_INTERVIEW: T23 Prova'ya geç (mülakat provası zamanı kayıtlı)
    MOCK_INTERVIEW --> PREPARATION_PLANNING: T24 Geri al
    MOCK_INTERVIEW --> CANCELLED: T7 İptal
    MOCK_INTERVIEW --> RESERVATIONS: T25 Rezervasyonlar'a geç (prova yapıldı)
    RESERVATIONS --> MOCK_INTERVIEW: T26 Geri al
    RESERVATIONS --> CANCELLED: T7 İptal
    RESERVATIONS --> APPOINTMENT_DAY: T27 Randevu Günü'ne geç (4 belge + müşteri bilgilendirildi)
    APPOINTMENT_DAY --> RESERVATIONS: T28 Geri al
    APPOINTMENT_DAY --> CANCELLED: T7 İptal
    APPOINTMENT_DAY --> FOLLOW_UP: T29 Geri Bildirim'e geç (randevu günü bilgilendirmesi yapıldı)
    FOLLOW_UP --> APPOINTMENT_DAY: T30 Geri al
    FOLLOW_UP --> COMPLETED: T31 Süreci tamamla (görüşüldü)
    COMPLETED --> FOLLOW_UP: T32 Yeniden aç
    FOLLOW_UP --> CANCELLED: T7 İptal
    DS160 --> UNDER_REVIEW: T11
    DS160 --> REVISION_REQUIRED: T12
    DS160 --> CANCELLED: T7 İptal
    APPOINTMENT_ACCOUNT --> CANCELLED: T7 İptal
    VISA_FEE --> CANCELLED: T7 İptal
    APPOINTMENT_DATE --> CANCELLED: T7 İptal
    REVISION_REQUIRED --> UNDER_REVIEW: T4 Yeniden gönder
    AWAITING_DOCUMENTS --> CANCELLED: T7 İptal
    UNDER_REVIEW --> CANCELLED: T7 İptal
    REVISION_REQUIRED --> CANCELLED: T7 İptal
    DOCUMENTS_APPROVED --> CANCELLED: T7 İptal
    CANCELLED --> AWAITING_DOCUMENTS: T8 Yeniden aç (gerekçeli, iptal öncesi statüye)
    CANCELLED --> UNDER_REVIEW: T8
    CANCELLED --> REVISION_REQUIRED: T8
    CANCELLED --> DOCUMENTS_APPROVED: T8
    DOCUMENTS_APPROVED --> UNDER_REVIEW: T11 Yeniden incele (gerekçeli)
    DOCUMENTS_APPROVED --> REVISION_REQUIRED: T12 Evrak düzeltmesi iste (gerekçeli)
```

### 1.2 Geçiş Matrisi

> **OD-32 / OD-33 (2026-11-30):** "Audit event" ve "Gerekçe" sütunları geçmiş için korunur; olaylar **yazılmaz**, gerekçe **toplanmaz**, statü geçmişi **tutulmaz**. Her geçiş yalnızca başvuru satırını günceller (`status`, `status_changed_at`, `version`, `updated_by_user_id`; T1/T4 `submitted_at`; T7 `cancelled_from_status`). Matris, roller, guard'lar ve yan etkiler değişmedi.

| # | From → To | Aksiyon kodu | Roller | Gerekçe | Guard | Yan etkiler | Audit event |
|---|---|---|---|---|---|---|---|
| T1 | `AWAITING_DOCUMENTS → UNDER_REVIEW` | `SUBMIT` | CUSTOMER; Personel (müşteri adına) | — | BR-50 | `UPLOADED` → `PENDING_REVIEW` (BR-52); `submitted_at` | `APPLICATION_SUBMITTED` |
| T2 | `UNDER_REVIEW → REVISION_REQUIRED` | `REQUEST_REVISION` | Personel | — | BR-59 | Müşteri panelinde düzeltme rozetleri | `APPLICATION_STATUS_CHANGED` |
| T3 | `UNDER_REVIEW → DS160` (OD-36; eskiden `DOCUMENTS_APPROVED`) | `APPROVE_DOCUMENTS` | **Otomatik** (son evrak kararı D4/D6 aynı transaction'da) · Personel (yedek buton) | — | BR-60 | Yükleme kapanır; "DS-160 Onay Belgesi" personel belgesi satırı oluşturulur (D-168) | — |
| T4 | `REVISION_REQUIRED → UNDER_REVIEW` | `RESUBMIT` | CUSTOMER; Personel (müşteri adına) | — | BR-50 | `UPLOADED` → `PENDING_REVIEW` | `APPLICATION_RESUBMITTED` |
| T5 | ~~`DOCUMENTS_APPROVED → IN_PROCESS`~~ | ~~`START_PROCESSING`~~ | — | — | — | **KALDIRILDI (D-197):** `IN_PROCESS` statüsü kaldırıldı | — |
| T6 | ~~`IN_PROCESS → COMPLETED`~~ | ~~`COMPLETE`~~ | — | — | — | **KALDIRILDI (D-197):** `IN_PROCESS` statüsü kaldırıldı | — |
| T7 | `{AWAITING_DOCUMENTS, UNDER_REVIEW, REVISION_REQUIRED, DOCUMENTS_APPROVED, DS160, APPOINTMENT_ACCOUNT, VISA_FEE, APPOINTMENT_DATE, APPOINTMENT_BOOKING, PREPARATION_PLANNING, MOCK_INTERVIEW, RESERVATIONS, APPOINTMENT_DAY, FOLLOW_UP} → CANCELLED` | `CANCEL` | Personel | **Zorunlu** | — | Panel salt okunur; devam eden yüklemeler iptal (`EXPIRED`); evrak statüleri **değişmez**; bağlantı açık kalır | `APPLICATION_STATUS_CHANGED` |
| T8 | `CANCELLED → <iptal öncesi statü>` | `REOPEN_CANCELLED` | Personel | **Zorunlu** | Hedef = `applications.cancelled_from_status` (T7'de yazılır; OD-33 — eskiden son `→ CANCELLED` geçmiş kaydı; sunucu belirler; istemci hedef seçemez) | Evrak statüleri iptal öncesindeki gibi olduğundan tutarlılık korunur | `APPLICATION_STATUS_CHANGED` (`metadata.action = REOPEN_CANCELLED`) |
| T9 | ~~`COMPLETED → IN_PROCESS`~~ | ~~`REOPEN_COMPLETED`~~ | — | — | — | **KALDIRILDI (D-197):** `IN_PROCESS` statüsü kaldırıldı | — |
| T10 | ~~`IN_PROCESS → DOCUMENTS_APPROVED`~~ | ~~`REVERT_TO_DOCUMENTS_APPROVED`~~ | — | — | — | **KALDIRILDI (D-197):** `IN_PROCESS` statüsü kaldırıldı | — |
| T11 | `{DOCUMENTS_APPROVED, DS160} → UNDER_REVIEW` | `REVERT_TO_REVIEW` | Personel | **Zorunlu** | — | Evrak kararları korunur; personel D6 ile kararları değiştirebilir, D9 ile dosya değiştirebilir | `APPLICATION_STATUS_CHANGED` |
| T12 | `{DOCUMENTS_APPROVED, DS160} → REVISION_REQUIRED` | `REVERT_FOR_REVISION` | Personel | **Zorunlu** (iç) + seçilen her evrak için **müşteri açıklaması** (BR-56) | ≥1 evrak seçilmiş; seçilenler `APPROVED` | Seçilen evraklar `APPROVED → REVISION_REQUIRED` (D10; aktif dosyaya bağlı yeni review kaydı); diğer onaylar korunur; müşteri yeniden yükleyebilir | `APPLICATION_STATUS_CHANGED` + `DOCUMENT_REVISION_REQUESTED` (her evrak) |

| T13 | `DS160 → APPOINTMENT_ACCOUNT` | `COMPLETE_DS160` | Personel | — | DS-160 onay belgesinin (personel belgesi) aktif dosyası var (`DS160_CONFIRMATION_MISSING`) | Onay belgesi müşteri panelinde indirilebilir | — |
| T14 | `APPOINTMENT_ACCOUNT → VISA_FEE` | `COMPLETE_APPOINTMENT_ACCOUNT` | Personel | — | Randevu hesabı bilgileri kayıtlı (`APPOINTMENT_ACCOUNT_MISSING` — D-180) | — | — |
| T15 | `APPOINTMENT_ACCOUNT → DS160` | `REVERT_TO_DS160` | Personel | — | — | Onay belgesi satırı ve dosyası korunur (D-168'deki idempotent `ensureDs160Confirmation` ile aynı mekanizma — yeniden oluşturulmaz) | — |
| T16 | `VISA_FEE → APPOINTMENT_DATE` | `COMPLETE_VISA_FEE` | Personel | — | Vize Harcı alt statüsü `PAYMENT_COMPLETED` (`VISA_FEE_NOT_PAID`) | — | — |
| T17 | `VISA_FEE → APPOINTMENT_ACCOUNT` | `REVERT_TO_APPOINTMENT_ACCOUNT` | Personel | — | — | Randevu hesabı bilgileri ve vize harcı alt statüsü korunur | — |
| T18 | `APPOINTMENT_DATE → APPOINTMENT_BOOKING` | `COMPLETE_APPOINTMENT_DATE` | Personel | — | 3 uygun tarih kayıtlı (`PREFERRED_DATES_MISSING`) | "Randevu Onay Belgesi" personel belgesi satırı (yoksa) oluşturulur | — |
| T19 | `APPOINTMENT_DATE → VISA_FEE` | `REVERT_TO_VISA_FEE` | Personel | — | — | Kayıtlı tarihler korunur | — |
| T20 | `APPOINTMENT_BOOKING → APPOINTMENT_DATE` | `REVERT_TO_APPOINTMENT_DATE` | Personel | — | — | Randevu bilgileri ve onay belgesi korunur | — |
| T21 | `APPOINTMENT_BOOKING → PREPARATION_PLANNING` | `COMPLETE_APPOINTMENT_BOOKING` | Personel | — | Randevu kayıtlı (`APPOINTMENT_NOT_BOOKED`) + müşteri bilgilendirildi (`CUSTOMER_NOT_NOTIFIED`, D-187) | — | — |
| T22 | `PREPARATION_PLANNING → APPOINTMENT_BOOKING` | `REVERT_TO_APPOINTMENT_BOOKING` | Personel | — | — | Randevu ve mülakat provası bilgileri korunur | — |
| T23 | `PREPARATION_PLANNING → MOCK_INTERVIEW` | `COMPLETE_PREPARATION_PLANNING` | Personel | — | Mülakat provası zamanı kayıtlı (`MOCK_INTERVIEW_NOT_SET`) | — | — |
| T24 | `MOCK_INTERVIEW → PREPARATION_PLANNING` | `REVERT_TO_PREPARATION_PLANNING` | Personel | — | — | Mülakat provası bilgileri ve "prova yapıldı" işareti korunur | — |
| T25 | `MOCK_INTERVIEW → RESERVATIONS` | `COMPLETE_MOCK_INTERVIEW` | Personel | — | "Prova yapıldı" işaretli (`MOCK_INTERVIEW_NOT_DONE`) | — | — |
| T26 | `RESERVATIONS → MOCK_INTERVIEW` | `REVERT_TO_MOCK_INTERVIEW` | Personel | — | — | Prova bilgileri ve işareti korunur | — |
| T27 | `RESERVATIONS → APPOINTMENT_DAY` | `COMPLETE_RESERVATIONS` | Personel | — | Dört rezervasyon belgesi (otel, uçak bileti, seyahat sağlık sigortası, dilekçe) aktif (`RESERVATION_DOCUMENTS_MISSING`) + müşteri bilgilendirildi (`RESERVATIONS_NOT_NOTIFIED`) | — | — |
| T28 | `APPOINTMENT_DAY → RESERVATIONS` | `REVERT_TO_RESERVATIONS` | Personel | — | — | Belgeler ve işaretler korunur | — |
| T29 | `APPOINTMENT_DAY → FOLLOW_UP` | `COMPLETE_APPOINTMENT_DAY` | Personel | — | Randevu günü bilgilendirmesi işaretli (`APPOINTMENT_DAY_NOT_NOTIFIED`, D-199) | — | — |
| T30 | `FOLLOW_UP → APPOINTMENT_DAY` | `REVERT_TO_APPOINTMENT_DAY` | Personel | — | — | İşaretler korunur | — |
| T31 | `FOLLOW_UP → COMPLETED` | `COMPLETE_FOLLOW_UP` | Personel | — | "Görüşüldü" işaretli (`FOLLOW_UP_NOT_DONE`) | Panel salt okunur (bağlantı açık kalır); resmî vize sonucu değildir | — |
| T32 | `COMPLETED → FOLLOW_UP` | `REOPEN_COMPLETED` | Personel | — | — | Veriler ve işaretler korunur (D-197'de kaldırılan T9'un yerine) | — |

> **OD-36 / D-168 (Product Owner, 2026-12-04):** Evraklar onaylanınca başvuru otomatik **DS-160** aşamasına geçer (BR-61 için tek istisna). Personel resmî formu CEAC (`https://ceac.state.gov/genniv/`) üzerinde doldurur ve onay belgesini (yalnızca PDF; mevcut doğrulamalı yükleme hattı) yükler; ardından **Randevu Hesabı** (OD-37: personel müşteri adına usvisascheduling.com'da hesap oluşturur; migration 0017 `APPOINTMENT` → `APPOINTMENT_ACCOUNT`) ve **Vize Harcı**. Vize Harcı'ndan çıkış T16 (D-177). Personel belgeleri (`application_document_requirements.provided_by = 'STAFF'`) müşteri evrak guard'larına (BR-50, BR-59, BR-60), gönderim yan etkilerine ve ilerleme göstergelerine girmez; müşteri yalnızca indirir (yükleyemez/kaldıramaz).

**Matriste olmayan her geçiş reddedilir** (`INVALID_STATUS_TRANSITION`). Yeniden açma ve geri alma geçişlerinde evraklar, dosya versiyonları, önceki onaylar ve geçmiş kayıtları **silinmez**.

### 1.3 Statüye özel davranışlar

| Statü | Müşteri yükleme | Personel yükleme | Gönderim | Personel inceleme | Müşteri paneli |
|---|---|---|---|---|---|
| `AWAITING_DOCUMENTS` | Evet (BR-44) | Evet (BR-44) | Evet (guard'lı) | Hayır | Düzenlenebilir |
| `UNDER_REVIEW` | **Hayır** | **Yükle/değiştir** (D9) | Hayır | Evet | Salt okunur + "İnceleniyor" |
| `REVISION_REQUIRED` | İzinli evraklar | İzinli evraklar | Evet (guard'lı) | Hayır | Düzeltme rozetleri |
| `DOCUMENTS_APPROVED` | Hayır | Hayır | Hayır | Hayır | Salt okunur |
| `COMPLETED` | Hayır | Hayır | Hayır | Hayır | Salt okunur |
| `CANCELLED` | Hayır | Hayır | Hayır | Hayır | Salt okunur, minimal bilgi |

> **D-177 — Vize Harcı alt statüsü:** `applications.visa_fee_status` (`CUSTOMER_UNREACHABLE` "Danışana ulaşılamadı" · `PAYMENT_PENDING` "Ödeme bekleniyor" · `PAYMENT_COMPLETED` "Ödeme tamamlandı"; başlangıçta boş). Yalnızca personel ve yalnızca `VISA_FEE`'de değiştirir (statü değişmez, sürüm artar); müşteriye gösterilmez. T16 guard'ı kilit altında bu değeri okur.

Personel bir başvuruyu yeniden açtığında/geri aldığında (T8–T12, T15, T17, T19, T20, T22, T24, T26, T28, T30, T32), hedef statünün satırındaki işlemler otomatik olarak yeniden açılır.

### 1.4 Statü geçmişi

> **Superseded by OD-33 (2026-11-30):** statü geçmişi tutulmaz (`application_status_history` migration 0015 ile kaldırıldı). Aşağıdaki tanım geçmiş için korunur.

Her geçiş `application_status_history`'ye yazılır: `from_status`, `to_status`, `actor_type`, `actor_user_id`, `actor_access_token_id`, `on_behalf_of_customer`, `reason` (T7–T12'de zorunlu), `created_at`. Kayıtlar değiştirilemez (başvuru silinmesi hariç). Müşteri paneli geçmişten yalnızca statü + tarih gösterir; gerekçe ve aktör gösterilmez.

## 2. Evrak (Başvuru Evrak Gereksinimi) Statüleri

| Kod | Türkçe | Anlamı |
|---|---|---|
| `NOT_UPLOADED` | Yüklenmedi | Aktif dosya yok. |
| `UPLOADED` | Yüklendi | Aktif dosya var; henüz incelemeye gönderilmedi. |
| `PENDING_REVIEW` | İnceleme Bekliyor | Personel kararı bekleniyor. |
| `APPROVED` | Onaylandı | Aktif dosya onaylandı; kilitli. |
| `REVISION_REQUIRED` | Düzeltme Gerekli | Personel düzeltme istedi (gerekçeli). |

> Evrak statüsü iş süreci statüsüdür; dosyanın teknik durumu (§3) ayrı bir eksendir.

### 2.1 Diyagram

```mermaid
stateDiagram-v2
    [*] --> NOT_UPLOADED
    NOT_UPLOADED --> UPLOADED: D1 Dosya aktif oldu
    UPLOADED --> NOT_UPLOADED: D2 Aktif dosya kaldırıldı
    UPLOADED --> PENDING_REVIEW: D3 Gönderim
    PENDING_REVIEW --> APPROVED: D4 Onay
    PENDING_REVIEW --> REVISION_REQUIRED: D5 Düzeltme iste
    APPROVED --> REVISION_REQUIRED: D6 Karar değişikliği
    REVISION_REQUIRED --> APPROVED: D6 Karar değişikliği
    REVISION_REQUIRED --> UPLOADED: D7 Yeni dosya aktif
    REVISION_REQUIRED --> NOT_UPLOADED: D8 İsteğe bağlı evrağın dosyası kaldırıldı
    NOT_UPLOADED --> PENDING_REVIEW: D9 Personel yükledi (UNDER_REVIEW)
    APPROVED --> PENDING_REVIEW: D9
    REVISION_REQUIRED --> PENDING_REVIEW: D9
    APPROVED --> REVISION_REQUIRED: D10 T12 içinde
```

### 2.2 Geçiş Matrisi

| # | From → To | Tetikleyen | Başvuru statüsü | Guard / not |
|---|---|---|---|---|
| D1 | `NOT_UPLOADED → UPLOADED` | Dosya aktifleşmesi (müşteri/personel yüklemesi) | `AWAITING_DOCUMENTS`, `REVISION_REQUIRED` | BR-44, BR-45 |
| — | `UPLOADED → UPLOADED` | Değiştirme: yeni dosya aktif, eskisi `SUPERSEDED` | Aynı | Statü değişmez, `version` artar |
| D2 | `UPLOADED → NOT_UPLOADED` | Aktif dosyanın kaldırılması (`REMOVED`) | Aynı | BR-44 |
| D3 | `UPLOADED → PENDING_REVIEW` | T1/T4 transaction'ı | — | BR-52 |
| D4 | `PENDING_REVIEW → APPROVED` | Personel | `UNDER_REVIEW` | BR-57: `fileId` = aktif dosya |
| D5 | `PENDING_REVIEW → REVISION_REQUIRED` | Personel | `UNDER_REVIEW` | BR-56, BR-57 |
| D6 | `APPROVED ↔ REVISION_REQUIRED` | Personel | Yalnızca `UNDER_REVIEW` | BR-57, BR-58 |
| D7 | `REVISION_REQUIRED → UPLOADED` | Yeni dosya aktif (müşteri/personel) | `REVISION_REQUIRED` | Eski dosya `SUPERSEDED` |
| D8 | `REVISION_REQUIRED → NOT_UPLOADED` | Aktif dosyanın kaldırılması | `REVISION_REQUIRED` | Yalnızca `is_required = false`. Zorunlu evrakta kaldırma yapılırsa statü `REVISION_REQUIRED` kalır |
| D9 | `{NOT_UPLOADED, PENDING_REVIEW, APPROVED, REVISION_REQUIRED} → PENDING_REVIEW` | **Personel** yeni dosya yükledi/değiştirdi | Yalnızca `UNDER_REVIEW` (OD-17) | BR-48: önceki onay aktarılmaz; `PENDING_REVIEW → PENDING_REVIEW` için yalnızca `version` artar |
| D10 | `APPROVED → REVISION_REQUIRED` | Personel, T12 içinde | `DOCUMENTS_APPROVED`, `DS160` | Müşteri açıklaması zorunlu; review kaydı aktif dosyaya bağlı |

Not: `UNDER_REVIEW` sırasında personel yükleme yaparsa, aynı anda o evrağı inceleyen başka bir personelin kararı BR-57 gereği `CONFLICT` ile reddedilir.

## 3. Dosya Statüleri (teknik, tek eksen)

| Kod | Anlamı | Görüntülenebilir | Blob |
|---|---|---|---|
| `UPLOAD_PENDING` | Upload token üretildi; blob bekleniyor | Hayır | Henüz yok / doğrulanmadı |
| `VALIDATING` | Blob alındı; yapısal doğrulama sürüyor | Hayır | Var |
| `ACTIVE` | Doğrulamayı geçti; evrağın **tek** aktif dosyası | Evet (yetkiliye) | Var |
| `SUPERSEDED` | Doğrulamayı geçmiş, yerine yenisi aktif olmuş eski versiyon | Personel | Var (manuel silmeye kadar) |
| `REMOVED` | Doğrulamayı geçmiş, kullanıcı tarafından yerine yenisi konmadan kaldırılmış | Personel | Var (manuel silmeye kadar) |
| `REJECTED` | Doğrulamayı geçemedi (`rejection_reason`) | **Asla** | Hemen silinir |
| `EXPIRED` | Yükleme tamamlanmadı / iptal edildi | Hayır | Varsa silinir |

```mermaid
stateDiagram-v2
    [*] --> UPLOAD_PENDING: Token üretildi
    UPLOAD_PENDING --> VALIDATING: Blob doğrulandı (callback / confirm)
    UPLOAD_PENDING --> EXPIRED: Süre doldu / yeni yükleme başladı / başvuru iptal
    VALIDATING --> ACTIVE: Doğrulama geçti (eski ACTIVE → SUPERSEDED)
    VALIDATING --> REJECTED: Doğrulama başarısız / durum değişti
    VALIDATING --> REJECTED: 10 dk'dan uzun takılı (VALIDATION_ERROR)
    ACTIVE --> SUPERSEDED: Yeni versiyon aktif
    ACTIVE --> REMOVED: Kullanıcı kaldırdı
```

Kurallar:
- `ACTIVE` dosya evrak başına en fazla bir tane (DB partial unique index).
- `UPLOAD_PENDING` + `VALIDATING` evrak başına en fazla bir tane (DB partial unique index); yeni token isteği önceki `UPLOAD_PENDING`'i `EXPIRED` yapar, 10 dakikadan eski `VALIDATING`'i `REJECTED (VALIDATION_ERROR)` yapar; güncel `VALIDATING` varsa yeni istek "Devam eden bir yükleme var" ile reddedilir.
- Statüler "virüssüz" anlamı taşımaz; `ACTIVE`, yalnızca yapısal doğrulamanın geçildiğini ifade eder (OD-07).

Ayrıntı: [FILE_STORAGE.md](FILE_STORAGE.md).

**PHASE 08 uygulama notu (D-103):** Sunucu üzerinden yüklemede dosya kaydı, doğrulama geçtikten **sonra** rezervasyonla `UPLOAD_PENDING` olarak açılır ve storage yazımı + aktivasyonla doğrudan `ACTIVE` olur (`UPLOAD_PENDING → ACTIVE`); `VALIDATING` bu akışta kullanılmaz (enum'da kalır). `UPLOAD_PENDING → EXPIRED`: storage hatası/belirsiz yazma, aktivasyon hatası veya rezervasyon süresinin dolması (teknik temizlik). `UPLOAD_PENDING → REJECTED (STATE_CHANGED)`: aktivasyonda başvuru/evrak durumu, sürüm, müşteri bağlantısı veya silme talebi değişmiş. Yapısal doğrulamayı geçmeyen dosya için kayıt oluşturulmaz. Evrak geçişleri D1, D7, D9 ve değiştirme (`UPLOADED → UPLOADED`) uygulandı; D2/D8 (kaldırma) PHASE 09.

## 4. İzin verilen aksiyonlar

Domain modülü `(actor, application, requirements)` için izin verilen aksiyon listesini döndüren saf bir fonksiyon sağlar (`getAllowedApplicationActions`, `getAllowedDocumentActions`). UI butonları bu listeye göre gösterilir; Server Action aynı fonksiyonu kilit altında **yeniden** çağırarak doğrular. Matrisin her hücresi unit test ile kapsanır.

## 5. PHASE 09 Uygulama Notları (D-108…D-112)
- Tablolar `src/features/applications/domain/application-status.ts` (T1–T12, BR-50/59/60 guard'ları, `staffActions`) ve `src/features/documents/domain/document-status.ts` (D4–D6 karar, D2/D8 kaldırma) içindedir; mutasyonlar `src/features/workflow/service.ts`'te aynı fonksiyonları kilit altında yeniden çağırır. Her satır unit testle kapsanır.
- **Otomatik geçiş yok (BR-61):** tüm zorunlu evraklar onaylansa da başvuru `UNDER_REVIEW`'da kalır; personel T3 ile ilerletir. Düzeltme kararı evrak statüsünü değiştirir; başvuru T2 ile `REVISION_REQUIRED` olur.
- İstemci hedef statü göndermez; aksiyon kodu gönderir. T8 hedefi `cancelled_from_status`'tan (OD-33).
- Evrak kararı (D4–D6) yalnızca ekranda görünen `fileId` hâlâ aktifse (BR-57) ve evrak sürümü güncelse.
- Kaldırma: dosya `ACTIVE → REMOVED` (fiziksel silme yok); D2/D8 statü kuralları; `UNDER_REVIEW` ve sonrasında kaldırma yok.
- T7 iptal: `UPLOAD_PENDING`/`VALIDATING` → `EXPIRED`; evrak statüleri, dosyalar, kararlar, bağlantı değişmez.
- No-op geçiş yok: her geçiş statü değiştirir ve başvuru sürümünü tam bir artırır; tekrar istekleri sürüm/statü kontrolünde reddedilir.

**PHASE 10 uygulama notu (D-116):** Kalıcı silme durumu (`deletion_requested_at` + `application_deletions`) T1–T12 başvuru statülerinden **ayrı bir eksendir**; yeni statü değeri eklenmedi ve silme `CANCELLED` ile eşdeğer değildir. Silme her statüde başlatılabilir; silme talebinden sonra hiçbir T1–T12 geçişi (T8/T9 yeniden açma dahil), evrak kararı, yükleme, kaldırma veya yorum/not yapılamaz (`NOT_FOUND`) ve başvuru normal kullanıma geri döndürülemez. Silme sırasında `UPLOAD_PENDING` kayıtları yalnızca bekleme kapısı dolduktan sonra `EXPIRED` yapılır; aktivasyon silme işaretini görerek `REJECTED (STATE_CHANGED)` üretir. Dosya kayıtları silinmeden önce `blob_deleted_at` alır (yalnızca fiziksel yokluk doğrulandıktan sonra) ve başvuruyla birlikte CASCADE silinir.

**PHASE 10.1 — storage yazım girişimi durum makinesi (D-121…D-123, DB trigger ile zorunlu):**

| Mevcut | Hedef | Kim / ne zaman | Kanıt |
|---|---|---|---|
| — | `ADMITTED` | Yükleme rezervasyonu (aynı TX, başvuru kilidi) | Silme işaretli değil |
| `ADMITTED` | `IN_PROGRESS` | PUT'tan hemen önce (`beginStorageWrite`) | Koşullu güncelleme; silme işaretli değil |
| `ADMITTED` | `FENCED` | Silme talebi (`FENCED_BY_DELETION`) / süresi dolmuş rezervasyon temizliği (`RESERVATION_EXPIRED`) / silme adımı (savunma) | PUT hiç başlatılmadı ve artık başlatılamaz |
| `IN_PROGRESS` | `CONFIRMED` | Sağlayıcı başarı + versiyon kimliği (`PROVIDER_CONFIRMED`) veya HEAD/gözlem (`OBSERVED`) | Versiyon kimliği |
| `IN_PROGRESS` | `FAILED` | Bağlantı kurulamadı (`NOT_SENT`) | İstek sağlayıcıya ulaşmadı |
| `IN_PROGRESS` | `UNKNOWN` | Zaman aşımı, yanıt kaybı, sağlayıcı hatası, versiyon kimliği yok, bütünlük | — |
| `UNKNOWN` | `CONFIRMED` | Anahtarda sahiplenilmemiş versiyon gözlendi (silme envanteri / temizlik / HEAD) | Gözlenen versiyon |

Diğer tüm geçişler reddedilir (`UNKNOWN→FAILED/FENCED` dahil); çözülmüş kayıtlar değişmez. Süreç çökmesi girişimi `IN_PROGRESS`'te bırakır (= çözülmemiş). Çözülmemiş girişim varken kalıcı silme sonlandırılamaz (D-124).

## 6. PHASE 11 Notu
Statü makinelerinde değişiklik yok. Dosya görüntüleme/indirme (Range, HEAD, görüntüleyici) hiçbir statü geçişi tetiklemez; müşteri yalnızca `ACTIVE` dosyaya, personel `ACTIVE`/`SUPERSEDED`/`REMOVED` dosyaya erişir (§3).
