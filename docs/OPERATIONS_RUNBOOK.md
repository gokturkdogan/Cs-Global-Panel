# Operasyon Runbook'u (PHASE 12)

> **OD-32 (Product Owner, 2026-11-30):** Uygulama ayrı bir işlem kaydı (audit log) tutmaz; "İşlem Geçmişi" ekranı (`/dashboard/audit-logs`) ve `audit_logs` tablosu kaldırıldı (migration 0014, D-162). Bu dokümanda audit kayıtlarına, işlem geçmişi ekranına veya `DOCUMENT_VIEWED`/`USER_LOGIN` gibi olaylara yapılan atıflar **geçmiş içindir**; iş kayıtları (statü geçmişi, evrak kararları, yorumlar, iç notlar, bağlantı iptal bilgisi) geçerlidir.

> Kapsam: yedekleme/geri yükleme, anahtar yenileme, olay müdahalesi, sonucu belirsiz storage yazımlarının kurtarılması.
> Hedef okuyucu: sistemi işleten yetkili kişi (iki personel hesabından biri değil — sunucu/hesap yöneticisi).
> Bu belgedeki hiçbir prosedür PHASE 12'de **gerçek ortamda uygulanmadı**; yalnızca sentetik tatbikat (§2.6) çalıştırıldı.
> Secret değerleri hiçbir yere (sohbet, ticket, e-posta, log) yazılmaz. Uygulamada ayrı işlem kaydı (audit) yoktur (OD-32).

## 1. Genel ilkeler

- Her işlem öncesi: durum kaydı (zaman, kim, neden), salt okunur kontrol (`pnpm db:verify`, `pnpm storage:inspect`).
- Gerçek müşteri verisi kişisel bilgisayara, public repo'ya veya onaysız harici servise kopyalanmaz.
- Şüphede dur: kanıt yoksa silme, kalıcı değişiklik veya "zorla tamamlama" yapılmaz (fail-closed).
- Olaylar `INCIDENT-YYYYMMDD-N` kimliğiyle yerel olay kaydına yazılır (kişisel veri içermez; başvuru numarası yeterli).

## 2. Veri kaybı ve sağlayıcı düzeyi geri yükleme (OD-27 — uygulamaya özel yedek YOK)

**Kapsam kararı (OD-27, 2026-11-27):** uygulama özel yedekleme, geri yükleme veya felaket kurtarma altyapısı sunmaz. Neon PostgreSQL ve Backblaze B2 birincil veri kaynaklarıdır. PHASE 12/12.1'de eklenen geri yükleme tatbikatı (`test:restore-drill`), geri yükleme sonrası kilitleme/rapor (`ops:post-restore`) ve VersionId eşleme planı kaldırıldı (tarihçe: CHANGELOG, SECURITY_AUDIT §9).

