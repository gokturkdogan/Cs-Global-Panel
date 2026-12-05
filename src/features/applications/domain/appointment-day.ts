import type { StaffDocumentKind } from "@/config/statuses";

/**
 * Randevu Günü kontrol listesi (D-198): danışanın randevu günü yanında bulunduracağı belgeler ve
 * sistemdeki karşılıkları. Müşteri evrakları başlıkla eşleşir (başvuruya katalog başlığı kopyalanır —
 * D-167 ile aynı yaklaşım); personel belgeleri türle. Karşılığı olmayan madde (ör. biyometrik fotoğraf,
 * banka hesap özetleri — katalogda yok) danışanın getireceği belge olarak gösterilir. Saf modül.
 */
type Source =
  | { readonly customerTitle: string; readonly label: string }
  | { readonly staffKind: StaffDocumentKind; readonly label: string };

type ChecklistDefinition = {
  readonly key: string;
  readonly title: string;
  readonly note?: string;
  readonly sources: readonly Source[];
};

export const APPOINTMENT_DAY_CHECKLIST: readonly ChecklistDefinition[] = [
  {
    key: "passport",
    title: "Pasaport",
    note: "Aslı",
    sources: [{ customerTitle: "Pasaport fotoğrafı", label: "Pasaport" }],
  },
  {
    key: "id-card",
    title: "Kimlik",
    note: "Aslı",
    sources: [{ customerTitle: "Kimlik fotoğrafı", label: "Kimlik" }],
  },
  { key: "biometric-photo", title: "2 adet biyometrik fotoğraf", sources: [] },
  {
    key: "residence",
    title: "E-Devlet yerleşim yeri belgesi",
    sources: [{ customerTitle: "E-devletten: Yerleşim yeri belgesi", label: "Yerleşim yeri" }],
  },
  {
    key: "civil-registry",
    title: "E-Devlet vukuatlı nüfus kayıt örneği",
    sources: [{ customerTitle: "E-devletten: Vukuatlı nüfus kaydı", label: "Nüfus kaydı" }],
  },
  {
    key: "salary-bank",
    title: "Maaşın yattığı bankadan son 3 aylık hesap özeti",
    note: "İmzalı",
    sources: [],
  },
  {
    key: "personal-bank",
    title: "Son 3 aylık kişisel banka hesap özeti",
    note: "İmzalı",
    sources: [],
  },
  {
    key: "hotel",
    title: "Otel rezervasyonu",
    sources: [{ staffKind: "HOTEL_RESERVATION", label: "Otel" }],
  },
  {
    key: "flight",
    title: "Uçak rezervasyonu",
    sources: [{ staffKind: "FLIGHT_RESERVATION", label: "Uçak" }],
  },
  { key: "petition", title: "Dilekçe", sources: [{ staffKind: "PETITION", label: "Dilekçe" }] },
  {
    key: "insurance",
    title: "Seyahat sağlık sigortası",
    sources: [{ staffKind: "TRAVEL_INSURANCE", label: "Sigorta" }],
  },
];

export type ChecklistFile = {
  readonly id: string;
  readonly filename: string;
  readonly label: string;
};

export type ChecklistItem = {
  readonly key: string;
  readonly title: string;
  readonly note: string | null;
  /** Sistemdeki indirilebilir dosyalar (boşsa danışan getirir). */
  readonly files: readonly ChecklistFile[];
};

type FileRef = { readonly id: string; readonly filename: string };

export function buildAppointmentDayChecklist(input: {
  readonly customerDocuments: readonly { readonly id: string; readonly title: string }[];
  readonly staffDocuments: readonly { readonly id: string; readonly kind: StaffDocumentKind }[];
  readonly activeFiles: ReadonlyMap<string, FileRef>;
}): ChecklistItem[] {
  const fileOf = (requirementId: string | undefined) =>
    requirementId === undefined ? undefined : input.activeFiles.get(requirementId);
  return APPOINTMENT_DAY_CHECKLIST.map((item) => ({
    key: item.key,
    title: item.title,
    note: item.note ?? null,
    files: item.sources.flatMap((source) => {
      const requirementId =
        "customerTitle" in source
          ? input.customerDocuments.find((document) => document.title === source.customerTitle)?.id
          : input.staffDocuments.find((document) => document.kind === source.staffKind)?.id;
      const file = fileOf(requirementId);
      return file === undefined
        ? []
        : [{ id: file.id, filename: file.filename, label: source.label }];
    }),
  }));
}

/** Madde metinleri (`Pasaport (aslı)` biçiminde) — kopyalanacak liste ve WhatsApp mesajı ortak. */
export function appointmentDayItemLabels(): string[] {
  return APPOINTMENT_DAY_CHECKLIST.map(
    (item) => `${item.title}${item.note ? ` (${item.note.toLocaleLowerCase("tr-TR")})` : ""}`,
  );
}

/** Danışana gönderilecek düz metin liste ("Listeyi kopyala"). */
export function appointmentDayChecklistText(): string {
  return [
    "Randevu günü yanınızda bulundurmanız gereken belgeler:",
    ...appointmentDayItemLabels().map((label) => `- ${label}`),
  ].join("\n");
}
