"use client";

import { ChevronRight, Clock } from "lucide-react";

import { describedBy, FormField } from "@/components/dashboard/form-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SelectField } from "@/components/ui/select";
import { MAX_PDF_SIZE_BYTES } from "@/config/constants";
import {
  CATALOG_ROOT_LABEL,
  findCatalogService,
  SERVICE_CATALOG,
  type CatalogNode,
} from "@/config/service-catalog";
import { DocumentsIllustration } from "@/components/illustrations/illustrations";
import { DocumentKindIcon } from "./document-kind-icon";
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
  readonly firstFieldRef: (element: HTMLButtonElement | null) => void;
};

/**
 * Kod içi hizmet kataloğundan adım adım seçim (OD-31): kategori → vize → başvuru türü. Alt seçeneği
 * olmayan hizmet seçilince doğrudan evrak listesi görünür; "yakında" olan seçilince bilgi mesajı görünür
 * ve başvuru oluşturulamaz (sunucu da reddeder). Evrak listesi katalogdan gelir; sunucu çağrısı yoktur.
 */
export function ServicePicker({ path, onChange, error, firstFieldRef }: Props) {
  const levels = levelsOf(path);
  const selection = selectionOf(path);

  return (
    <div className="grid gap-4" data-testid="service-picker">
      {levels.map((level, depth) => {
        const id = depth === 0 ? "application-serviceKey" : `application-serviceKey-${depth}`;
        const last = depth === levels.length - 1;
        const fieldError = last ? error : undefined;
        return (
          <FormField key={id} id={id} label={level.label} required error={fieldError}>
            <SelectField
              id={id}
              triggerRef={depth === 0 ? firstFieldRef : undefined}
              value={level.selected?.key ?? ""}
              placeholder="Seçin"
              onValueChange={(next) => onChange([...path.slice(0, depth), next])}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={describedBy(id, { error: fieldError })}
              options={level.options.map((node) => ({
                value: node.key,
                label: node.kind === "coming-soon" ? `${node.name} (yakında)` : node.name,
              }))}
            />
          </FormField>
        );
      })}

      <div aria-live="polite" data-testid="service-status" className="grid gap-3">
        {selection.kind === "none" ? (
          <div className="flex items-center gap-4 rounded-2xl border border-dashed border-border-strong bg-muted/30 p-4">
            <DocumentsIllustration className="w-20" />
            <p className="text-sm text-muted-foreground">
              Hizmet seçildiğinde müşteriden istenecek evrak listesi burada görünür.
            </p>
          </div>
        ) : null}
        {selection.kind === "coming-soon" ? (
          <Alert variant="info" role="note" data-testid="service-coming-soon">
            <Clock aria-hidden="true" />
            <AlertDescription>{messages.applications.serviceComingSoon}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Seçilen hizmetin evrak listesi: formun altında tam genişlikte, varsayılan kapalı açılır bölüm.
 * Liste katalogdan gelir; sunucu çağrısı yoktur. Hizmet seçilmediyse hiçbir şey çizilmez.
 */
export function ServiceDocumentsPreview({ path }: { readonly path: readonly string[] }) {
  const selection = selectionOf(path);
  const service = selection.kind === "service" ? findCatalogService(selection.key) : null;
  if (service === null) return null;
  return (
    <details
      key={service.key}
      className="group grid rounded-2xl border bg-card shadow-sm xl:col-span-2"
      data-testid="service-preview"
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 rounded-2xl px-5 py-3 text-base font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-6 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-(--duration-fast) group-open:rotate-90"
        />
        Müşteriden istenecek evraklar{" "}
        <span className="font-normal text-subtle-foreground tabular-nums">
          ({service.documents.length})
        </span>
      </summary>
      <div className="grid gap-3 px-5 pb-5 sm:px-6 sm:pb-6">
        <ol className="grid divide-y overflow-hidden rounded-xl border">
          {service.documents.map((document, index) => (
            <li key={document.title} className="flex gap-3 px-3 py-2.5">
              <DocumentKindIcon
                title={document.title}
                className="size-8 rounded-lg [&>svg]:size-4"
              />
              <div className="grid min-w-0 flex-1 gap-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="text-sm font-medium wrap-anywhere">
                    <span className="mr-1.5 text-muted-foreground tabular-nums">{index + 1}.</span>
                    {document.title}
                  </span>
                  <RequiredBadge isRequired={document.isRequired} />
                </div>
                {document.instructions ? (
                  <p className="text-sm wrap-anywhere whitespace-pre-line text-muted-foreground">
                    {document.instructions}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">
          Tüm evraklar: yalnızca PDF, dosya başına en fazla {MAX_PDF_MB} MB, evrak başına tek aktif
          dosya.
        </p>
      </div>
    </details>
  );
}