**Kalan risk (kullanıcı kabulü gerekir — PB-08, PB-12):**
- Veritabanında veya depolamada geri dönüşü olmayan veri kaybında uygulamaya özel kurtarma garantisi **yoktur**.
- Sağlayıcıların yerleşik özellikleri (ör. Neon'un sınırlı geri yükleme penceresi; B2 bucket versiyon geçmişi) sağlayıcı politikasına tabidir, uygulama tarafından yönetilmez ve bağımsız/garantili yedek değildir. B2 versiyon geçmişi aynı bucket'tadır; uygulamanın versiyona özgü silmesi geri getirilemez.
- Sağlayıcı düzeyinde eski bir noktaya dönülürse, o noktadan sonra yapılan bağlantı iptali/yenilemesi, oturum kapatma ve kalıcı başvuru silmeleri geri gelebilir (PHASE 12 bulgusu SEC-03); sağlayıcının farklı bir bucket'a kopyası VersionId'leri değiştirir.

**Olağanüstü sağlayıcı düzeyi geri yükleme gerekirse (manuel, yeni otomasyon yok):**
1. Karar kullanıcı ve yetkili operatör tarafından ayrıca verilir; sağlayıcı panelindeki işlem onların sorumluluğundadır.
2. Geri yüklenen ortam doğrudan müşterilere ve normal personel kullanımına AÇILMAZ (uygulama trafiğe kapalı tutulur).
3. Değerlendirilecekler: geri dönen eski bağlantılar ve oturumlar (gerekirse tüm bağlantılar personel tarafından yenilenir, `BETTER_AUTH_SECRET` / `CUSTOMER_SESSION_SECRET` yenilenir — §3.4–3.5), geri yükleme noktasından sonra kalıcı silinmiş başvurular (geri gelmiş olabilir — hukuki silme yükümlülüğü, DATA_PRIVACY), dosya kayıtlarının işaret ettiği versiyonların depoda bulunup bulunmadığı (`pnpm storage:reconcile` dry-run raporu: kayıtlı-ama-bulunmayan / kayıt-dışı versiyonlar).
4. Veri bütünlüğü doğrulanmadan normal erişim başlatılmaz; belirsiz durumlar Product Owner'a sunulur. Tahminle kayıt veya nesne SİLİNMEZ.
5. Yedek veya sağlayıcı kopyaları kişisel veri taşıyabilir; saklama/imha kararı kullanıcıdadır (PB-03).

## 3. Anahtar ve kimlik bilgisi yenileme

Genel ön koşullar: yetkili kişi; güncel şifreli yedek (§2.2); bakım penceresi duyurusu (iki personel); eski değer, doğrulama bitene kadar parola yöneticisinde saklanır; sonra güvenli silinir.

### 3.1 Backblaze uygulama anahtarı (SEC-01 düzeltmesi dahil — PHASE 12.1 güncel)

Asgari runtime yetkileri (Backblaze "S3-Compatible App Key Capabilities"): `listFiles` (ListObjectVersions), `readFiles` (GetObject/HeadObject), `writeFiles` (PutObject), `deleteFiles` (versiyona özgü DeleteObject). `listBuckets` uygulama için gerekmez (ListBuckets/HeadBucket çağrılmaz); yalnızca `storage:inspect` HeadBucket kontrolü için isteğe bağlıdır. Bucket'a kısıtlı anahtarda `listAllBucketNames` gerekmez. Panel yalnızca "Read and Write / Read Only / Write Only" sunar — "Read and Write" mevcut 7 riskli + 6 gereksiz okuma yetkisini verir. **Özel yetki kümesi yalnızca `b2_create_key` API ile** oluşturulur (`writeKeys` yetkili bir anahtar, ör. ana anahtar, gerekir).

Kullanıcı adımları (asistan anahtar oluşturmaz/iptal etmez; anahtar sohbete, rapora veya depoya yazılmaz). Yöntem tek seferlik ve etkileşimlidir; kalıcı betik yoktur. Ana anahtar ve yetkilendirme token'ı ekrana, log'a, shell geçmişine veya süreç argümanlarına yazılmaz (`read -s`, `printf` yerleşik komutu + `curl -K -` ile stdin'den yapılandırma; JSON yalnızca bellekte ayrıştırılır). Yeni Application Key ekranda gösterilmez, panoya kopyalanır.

**A. Hazırlık (proje dizininde, normal terminal):**
```bash
cp .env.local .env.local.bak-b2 && chmod 600 .env.local.bak-b2   # geri dönüş için; .gitignore kapsamında
```

**B. Tek seferlik anahtar oluşturma (geçmişi kapalı, profil yüklemeyen bash alt kabuğu):**
```bash
/bin/bash --norc --noprofile
set +o history; unset HISTFILE; umask 077
read -r -p "Master keyID: " MID
read -r -s -p "Master applicationKey (gizli): " MKEY; echo
AUTH=$(printf 'user = "%s:%s"\n' "$MID" "$MKEY" | curl -sS -K - https://api.backblazeb2.com/b2api/v4/b2_authorize_account); unset MKEY MID
J='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const v=process.argv[1].split(".").reduce((o,k)=>o?.[k],j);if(v==null)process.exit(1);process.stdout.write(String(v))})'
TOKEN=$(printf '%s' "$AUTH" | node -e "$J" authorizationToken) || echo "Yetkilendirme başarısız — DURUN"
API=$(printf '%s' "$AUTH" | node -e "$J" apiInfo.storageApi.apiUrl); ACC=$(printf '%s' "$AUTH" | node -e "$J" accountId); unset AUTH
BUCKETS=$(printf 'header = "Authorization: %s"\n' "$TOKEN" | curl -sS -K - -H 'Content-Type: application/json' \
  -d "{\"accountId\":\"$ACC\",\"bucketName\":\"cs-global-documents\"}" "$API/b2api/v4/b2_list_buckets")
BID=$(printf '%s' "$BUCKETS" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const b=JSON.parse(s).buckets||[];if(b.length!==1||b[0].bucketType!=="allPrivate")process.exit(1);process.stdout.write(b[0].bucketId)})') \
  || echo "Bucket bulunamadı veya private değil — DURUN"
NEWKEY=$(printf 'header = "Authorization: %s"\n' "$TOKEN" | curl -sS -K - -H 'Content-Type: application/json' \
  -d "{\"accountId\":\"$ACC\",\"keyName\":\"cs-global-runtime-2026-11\",\"capabilities\":[\"listFiles\",\"readFiles\",\"writeFiles\",\"deleteFiles\"],\"bucketIds\":[\"$BID\"]}" \
  "$API/b2api/v4/b2_create_key"); unset TOKEN
printf '%s' "$NEWKEY" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const k=JSON.parse(s);if(!k.applicationKeyId){console.log("Anahtar OLUŞTURULMADI:",k.status,k.code);process.exit(2)}const caps=[...(k.capabilities||[])].sort().join(",");const ids=k.bucketIds??(k.bucketId?[k.bucketId]:[]);const ok={caps:caps==="deleteFiles,listFiles,readFiles,writeFiles",bucket:ids.length===1&&ids[0]===process.argv[1],prefix:k.namePrefix==null};console.log(JSON.stringify({keyName:k.keyName,applicationKeyId:k.applicationKeyId,capabilities:caps,bucketRestricted:ok.bucket,namePrefix:ok.prefix?"yok":"VAR",expires:k.expirationTimestamp?"var":"yok"}));if(!(ok.caps&&ok.bucket&&ok.prefix)){console.log("UYARI: beklenen kapsam DEĞİL — bu anahtarı panelden hemen silin, env:b2 ile girmeyin.");process.exit(3)}})' "$BID" \
  && printf '%s' "$NEWKEY" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.parse(s).applicationKey))' | pbcopy \
  && echo "Yeni Application Key panoya kopyalandı (ekranda gösterilmedi)."
unset NEWKEY ACC API BID BUCKETS J
exit
```
Beklenen çıktı yalnızca anahtar adı, `applicationKeyId` (gizli değil), `capabilities: deleteFiles,listFiles,readFiles,writeFiles`, `bucketRestricted: true`, `namePrefix: yok`, `expires: yok`. Başka bir çıktı/uyarı varsa durun.

**C. Uygulamaya tanımlama (normal terminal, proje dizini):** `pnpm env:b2` → "DEĞİŞTİRMEK istiyor musunuz?" → `evet` → keyID'yi yazın → gizli istemde panodan yapıştırın. Ardından panoyu temizleyin: `pbcopy < /dev/null`. Komutun sonunda önerilen `pnpm storage:verify` **çalıştırılmaz** (canlı PUT/DELETE — ayrı onay, adım E).

**D. Salt okunur doğrulama:** `pnpm storage:inspect` → `missingRequired: []`, `excessRisky: []`, `unexpected: []`. Araç `b2_authorize_account` **v4** kullanır (v4 `b2_create_key` / `bucketIds` ile oluşturulan anahtarlar v1–v3 ile yetkilendirilemez — PHASE 12.1 düzeltmesi). Beklenen: `buckets: ["cs-global-documents"]`, `restrictedToExpectedBucket: true`, `s3EndpointMatches: true`. En az yetkili anahtarda `headBucket` (listBuckets), `versioning`/`cors` (readBuckets), `defaultEncryption` (readBucketEncryption), `lifecycle` (readBucketLifecycleRules) satırları **"BEKLENEN 403"** gösterir — bunlar hata değildir (uygulama bu işlemleri kullanmaz); `objects` (listFiles) ise başarılı olmalıdır. Bucket ayarları artık bu anahtarla okunamaz: versiyonlama/şifreleme/CORS/lifecycle kontrolü Backblaze panelinden (salt okunur bakış) yapılır. Salt okunur başarı eski anahtarı iptal etmek için YETERLİ DEĞİLDİR.

**E. Gerçek dosya işlemleri doğrulaması (ayrı kullanıcı onayı — "runtime anahtar doğrulaması"):** yeni anahtarla mevcut bucket'ta `pnpm storage:verify` — tek sentetik nesne (`_verification/<rastgele>.pdf`, birkaç KB), yaklaşık 10 istek: listeleme, PUT, HEAD, GET (SHA-256), imzasız erişim reddi, yalnızca bu nesnenin versiyonlarının versiyona özgü silinmesi ve yokluk doğrulaması. Checkpoint B'den (ayrı test bucket'ı) BAĞIMSIZDIR.

**Durum (2026-11-28):** A–F tamamlandı — yeni anahtar oluşturuldu, adım E PASS, eski anahtar kullanıcı tarafından iptal edildi, iptal sonrası `storage:inspect` beklenen kapsamı doğruladı. **Yönetim notu:** yeni anahtar Backblaze yönetim panelinde görünmedi. v4 `b2_create_key` (`bucketIds`) ile oluşturulan "Multi-Bucket Application Key"ler belgelere göre yalnızca v4 API ile yetkilendirilir; `b2_list_keys` ve `b2_delete_key`'in eski sürümleri bu anahtarları listelemez/silemez → listeleme ve iptal v4 API (`b2_list_keys` / `b2_delete_key` v4, ana anahtarla, §3.1 B'deki gizli girdi yöntemiyle) ile yapılabilir. Panelde görünmeme nedeni **kesin olarak doğrulanmadı**.

**F. Eski anahtarın iptali (kullanıcı):** yalnızca E başarılı olduktan sonra Backblaze panelinden; ardından `pnpm storage:inspect`. Sorun olursa `.env.local.bak-b2` değerleri geri yüklenir (eski anahtar iptal edilmediyse çalışır). Başarı sonrası `.env.local.bak-b2` silinir.

### 3.2 Veritabanı runtime şifresi
1. Yeni şifre üretilir; `DATABASE_URL` env'de güncellenir.
2. `pnpm db:init` (owner) runtime şifresini env'deki değere eşitler (yazdırmaz).
3. Uygulama yeniden başlatılır.

- Etki: arada kısa kesinti; oturumlar ve bağlantılar korunur.
- Doğrulama: `pnpm db:verify`.

### 3.3 Veritabanı owner kimlik bilgisi
1. Neon konsolunda owner şifresi sıfırlanır.
2. Yalnızca `DATABASE_URL_UNPOOLED` güncellenir (uygulama runtime'ı kullanır, etkilenmez).
3. Doğrulama: `pnpm db:verify`.

### 3.4 Müşteri bağlantı anahtarları
- **`ACCESS_TOKEN_HMAC_KEY`:**
  - Değişirse tüm mevcut bağlantıların arama hash'i geçersiz olur → **tüm müşteri bağlantıları çalışmaz.**
  - Şifreli kopyalar çözülüp yeni HMAC ile yeniden hash'lenebilir (teknik olarak mümkün). Bunun için bir araç **yoktur**.
  - Mevcut güvenli prosedür: yeni anahtar → personel her açık başvuruda "Bağlantıyı Yenile" → müşteriye yeni bağlantı. Ele geçirilmede zorunludur.
- **`ACCESS_TOKEN_ENCRYPTION_KEYS` / `ACCESS_TOKEN_ENCRYPTION_ACTIVE_KEY_ID`:** çoklu anahtar desteklenir.
  1. Haritaya yeni kimlik (`k2`) eklenir ve aktif yapılır; eski anahtar haritada kalır. Yeni bağlantılar yeni anahtarla şifrelenir; eski şifreli kopyalar eski anahtarla çözülür.
  2. Eski anahtar yalnızca eski kopyalar kalmayınca (tüm bağlantılar yenilendikten sonra) kaldırılır.
  3. Erken kaldırılırsa "Bağlantıyı Göster" eski bağlantılarda çalışmaz; bağlantının kendisi çalışmaya devam eder (arama HMAC ile). Yeniden şifreleme aracı yoktur.
- **`CUSTOMER_SESSION_SECRET`:** tüm müşteri oturumları geçersizleşir. Müşteri aynı bağlantıyı yeniden açar; bağlantılar geçerli kalır.

### 3.5 Personel oturum anahtarları
- **`BETTER_AUTH_SECRET`:** tüm personel oturumları geçersizleşir; iki personel yeniden girer. Şifreler etkilenmez (hash anahtardan bağımsız).
- **`RATE_LIMIT_KEY_SECRET`:** giriş sayaçları sıfırlanır (zararsız).

Her yenilemeden sonra: `pnpm check:bundle` gerekmez (değerler istemciye girmez), uygulama günlüklerinde yalnızca kod/ad olduğu kontrol edilir.

## 4. Olay müdahalesi

Her olayda sırasıyla: **Sınırlama → Kanıtın korunması → İnceleme → Kurtarma → Kapanış/eskalasyon.** Uygulama işlem kaydı tutmaz (OD-32); olay kaydı bu runbook dışında (ticket/olay notu) tutulur.

| Senaryo | Sınırlama | Kanıt | İnceleme | Kurtarma | Eskalasyon |
|---|---|---|---|---|---|
| 4.1 Çalınan müşteri bağlantısı | ~~Personel "Bağlantıyı İptal Et/Yenile"~~ — **OD-35: düğmeler şimdilik panelde yok**; action'lar korunur, geliştirici müdahalesi gerekir (D-164 ek: kalıcı silme başlatma da şimdilik panelde yok) (anında; eski oturumlar reddedilir) | **Uygulama içi kanıt yok (OD-32):** görüntüleme/indirme kaydedilmez; yalnızca barındırma sağlayıcısının kayıtları (varsa) | Hangi dosyaların görüntülendiği/indirildiği uygulamadan **belirlenemez**; bağlantıyla erişilebilen tüm aktif dosyalar etkilenmiş sayılır | Müşteriye yeni bağlantı (güvenli kanal) | İndirilmiş PDF'ler geri alınamaz → KVKK ihlal değerlendirmesi (PB-03) |
| 4.2 Personel oturumu/cihaz ele geçirilmesi | İlgili hesabın şifresi `pnpm auth:reset-password` (tüm oturumlarını sonlandırır); gerekirse §3.5 | İş kayıtları (statü geçmişi, kararlar, notlar — işlemi yapan hesap) | Hesabın son iş işlemleri (giriş kayıtları yok — OD-32) | Cihaz temizliği; diğer hesap etkilenmez | KVKK değerlendirmesi |
| 4.3 Veritabanı kimlik bilgisi sızıntısı | §3.2/§3.3 hemen; Neon IP allowlist (plan izin veriyorsa) | Neon erişim kayıtları (varsa) | Hangi rol; runtime rolü iş kayıtlarını güncelleyemez/silemez | Gerekirse §2.3 | Neon destek; KVKK |
| 4.4 B2 anahtarı sızıntısı | Eski anahtar panelde silinir (önce), §3.1 | `pnpm storage:inspect` (bucket public mi, lifecycle/replikasyon değişmiş mi), B2 olay günlükleri (varsa) | Yeni/silinmiş versiyonlar: `pnpm storage:reconcile` (salt okunur rapor) | Değiştirilmiş ayarlar panelden geri alınır | Backblaze destek; KVKK |
| 4.5 Beklenmeyen storage nesnesi | Silinmez | `storage:reconcile` raporu | Sahiplik: anahtar biçimi, başvuru/dosya kaydı | Sahibi kanıtlanırsa normal temizlik; değilse kotada kalır | — |
| 4.6 Takılı kalıcı silme | Silme kuyruğunda kalır; müşteri erişimi zaten kapalı | İlerleme kartı, silme kaydı (`application_deletions.last_error`) | Neden: belirsiz yazım (§5), sağlayıcı hatası, cap | "Silme İşlemini Sürdür"; belirsiz yazımda §5 | — |
| 4.7 Şüpheli kişisel veri sızıntısı | Etkilenen bağlantılar iptal; gerekirse uygulama bakım moduna (hosting) | Log kopyası (kişisel veri içermez) | Kapsam ve kişi sayısı | Kök neden düzeltmesi + regresyon testi | KVKK md. 12/5: "en kısa sürede" ilgiliye ve Kurula bildirim (72 saat Kurul kararı doğrulanmadı — hukuk) |
| 4.8 Sağlayıcı kesintisi | Uygulama fail-closed (503); yazım girişimleri korunur | Sağlayıcı durum sayfası | Belirsiz yazımlar | Kesinti sonrası `storage:reconcile`; belirsizler §5 | — |
| 4.9 Beklenmeyen fatura | Panelde cap'ler sıkılaştırılır (kullanıcı) | Fatura/kullanım ekranı | Egress/depolama artışı nedeni; sağlayıcı egress raporu (uygulamada görüntüleme kaydı yok — OD-32) | Rate limit veya cap ayarı (karar) | Backblaze destek |
| 4.10 Geri yükleme gereksinimi | Müşteri erişimi kapalı | Olay zamanı | Geri yükleme noktası | §2.3–§2.5 | — |

## 5. Sonucu belirsiz storage yazımı kurtarma (D-123, D-127 koşulu)

**Tespit:**
- Silme ilerlemesinde "sonucu kanıtlanmamış yükleme" görünür.
- `storage_write_attempts.state` `UNKNOWN` olur veya uzun süre `IN_PROGRESS`/`ADMITTED` kalır.
- Başka bir işaret: `storage:reconcile` raporu.

**Korunan metadata (değiştirilmez):**
- girişim satırı (başvuru, dosya, nesne anahtarı, durum, sonuç kodu, zamanlar);
- dosya kaydı;
- kota kullanımı;
- silme işlemi kaydı;
- audit.

**Sağlayıcı desteğine güvenle verilebilecekler:**
- bucket adı ve bölge;
- nesne anahtarı (UUID'lerden oluşur, kişisel veri içermez);
- yaklaşık zaman aralığı (UTC);
- istek türü (PutObject);
- uygulama tarafındaki sonuç kodu.

Verilmeyecekler: müşteri adı/iletişim, dosya içeriği, token, uygulama anahtarı.

**Kesin çözüm için yeterli kanıt:**
- Anahtar altındaki **tam** versiyon listesinde (sayfalama bitti, `IsTruncated=false`) girişime atanabilecek tek versiyonun gözlenmesi. Atanırsa CONFIRMED olur ve UNIQUE (object_key, version_id) gereği başka girişime atanamaz.
- Sağlayıcının resmî ve yazılı olarak "bu istek işlenmedi" doğrulaması (destek kaydı). Bu durumda FAILED olur.

**Yetersiz kanıt:**
- süre geçmesi;
- kira (lease) süresinin dolması;
- tek bir boş LIST sonucu (tutarlılık garantisi belgelenmemiş);
- HTTP zaman aşımı;
- istemci tarafı hata mesajı.

**Versiyon gözlemi:**
1. `pnpm storage:reconcile` (salt okunur) çalıştırılır.
2. Ardından uygulamanın silme adımındaki gözlem yoluyla anahtarın versiyonları en az iki kez, zaman aralığıyla listelenir.
3. Her gözlem olay kaydına yazılır.

**Diğer başvuruların korunması:**
- Yalnızca girişimin kendi nesne anahtarı incelenir.
- Önek silme, toplu silme ve joker işlem yasaktır.

**Kota:** belirsiz girişim çözülene kadar kullanımda sayılmaya devam eder.

**Durma koşulları:** kanıt alınamıyorsa başvuru silme kuyruğunda kilitli kalır. Bu kabul edilen güvenli durumdur. Şunlar **yapılmaz**:
- zorla silme;
- elle `CONFIRMED`/`FAILED` yazma;
- trigger devre dışı bırakma;
- DB işaretini değiştirme.

Bu runbook sağlayıcının garanti vermediği senaryolarda çözüm **garantisi vermez**. D-127 koşulu açık kalır: prosedür tanımlıdır ancak gerçek sağlayıcıda denenmemiştir.

## 6. Bakım komutları (PHASE 12.1)

- `pnpm ops:rate-limit-cleanup` — süresi DOLMUŞ `rate_limit_buckets` satırlarını sayar (dry-run); `--apply` 1000'lik partilerle (en fazla 50) siler. Etkin pencerelere dokunmaz; eşzamanlı artışta sınır aşılmaz (SEC-05 testi). Elle/planlı bakımda; ücretli cron/worker yok. Gerçek ortamda ayrı onayla.
- Hesap işlemleri (`pnpm auth:bootstrap`, `pnpm auth:reset-password`) PHASE 12.1'den itibaren **sahip (owner) bağlantısıyla** çalışır (D-144): çalışma zamanı rolü personel hesabı/credential yazamaz. Neon'da migration 0011 uygulanmadan önce de bu komutlar sahip bağlantısıyla çalışır (davranış aynı).

## 7. Parçalı yükleme staging'i (PHASE 12.2 — D-156)
- `pnpm ops:upload-staging-cleanup` — dry-run: süresi dolmuş açık oturum, kirası geçmiş FINALIZING ve silinebilir sonlanmış metadata sayıları. `--apply`: süresi dolmuş açık oturumları EXPIRED yapar (parçalar silinir), 24 saatten eski sonlanmış metadata'yı siler. FINALIZING'e, dosya kayıtlarına ve `storage_write_attempts`'a dokunmaz. Runtime rolüyle; çıktı yalnızca sayı.
- Kalıcı FINALIZING: durum sorgusu/başlatma dosya kaydıyla yakınsatır; dosya `UPLOAD_PENDING` ve süresi geçmişse EXPIRED olur (BR-43 ile aynı), olası nesne `pnpm storage:cleanup` ile versiyona özgü silinir; UNKNOWN girişimler §5'e göre.
- Şifreli staging (D-157): parçalar anahtarsız okunamaz; anahtar sunucuda/DB'de tutulmadığından yarım kalan veya `TRANSFER_MISMATCH` ile biten bir yükleme **kurtarılamaz** (tasarım gereği) — kullanıcı dosyayı yeniden seçer. Destek sırasında anahtar, parça içeriği veya tarayıcı geliştirici araçlarından istek gövdesi istenmez/paylaşılmaz.
- Migration 0012: development `neondb`'ye 2026-11-29'da uygulandı (PO onayı). Başka bir ortam için (ayrı onay; kod dağıtımından önce — aksi hâlde silme talebi ve bağlantı iptali/yenilemesi hata verir, DEPLOYMENT §18): `pnpm db:migrate` (sahip rolü) → `pnpm db:verify` → yetki kontrolü (`upload_sessions` S/I/U/D, `upload_session_chunks` S/I/D). Geri alma: yeni migration ile iki tablo + iki fonksiyon kaldırılır (DATABASE_SCHEMA §9.16).
