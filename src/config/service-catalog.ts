/**
 * Hizmet kataloğu (OD-31) — kod içinde sabit; veritabanında hizmet/şablon tablosu ve uygulama içi hizmet
 * yönetimi YOKTUR. Değişiklik yalnızca bu dosyanın düzenlenip dağıtılmasıyla yapılır.
 *
 * Ağaç: `group` (alt seçenekleri olan kategori) · `service` (seçilebilir; başvuru açılır, evrak listesi
 * başvuruya kopyalanır) · `coming-soon` (listede görünür, seçilince "Bu hizmet yakında verilecektir").
 * Hizmet anahtarı yol segmentlerinden oluşur (`vize-danismanlik/amerika-vizesi/emekli`) ve başvuruya
 * `service_key` olarak yazılır; görünen ad ayrıca `service_name_snapshot` olarak saklanır (katalog sonradan
 * değişse de başvurunun adı ve evrak listesi korunur — BR-30).
 */

/** Müşterinin indirip doldurarak geri yükleyeceği boş form (D-167; `public/forms` altında, kişisel veri yok). */
export type DocumentTemplate = {
  readonly href: string;
  readonly label: string;
};

export type CatalogDocument = {
  /** Evrak adı (2–150 karakter; DB CHECK ile aynı). */
  readonly title: string;
  readonly isRequired: boolean;
  readonly description?: string;
  readonly instructions?: string;
  readonly template?: DocumentTemplate;
};

const DS160_PRE_FORM: CatalogDocument = {
  title: "DS-160 Ön Bilgi Formu",
  isRequired: true,
  instructions:
    'Formu indirin, bilgisayarınızda veya telefonunuzda doldurup kaydedin ve doldurduğunuz PDF\'i buraya yükleyin. Uygulanmayan alanlara "Uygulanmaz", bilmediklerinize "Bilinmiyor" yazın.',
  template: {
    href: "/forms/cs-global-ds160-on-bilgi-formu.pdf",
    label: "Boş formu indir",
  },
};

export type CatalogNode =
  | {
      readonly kind: "group";
      readonly key: string;
      readonly name: string;
      /** Alt seçim alanının etiketi. */
      readonly childLabel: string;
      readonly children: readonly CatalogNode[];
    }
  | {
      readonly kind: "service";
      readonly key: string;
      readonly name: string;
      readonly documents: readonly CatalogDocument[];
    }
  | { readonly kind: "coming-soon"; readonly key: string; readonly name: string };

const soon = (key: string, name: string): CatalogNode => ({ kind: "coming-soon", key, name });

/** Kök seçim alanının etiketi. */
export const CATALOG_ROOT_LABEL = "Hizmet kategorisi";

export const SERVICE_CATALOG: readonly CatalogNode[] = [
  {
    kind: "group",
    key: "vize-danismanlik",
    name: "VİZE DANIŞMANLIK",
    childLabel: "Vize",
    children: [
      {
        kind: "group",
        key: "amerika-vizesi",
        name: "Amerika Vizesi",
        childLabel: "Başvuru türü",
        children: [
          {
            kind: "service",
            key: "emekli",
            name: "Emekli",
            documents: [
              DS160_PRE_FORM,
              { title: "Pasaport fotoğrafı", isRequired: true },
              { title: "Varsa eski vizeler ve giriş-çıkış damgaları", isRequired: false },
              { title: "Kimlik fotoğrafı", isRequired: true },
              { title: "E-devletten: Yerleşim yeri belgesi", isRequired: true },
              { title: "E-devletten: Vukuatlı nüfus kaydı", isRequired: true },
              { title: "E-devletten: SGK hizmet dökümü", isRequired: true },
              { title: "E-devletten: Emekli belgesi", isRequired: true },
              { title: "Araç – tapu fotokopisi", isRequired: false },
              { title: "Evcil hayvan karnesi", isRequired: false },
              { title: "Türkiye'de devam eden kursu varsa belgesi", isRequired: false },
            ],
          },
          soon("isveren", "İşveren"),
          soon("maasli", "Maaşlı"),
          soon("memur", "Memur"),
        ],
      },
      soon("arabistan-vizesi", "Arabistan Vizesi"),
      soon("cin-vizesi", "Çin Vizesi"),
      soon("d-tipi-ulusal-vize", "D Tipi Ulusal Vize"),
      soon("kanada-vizesi", "Kanada Vizesi"),
      soon("rusya-vizesi", "Rusya Vizesi"),
      soon("schengen-vize", "Schengen Vize"),
      soon("uk-vize", "UK Vize"),
    ],
  },
  soon("yabanci-danismanlik", "YABANCI DANIŞMANLIK"),
];

export type CatalogService = {
  /** Yol anahtarı (`a/b/c`). */
  readonly key: string;
  /** Başvuruya yazılan görünen ad: kök kategori hariç yol adları (ör. "Amerika Vizesi — Emekli"). */
  readonly name: string;
  readonly documents: readonly CatalogDocument[];
};

/** Anahtar biçimi (DB CHECK ile aynı). */
export const SERVICE_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
export const SERVICE_KEY_MAX_LENGTH = 200;

function collect(
  nodes: readonly CatalogNode[],
  path: readonly CatalogNode[],
  out: CatalogService[],
): CatalogService[] {
  for (const node of nodes) {
    const trail = [...path, node];
    if (node.kind === "group") collect(node.children, trail, out);
    if (node.kind === "service") {
      out.push({
        key: trail.map((item) => item.key).join("/"),
        name: (trail.length > 1 ? trail.slice(1) : trail).map((item) => item.name).join(" — "),
        documents: node.documents,
      });
    }
  }
  return out;
}

/** Seçilebilir tüm hizmetler (katalog sırasıyla). */
export const CATALOG_SERVICES: readonly CatalogService[] = collect(SERVICE_CATALOG, [], []);

/**
 * Evrak başlığına bağlı boş form. Başvuruya yalnızca başlık kopyalandığından (BR-30) eşleşme katalogdaki
 * başlıkla yapılır; başlığı katalogda olmayan evrakta şablon yoktur.
 */
export function findDocumentTemplate(title: string): DocumentTemplate | null {
  for (const service of CATALOG_SERVICES) {
    const match = service.documents.find(
      (document) => document.title === title && document.template,
    );
    if (match?.template) return match.template;
  }
  return null;
}

/** Seçilebilir hizmeti anahtarıyla bulur; "yakında" veya bilinmeyen anahtar → `null`. */
export function findCatalogService(key: string): CatalogService | null {
  return CATALOG_SERVICES.find((service) => service.key === key) ?? null;
}
