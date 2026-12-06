/** Kullanıcıya gösterilen Türkçe mesajlar (tek kaynak). İç ayrıntı, token veya hata kodu içermez. */
export const messages = {
  auth: {
    invalidCredentials: "Kullanıcı adı veya şifre hatalı.",
    rateLimited: "Çok fazla giriş denemesi yapıldı. Lütfen 15 dakika sonra tekrar deneyin.",
    unavailable: "Giriş şu anda yapılamıyor. Lütfen daha sonra tekrar deneyin.",
  },
  dashboard: {
    loadFailedTitle: "Veriler yüklenemedi.",
    loadFailedDescription:
      "Bilgiler şu anda görüntülenemiyor. Lütfen biraz sonra tekrar deneyin; sorun sürerse sayfayı yenileyin.",
    notReadyTitle: "Henüz kullanıma hazır değil",
    notReadyDescription: "Bu bölüm sonraki geliştirme aşamasında kullanıma açılacak.",
    newApplicationUnavailable: "Başvuru oluşturma sonraki aşamada kullanıma açılacak.",
    notFoundTitle: "Sayfa bulunamadı",
    notFoundDescription: "Aradığınız sayfa mevcut değil veya taşınmış olabilir.",
  },
  common: {
    conflict:
      "Bu kayıt başka bir işlem tarafından güncellendi. Lütfen sayfayı yenileyip tekrar deneyiniz.",
    notFound: "Kayıt bulunamadı. Silinmiş veya erişilemez olabilir.",
    validation: "Lütfen işaretli alanları kontrol edin.",
    internal: "İşlem şu anda tamamlanamadı. Lütfen biraz sonra tekrar deneyin.",
    unauthenticated: "Oturumunuz sona ermiş. Lütfen yeniden giriş yapın.",
    saved: "Değişiklikler kaydedildi.",
  },
  applications: {
    created: "Başvuru başarıyla oluşturuldu!",
    serviceUnavailable: "Seçilen hizmet şu anda verilmiyor. Lütfen başka bir hizmet seçin.",
    serviceComingSoon: "Bu hizmet yakında verilecektir.",
    tokenConfigMissing:
      "Müşteri bağlantısı şu anda oluşturulamıyor (sunucu yapılandırması eksik). İşlem yapılmadı.",
    linkUnavailable: "Bu başvurunun aktif müşteri bağlantısı yok.",
    linkRevoked: "Bağlantı iptal edildi. İptal edilen bağlantı tekrar kullanılamaz.",
    linkRotated: "Yeni bağlantı oluşturuldu. Eski bağlantı artık geçersiz.",
    linkCreated: "Yeni müşteri bağlantısı oluşturuldu.",
    linkCopied: "Bağlantı panoya kopyalandı.",
    messageCopied: "Mesaj panoya kopyalandı.",
    copyFailed: "Panoya kopyalanamadı. Metni seçip elle kopyalayın.",
    contactChangeNotice:
      "Telefon veya e-posta değişirse müşterinin eski bağlantısı geçersiz olur ve otomatik olarak yeni bağlantı oluşturulur. Yeni bağlantıyı müşteriyle tekrar paylaşmayı unutmayın.",
    contactChangedWarning:
      "İletişim bilgisi değiştiği için müşterinin eski bağlantısı geçersiz oldu ve yeni bağlantı oluşturuldu. Yeni bağlantıyı müşteriyle tekrar paylaşın.",
    emptyTitle: "Henüz başvuru bulunmuyor.",
    emptyDescription: "Yeni Başvuru ile ilk başvuruyu oluşturabilirsiniz.",
    noResults: "Aramanıza veya filtrelere uygun başvuru bulunamadı.",
    validation: {
      firstNameRequired: "Ad zorunludur.",
      lastNameRequired: "Soyad zorunludur.",
      nameLength: "En fazla 100 karakter olabilir.",
      nameInvalid: "Yalnızca harf, boşluk, kesme işareti, tire ve nokta kullanılabilir.",
      phoneRequired: "Telefon numarası zorunludur.",
      phoneInvalid: "Geçerli bir telefon numarası girin (ör. 0532 123 45 67 veya +49 …).",
      emailRequired: "E-posta adresi zorunludur.",
      emailInvalid: "Geçerli bir e-posta adresi girin.",
      serviceRequired: "Hizmet seçin.",
    },
  },
  portal: {
    invalidTitle: "Bağlantınız kullanılamıyor",
    invalidDescription:
      "Bu bağlantı geçersiz veya kullanım dışı olabilir. Lütfen CS Global ile iletişime geçiniz.",
    expiredTitle: "Oturumunuz sona erdi",
    expiredDescription: "Devam etmek için size gönderilen başvuru bağlantısını yeniden açınız.",
    contextTitle: "Bu sayfa artık güncel değil",
    contextDescription:
      "Bu tarayıcıda başka bir başvuru bağlantısı açıldı. Bu başvuruyu görüntülemek için size gönderilen bağlantıyı yeniden açınız.",
    unavailableTitle: "Şu anda erişilemiyor",
    unavailableDescription:
      "Başvuru paneliniz geçici olarak görüntülenemiyor. Lütfen biraz sonra tekrar deneyiniz veya size gönderilen bağlantıyı yeniden açınız.",
    contactSoon: "İletişim bilgisi yakında eklenecek.",
    privateLink: "Bu bağlantı size özeldir, başkalarıyla paylaşmayınız.",
    entryTitle: "Başvuru Takip Paneli",
    entryDescription:
      "Başvurunuzun güncel durumunu takip etmek ve gerekli belgelerinizi yüklemek için devam edin.",
    entryButton: "Başvurumu Görüntüle",
    entrySafety: "Bağlantınız yalnızca siz devam ettiğinizde kullanılır.",
    entryPending: "Açılıyor…",
    progressDisclaimer:
      "Bu gösterge danışmanlık sürecinin aşamasını gösterir; vize sonucu veya süre hakkında bilgi vermez.",
    completedNote: "Resmî vize sonucu değildir.",
  },
  files: {
    uploadButton: "PDF Yükle",
    uploadOnBehalf: "Müşteri Adına PDF Yükle",
    replaceButton: "Değiştir",
    download: "Dosyayı İndir",
    // PHASE 11 (11.C) / PHASE 12.2: aşamalar gerçek olaylara bağlıdır; sahte yüzde yoktur. "Yükleniyor"
    // yüzdesi tarayıcının gerçek aktarım ilerlemesidir (parçalı yolda tüm parçaların toplamı); sunucudaki
    // doğrulama + kayıt süresi belirsiz gösterilir. "Yükleme tamamlandı" YALNIZCA sunucu onayından sonra.
    stateQueued: "Yükleme bekleniyor",
    stateChecking: "Dosya hazırlanıyor…",
    stateUploading: "Yükleniyor",
    stateProcessing: "Dosya doğrulanıyor",
    stateProcessingHint:
      "Bu adım dosya boyutuna göre birkaç saniye sürebilir. Sayfadan ayrılmayın.",
    stateDone: "Yükleme tamamlandı",
    /** D-195: kompakt yüklemede anlık durum (yükleme bitince kaybolur; sonuç toast'ta). */
    liveChecking: "Hazırlanıyor…",
    liveUploading: "Yükleniyor",
    liveProcessing: "PDF taranıyor ve kontrol ediliyor…",
    uploadedToast: "PDF yüklendi.",
    removedToast: "Dosya kaldırıldı.",
    stateFailed: "Yükleme başarısız",
    stateCancelled: "Yükleme iptal edildi",
    stateExpired: "Yükleme oturumunun süresi doldu",
    stateUncertain: "Yükleme sonucu kontrol ediliyor",
    queueProgress: (done: number, total: number) => `${done} / ${total} dosya yüklendi`,
    cancelUpload: "İptal Et",
    retryUpload: "Tekrar Dene",
    recheckUpload: "Sonucu Kontrol Et",
    keptPrevious: "Önceki dosyanız korunuyor.",
    replaceConfirmTitle: "Dosya değiştirilsin mi?",
    replaceConfirmDescription: "Yeni dosya doğrulanıp kaydedildiğinde mevcut dosyanın yerini alır.",
    replaceConfirmApprovedNote:
      "Bu evrak onaylı. Yeni dosya yüklenirse önceki onay yeni dosyaya aktarılmaz ve evrak yeniden incelemeye düşer.",
    notPdf: "Lütfen geçerli bir PDF dosyası yükleyiniz.",
    empty: "Dosya boş görünüyor. Lütfen geçerli bir PDF seçiniz.",
    tooLarge:
      "Yüklemek istediğiniz PDF dosyası maksimum 10 MB boyutunda olabilir. Lütfen dosya boyutunu küçülterek tekrar deneyiniz.",
    // PHASE 12.2 (parçalı yükleme): metinler Product Owner tarafından birebir belirlendi.
    uploadExpired: "Yükleme süresi doldu. Lütfen dosyanızı yeniden seçiniz.",
    uploadUncertain: "Yükleme sonucu kontrol ediliyor. Lütfen aynı dosyayı tekrar yüklemeyiniz.",
    uploadCapacity: "Şu anda yükleme kapasitesi dolu. Lütfen kısa bir süre sonra tekrar deneyiniz.",
    uploadCancelled: "Yükleme iptal edildi.",
    transferMismatch: "Dosya aktarımı doğrulanamadı. Lütfen dosyanızı yeniden seçiniz.",
    chunkedRequired: "Bu boyuttaki dosyalar parçalı yükleme ile gönderilmelidir.",
    activeContent:
      "Bu PDF etkileşimli/aktif içerik (ör. betik veya otomatik eylem) içerdiği için kabul edilemiyor. Lütfen belgeyi yeniden PDF olarak kaydedip tekrar deneyiniz.",
    embeddedFile: "Bu PDF içine gömülü dosya içerdiği için kabul edilemiyor.",
    encrypted: "Şifre korumalı PDF yüklenemez. Lütfen şifresiz bir kopya yükleyiniz.",
    malformed: "Dosya bozuk veya okunamıyor. Lütfen belgeyi yeniden kaydedip tekrar deneyiniz.",
    resourceLimit:
      "Dosya çok karmaşık olduğu için kontrol edilemedi. Lütfen daha sade bir PDF deneyiniz.",
    notAllowed: "Bu evrak için şu anda dosya yüklenemez.",
    conflict: "Bu evrak bu sırada güncellendi. Lütfen sayfayı yenileyiniz.",
    inProgress: "Bu evrak için devam eden bir yükleme var. Lütfen biraz sonra tekrar deneyiniz.",
    stateChanged: "Başvurunuzun durumu bu sırada değiştiği için dosya kaydedilemedi.",
    quotaFullTitle: "Depolama kapasitesi dolu.",
    quotaFull: "Şu anda yeni evrak yüklenemiyor. Lütfen CS Global ile iletişime geçiniz.",
    providerLimit: "Günlük dosya erişim sınırına ulaşıldı. Lütfen daha sonra tekrar deneyiniz.",
    unavailable: "Dosya şu anda işlenemiyor. Lütfen biraz sonra tekrar deneyiniz.",
    busy: "Sistem şu anda yoğun. Lütfen biraz sonra tekrar deneyiniz.",
    rateLimited: "Çok sayıda dosya isteği yapıldı. Lütfen bir süre sonra tekrar deneyiniz.",
    rangeNotSatisfiable: "İstenen dosya bölümü geçersiz.",
    accessEnded:
      "Oturumunuz sona erdi veya bağlantınız artık geçerli değil. Lütfen size gönderilen bağlantıyı yeniden açınız.",
    contextChanged:
      "Bu sayfa artık güncel değil: bu tarayıcıda başka bir başvuru açıldı. Dosya yüklenmedi.",
    network:
      "Bağlantı kesildi. Dosya kaydedilmemiş olabilir; lütfen sayfayı yenileyip kontrol ediniz.",
    unauthenticated: "Oturumunuz sona erdi. Lütfen yeniden giriş yapınız.",
    noFile: "Henüz dosya yüklenmedi.",
    capacityTitle: "Dosya Depolama",
    capacityWarningTitle: "Depolama kapasitesi dolmak üzere.",
    capacityWarning:
      "Ücretsiz depolama sınırınıza yaklaşıyorsunuz. Yeni yüklemelerin durmaması için kapasiteyi kontrol ediniz.",
    capacityFull: "Şu anda yeni evrak yüklenemiyor (uygulama kapasite sınırı).",
    capacityNote: "Uygulama kayıtlarından hesaplanır (sağlayıcı faturalama verisi değildir).",
    capacityUnavailable: "Depolama kullanımı şu anda hesaplanamıyor.",
  },
  appointmentAccount: {
    saved: "Randevu hesabı bilgileri kaydedildi.",
    unavailable: "Randevu hesabı bilgileri şu anda gösterilemiyor.",
    required: "Bu alan zorunludur.",
    tooLong: "Bu alan çok uzun.",
    email: "Geçerli bir e-posta adresi giriniz.",
    passwordMismatch: "Şifreler eşleşmiyor.",
    invalidCharacters: "Metin geçersiz karakter içeriyor.",
  },
  appointmentBooking: {
    saved: "Randevu bilgileri kaydedildi.",
    time: "Geçerli bir saat seçiniz.",
    consulate: "Konsolosluk 1–200 karakter olmalıdır.",
  },
  mockInterview: {
    saved: "Mülakat provası tarihi kaydedildi.",
    notActive: "Bu aşama randevu tarihine 10 gün kala aktif hale gelir.",
    notDue: "Prova yapıldı, yalnızca prova günü geldiğinde işaretlenebilir.",
    outOfRange:
      "Mülakat provası bugün veya sonrası ve randevu tarihinden en az 5 gün önce olmalıdır.",
  },
  followUp: {
    marked: "Görüşüldü olarak işaretlendi.",
    unmarked: "Görüşüldü işareti kaldırıldı.",
  },
  appointmentDay: {
    listCopied: "Belge listesi panoya kopyalandı.",
  },
  reservations: {
    incomplete: "Müşteriyi bilgilendirmeden önce dört rezervasyon belgesinin hepsini ekleyin.",
    promptCopied: "Komut panoya kopyalandı.",
  },
  appointmentDates: {
    saved: "Uygun randevu tarihleri kaydedildi.",
    invalid: "Geçerli bir tarih seçiniz.",
    distinct: "Üç farklı tarih seçiniz.",
    past: "Geçmiş bir tarih seçilemez.",
  },
  workflow: {
    stateChanged: "Başvurunun durumu değişmiş. Lütfen sayfayı yenileyip tekrar deneyiniz.",
    alreadyUnderReview: "Başvurunuz zaten incelemede.",
    notAllowed: "Bu işlem başvurunun mevcut durumunda yapılamaz.",
    staleFile:
      "Bu evrak inceleme sırasında değiştirilmiş. Lütfen güncel dosyayı açarak yeniden inceleyiniz.",
    accessEnded: "Oturumunuz sona erdi. Size gönderilen bağlantıyı yeniden açınız.",
    contextChanged:
      "Bu sayfa artık güncel değil: bu tarayıcıda başka bir başvuru açıldı. İşlem yapılmadı.",
    unavailable: "İşleminiz şu anda gerçekleştirilemiyor. Lütfen daha sonra tekrar deneyiniz.",
    revisionMessageLength: "Düzeltme açıklaması 10–1000 karakter olmalıdır.",
    commentLength: "Yorum 1–2000 karakter olmalıdır.",
    controlCharacters: "Metin geçersiz karakter içeriyor.",
    blockers: {
      WRONG_STATUS: "Başvurunun mevcut durumu bu işleme izin vermiyor.",
      MISSING_REQUIRED: "İncelemeye göndermek için tüm zorunlu evrakları yüklemelisiniz.",
      UPLOAD_IN_PROGRESS: "Devam eden bir dosya yüklemesi var; tamamlanmasını bekleyiniz.",
      REVISION_PENDING: "Düzeltme istenen evraklar için yeni dosya yüklenmelidir.",
      PENDING_REVIEW: "İnceleme bekleyen evraklar var.",
      NO_REVISION: "Düzeltme istenen evrak yok.",
      NOT_ALL_APPROVED:
        "Zorunlu evrakların ve yüklenmiş isteğe bağlı evrakların tamamı onaylanmalıdır.",
      DS160_CONFIRMATION_MISSING: "Randevu aşamasına geçmek için DS-160 onay belgesini yükleyin.",
      APPOINTMENT_ACCOUNT_MISSING:
        "Vize Harcı aşamasına geçmek için randevu hesabı bilgilerini kaydedin.",
      PREFERRED_DATES_MISSING:
        "Randevu Alma aşamasına geçmek için danışandan alınan 3 uygun tarihi kaydedin.",
      APPOINTMENT_NOT_BOOKED:
        "Hazırlık Planlaması'na geçmek için alınan randevu bilgilerini kaydedin.",
      CUSTOMER_NOT_NOTIFIED:
        'Hazırlık Planlaması\'na geçmek için müşteriyi bilgilendirip "Müşteri bilgilendirildi" olarak işaretleyin.',
      APPOINTMENT_DAY_NOT_NOTIFIED:
        'Geri Bildirim aşamasına geçmek için müşteriyi bilgilendirip "Müşteri bilgilendirildi" olarak işaretleyin.',
      FOLLOW_UP_NOT_DONE:
        'Süreci tamamlamak için danışanla görüşüp "Görüşüldü" olarak işaretleyin.',
      RESERVATION_DOCUMENTS_MISSING:
        "Randevu Günü aşamasına geçmek için dört rezervasyon belgesinin hepsini ekleyin.",
      RESERVATIONS_NOT_NOTIFIED:
        'Randevu Günü aşamasına geçmek için müşteriyi bilgilendirip "Müşteri bilgilendirildi" olarak işaretleyin.',
      MOCK_INTERVIEW_NOT_DONE:
        'Rezervasyonlar aşamasına geçmek için provayı "Prova yapıldı" olarak işaretleyin.',
      MOCK_INTERVIEW_NOT_SET: "Prova aşamasına geçmek için mülakat provası tarihini kaydedin.",
      VISA_FEE_NOT_PAID:
        'Randevu Tarihi aşamasına geçmek için vize harcı ödemesini "Ödeme tamamlandı" olarak işaretleyin.',
    },
    submitButton: "İncelemeye Gönder",
    resubmitButton: "Yeniden İncelemeye Gönder",
    submitConfirmTitle: "Evraklarınızı incelemeye göndermek istiyor musunuz?",
    submitConfirmDescription:
      "İnceleme süresince evraklarınızı değiştiremezsiniz. Gerekli görülürse danışmanlarımız sizden düzeltme isteyecektir.",
    submitted: "Evraklarınız incelemeye gönderildi.",
    removeButton: "Kaldır",
    removeConfirmTitle: "Dosya kaldırılsın mı?",
    removeConfirmDescription:
      "Dosya bu evrakın güncel dosyası olmaktan çıkarılır. Yeni bir PDF yükleyebilirsiniz.",
    removeConfirmStaffDescription:
      "Dosya bu evrakın aktif dosyası olmaktan çıkarılır; dosya geçmişinde korunur (fiziksel olarak silinmez).",
    approve: "Onayla",
    requestRevision: "Düzeltme İste",
    approveConfirmTitle: "Evrak onaylansın mı?",
    revisionDialogTitle: "Düzeltme iste",
    revisionMessageLabel: "Müşteriye görünecek düzeltme açıklaması",
    revisionMessageHint: "10–1000 karakter. Müşteri bu metni evrak kartında görür.",
    commentLabel: "Müşteriye görünecek yorum",
    commentHint: "Müşteri bu metni başvuru panelinde görür. Düzenlenemez ve silinemez.",
    commentAdd: "Yorum Ekle",
    commentAdded: "Yorum eklendi.",
    idempotencyConflict:
      "Bu işlem başka bir istekle çakıştı. Lütfen sayfayı yenileyip yorumu yeniden gönderiniz.",
    commentsTitle: "Müşteriye görünen yorumlar",
    noComments: "Henüz yorum yok.",
    transitionDone: "Başvuru durumu güncellendi.",
  },
  internalNotes: {
    title: "Şirket İçi Notlar",
    description: "Yalnızca şirket personeli tarafından görülebilir.",
    label: "Yeni not",
    add: "Not Ekle",
    adding: "Ekleniyor…",
    added: "Not eklendi.",
    length: "Not 1–5000 karakter olmalıdır.",
    limited: (count: number) => `En yeni ${count} not gösteriliyor.`,
    loadOlder: "Daha eski notları göster",
    loadingOlder: "Yükleniyor…",
    idempotencyConflict:
      "Bu işlem başka bir istekle çakıştı. Lütfen sayfayı yenileyip notu yeniden gönderiniz.",
    unavailable: "Not şu anda kaydedilemiyor. Metniniz korunuyor; lütfen tekrar deneyiniz.",
  },
  deletion: {
    sectionTitle: "Tehlikeli İşlemler",
    sectionDescription:
      "Kalıcı silme; iptal, tamamlama veya dosya kaldırmadan farklıdır ve geri alınamaz.",
    button: "Başvuruyu Kalıcı Olarak Sil",
    dialogTitle: "Başvuruyu kalıcı olarak silmek üzeresiniz",
    dialogScope:
      "Bu işlem başvuruya ait kişisel bilgileri, yüklenen PDF dosyalarını, önceki dosya versiyonlarını, yorumları, şirket içi notları ve müşteri bağlantısını mevcut silme politikası kapsamında kaldıracaktır.",
    dialogIrreversible: "Bu işlem geri alınamaz.",
    dialogRetention:
      "Bu işlemi yalnızca ilgili verilerin saklanmasına ilişkin yükümlülükleriniz sona erdiğinde gerçekleştiriniz. Saklama yükümlülüklerinizi kontrol ediniz.",
    dialogBackups:
      "Canlı kayıtlar ve depolama nesneleri silinir; sağlayıcı yedekleri ve kayıtları hemen silinmeyebilir.",
    reasonLabel: "Silme gerekçesi (personel içi)",
    reasonRequired: "Silme gerekçesi zorunludur.",
    reasonLength: "Silme gerekçesi 1–1000 karakter olmalıdır.",
    confirmLabel: (number: string) => `Onaylamak için başvuru numarasını yazınız: ${number}`,
    confirmMismatch: "Yazılan başvuru numarası bu başvuruyla eşleşmiyor.",
    cancel: "Vazgeç",
    start: "Kalıcı Silmeyi Başlat",
    starting: "Başlatılıyor…",
    requested: "Kalıcı silme başlatıldı. Müşteri erişimi kapatıldı.",
    progressTitle: "Kalıcı Silme Devam Ediyor",
    accessClosed: "Bu başvurunun müşteri erişimi ve tüm işlemleri kapatılmıştır.",
    resume: "Silme İşlemini Sürdür",
    resuming: "Sürdürülüyor…",
    noBackground:
      "Silme arka planda kendiliğinden ilerlemez; kalan adımlar bu düğmeyle sürdürülür. Sayfayı kapatmanız işlemi iptal etmez.",
    inventoryPending: "Hazırlanıyor",
    inventoryReady: "Hazır",
    physicalProgress: (done: number, total: number) => `${done} / ${total} doğrulandı`,
    databasePending: "Bekliyor",
    busy: "Bu silme işleminin bir adımı şu anda başka bir istekle yürütülüyor. Lütfen biraz sonra tekrar deneyiniz.",
    deleted: "Başvuru kalıcı olarak silindi.",
    stepDone: "Silme adımı tamamlandı. Kalan işlemler için sürdürünüz.",
    errors: {
      STORAGE_UNAVAILABLE:
        "Depolama hizmetine şu anda erişilemiyor. Silme işlemi güvenli şekilde durduruldu. Daha sonra yeniden deneyebilirsiniz.",
      STORAGE_LIMIT:
        "Depolama sağlayıcısının işlem sınırına ulaşıldı. Silme işlemi güvenli şekilde durduruldu. Daha sonra yeniden deneyebilirsiniz.",
      STORAGE_FORBIDDEN:
        "Depolama sağlayıcısı silme işlemini reddetti (yetki veya saklama politikası). Dosyalar silinmedi; teknik inceleme gerekiyor.",
      STORAGE_NOT_CONFIGURED:
        "Depolama yapılandırması kullanılamıyor. Dosyalar silinmedi; teknik inceleme gerekiyor.",
      LISTING_INCOMPLETE: "Dosya envanteri tek adımda tamamlanamadı. Silme işlemini sürdürünüz.",
      UNKNOWN_OBJECT:
        "Bu başvurunun depolama alanında sahipliği doğrulanamayan bir nesne bulundu. Hiçbir şey silinmeden durduruldu; teknik inceleme gerekiyor.",
      OWNERSHIP_CONFLICT:
        "Depolama envanterinde başka bir kayda ait nesne bulundu. Hiçbir şey silinmeden durduruldu; teknik inceleme gerekiyor.",
      VERIFICATION_PENDING:
        "Bazı dosya versiyonlarının silindiği henüz doğrulanamadı. Silme işlemini sürdürünüz.",
      FINALIZATION_FAILED:
        "Dosyalar silindi ancak veritabanı temizliği tamamlanamadı. Silme işlemini sürdürünüz.",
      UPLOAD_OUTCOME_UNKNOWN:
        "Silme işlemi güvenli şekilde bekletiliyor. Daha önce başlatılmış bir dosya yüklemesinin sonucu henüz kesin olarak doğrulanamadı. Müşteri erişimi kapalıdır; başvuru kayıtları güvenlik amacıyla korunmaktadır.",
      LEGACY_UNVERIFIED:
        "Bu başvuruda yazım takibi bulunmayan eski bir dosya kaydı var. Kayıtlar güvenlik amacıyla korunuyor; teknik inceleme gerekiyor.",
    },
    unresolvedWrites: (count: number) =>
      `Sonucu doğrulanamayan dosya yüklemesi: ${count}. Bu yüklemelerin dosyası depolamada görülünce silinir; görülmedikçe silme tamamlanmaz (süre geçmesi kanıt sayılmaz).`,
    manualReview: "Teknik inceleme gerekiyor",
    retryable: "Yeniden denenebilir",
    queueTitle: "Silme İşlemleri",
    queueDescription:
      "Kalıcı silme süreci tamamlanmamış başvurular. Bu başvurular normal listelerde ve sayaçlarda yer almaz.",
    queueEmpty: "Devam eden silme işlemi yok.",
    unavailable: "Silme işlemi şu anda gerçekleştirilemiyor. Lütfen daha sonra tekrar deneyiniz.",
  },
  validation: {
    nameRequired: "Hizmet adı zorunludur.",
    nameLength: "Hizmet adı 2–150 karakter olmalıdır.",
    titleRequired: "Evrak adı zorunludur.",
    titleLength: "Evrak adı 2–150 karakter olmalıdır.",
    invalidCharacters:
      "Yalnızca harf, rakam, boşluk ve - – — ( ) . , & / ' + : karakterleri kullanılabilir; ilk karakter harf veya rakam olmalıdır.",
    descriptionLength: "Açıklama en fazla 2000 karakter olabilir.",
    instructionsLength: "Talimat en fazla 4000 karakter olabilir.",
    controlCharacters: "Metin geçersiz karakter içeriyor.",
  },
} as const;
