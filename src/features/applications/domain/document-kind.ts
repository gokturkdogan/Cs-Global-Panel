/**
 * Evrak türü (yalnızca görsel — PHASE 13.2): evrak başlığındaki anahtar kelimelerden ikon seçimi. İş kuralı,
 * statü veya doğrulama değildir; eşleşme yoksa genel belge ikonu. Başlık snapshot metnidir (katalogdan).
 */
export type DocumentKind =
  | "passport"
  | "visa"
  | "identity"
  | "residence"
  | "family"
  | "employment"
  | "pension"
  | "property"
  | "pet"
  | "education"
  | "bank"
  | "insurance"
  | "travel"
  | "photo"
  | "generic";

const RULES: readonly (readonly [DocumentKind, RegExp])[] = [
  ["passport", /pasaport/],
  ["visa", /vize|damga/],
  ["identity", /kimlik|nüfus cüzdan/],
  ["family", /nüfus|aile|evlilik/],
  ["residence", /yerleşim|ikamet|adres/],
  ["pension", /emekli/],
  ["employment", /sgk|hizmet dökümü|maaş|bordro|işveren|çalışma|faaliyet|vergi/],
  ["property", /tapu|araç|ruhsat/],
  ["pet", /evcil|hayvan/],
  ["education", /kurs|okul|öğrenci|diploma|transkript/],
  ["bank", /banka|hesap|döküm/],
  ["insurance", /sigorta/],
  ["travel", /uçak|bilet|rezervasyon|otel|seyahat/],
  ["photo", /fotoğraf|biyometrik/],
];

export function documentKindOf(title: string): DocumentKind {
  const text = title.toLocaleLowerCase("tr-TR");
  return RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? "generic";
}
