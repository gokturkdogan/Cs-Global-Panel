"use client";

import { describedBy, FormField } from "@/components/dashboard/form-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { MAX_PDF_SIZE_BYTES } from "@/config/constants";
import {
  CATALOG_ROOT_LABEL,
  findCatalogService,
  SERVICE_CATALOG,
  type CatalogNode,
} from "@/config/service-catalog";
import { RequiredBadge } from "@/features/documents/components/required-badge";
import { messages } from "@/lib/messages";

const MAX_PDF_MB = MAX_PDF_SIZE_BYTES / (1024 * 1024);

export type ServiceSelection =
  | { readonly kind: "none" }
  | { readonly kind: "coming-soon" }
  | { readonly kind: "service"; readonly key: string };

type Level = {
  readonly label: string;
  readonly options: readonly CatalogNode[];
  readonly selected: CatalogNode | undefined;
};

/** Seçili yol → gösterilecek seçim alanları (her `group` bir alt alan açar). */
function levelsOf(path: readonly string[]): Level[] {
  const levels: Level[] = [];
  let options: readonly CatalogNode[] = SERVICE_CATALOG;
  let label = CATALOG_ROOT_LABEL;
  for (let depth = 0; ; depth += 1) {
    const selected = options.find((node) => node.key === path[depth]);
    levels.push({ label, options, selected });
    if (selected?.kind !== "group") return levels;
    label = selected.childLabel;
    options = selected.children;
  }
}

/** Yolun seçim sonucu: seçilebilir hizmet (anahtar), "yakında" veya henüz seçim yok. */
export function selectionOf(path: readonly string[]): ServiceSelection {
  const last = levelsOf(path).at(-1)?.selected;
  if (last === undefined) return { kind: "none" };
  if (last.kind === "coming-soon") return { kind: "coming-soon" };
  if (last.kind === "service") return { kind: "service", key: path.join("/") };
  return { kind: "none" };
}

type Props = {
  readonly path: readonly string[];
  readonly onChange: (path: string[]) => void;
  readonly error: string | undefined;
  readonly firstFieldRef: (element: HTMLSelectElement | null) => void;
};

/**
 * Kod içi hizmet kataloğundan adım adım seçim (OD-31): kategori → vize → başvuru türü. Alt seçeneği
 * olmayan hizmet seçilince doğrudan evrak listesi görünür; "yakında" olan seçilince bilgi mesajı görünür
 * ve başvuru oluşturulamaz (sunucu da reddeder). Evrak listesi katalogdan gelir; sunucu çağrısı yoktur.
 */
export function ServicePicker({ path, onChange, error, firstFieldRef }: Props) {
  const levels = levelsOf(path);
  const selection = selectionOf(path);
  const service = selection.kind === "service" ? findCatalogService(selection.key) : null;

  return (
    <div className="grid gap-4" data-testid="service-picker">
      {levels.map((level, depth) => {
        const id = depth === 0 ? "application-serviceKey" : `application-serviceKey-${depth}`;
        const last = depth === levels.length - 1;
        const fieldError = last ? error : undefined;
        return (
          <FormField key={id} id={id} label={level.label} required error={fieldError}>
            <select
              ref={depth === 0 ? firstFieldRef : undefined}
              id={id}
              value={level.selected?.key ?? ""}
              onChange={(event) =>
                onChange(
                  event.target.value === ""
                    ? path.slice(0, depth)
                    : [...path.slice(0, depth), event.target.value],
                )
              }
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={describedBy(id, { error: fieldError })}
              className="h-10 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none aria-invalid:border-destructive md:text-sm"
            >
              <option value="">Seçin</option>
              {level.options.map((node) => (
                <option key={node.key} value={node.key}>
                  {node.kind === "coming-soon" ? `${node.name} (yakında)` : node.name}
                </option>
              ))}
            </select>
          </FormField>
        );
      })}

      <div aria-live="polite" data-testid="service-preview" className="grid gap-3">
        {selection.kind === "coming-soon" ? (
          <Alert role="note" data-testid="service-coming-soon">
            <AlertDescription>{messages.applications.serviceComingSoon}</AlertDescription>
          </Alert>
        ) : null}
        {service !== null ? (
          <>
            <h3 className="text-sm font-semibold text-foreground">
              Müşteriden istenecek evraklar ({service.documents.length})
            </h3>
            <ol className="grid gap-2">
              {service.documents.map((document, index) => (
                <li key={document.title} className="grid gap-1 rounded-lg border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="text-sm font-medium wrap-anywhere">
                      <span className="mr-1.5 text-muted-foreground tabular-nums">
                        {index + 1}.
                      </span>
                      {document.title}
                    </span>
                    <RequiredBadge isRequired={document.isRequired} />
                  </div>
                  {document.instructions ? (
                    <p className="text-sm wrap-anywhere whitespace-pre-line text-muted-foreground">
                      {document.instructions}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
            <p className="text-xs text-muted-foreground">
              Tüm evraklar: yalnızca PDF, dosya başına en fazla {MAX_PDF_MB} MB, evrak başına tek
              aktif dosya.
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
