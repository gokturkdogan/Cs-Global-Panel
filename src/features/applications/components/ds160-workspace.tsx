import { ChevronRight, ClipboardPen, Download, ExternalLink } from "lucide-react";

import type { ApplicationStatus } from "@/config/statuses";
import { PdfUpload } from "@/features/documents/components/pdf-upload";
import { UploadQueueProvider } from "@/features/documents/components/upload-queue";
import { UploadedFile } from "@/features/documents/components/uploaded-file";
import type { StaffActiveFile } from "@/features/documents/queries";
import { messages } from "@/lib/messages";

/** Resmî DS-160 başvurusu (ABD Dışişleri — CEAC). Personel formu burada doldurur. */
const CEAC_DS160_URL = "https://ceac.state.gov/genniv/";
/** Müşterinin doldurup yüklediği ön bilgi formu (katalog başlığı — D-167). */
const PRE_FORM_TITLE = "DS-160 Ön Bilgi Formu";

type CustomerDocument = { readonly id: string; readonly title: string };
type StaffDocument = { readonly id: string; readonly title: string; readonly version: number };

/**
 * DS-160 / Randevu aşaması personel çalışma alanı (OD-36, D-168): CEAC bağlantısı, müşterinin ön bilgi
 * formu, DS-160 onay belgesi yükleme (yalnızca `DS160`'ta; PDF, mevcut doğrulamalı yükleme hattı) ve
 * kapalı gelen "Müşteriye ait belgeler" listesi (yalnızca dosyası olan evraklar; durum işareti yok).
 */
export function Ds160Workspace({
  status,
  documents,
  confirmation,
  activeFiles,
}: {
  readonly status: ApplicationStatus;
  readonly documents: readonly CustomerDocument[];
  readonly confirmation: StaffDocument | null;
  readonly activeFiles: ReadonlyMap<string, StaffActiveFile>;
}) {
  const uploaded = documents.flatMap((document) => {
    const file = activeFiles.get(document.id);
    return file === undefined ? [] : [{ ...document, file }];
  });
  const preForm = uploaded.find((document) => document.title === PRE_FORM_TITLE) ?? null;
  const confirmationFile = confirmation ? (activeFiles.get(confirmation.id) ?? null) : null;
  const editable = status === "DS160" && confirmation !== null;

  return (
    <section
      aria-labelledby="ds160-title"
      className="grid gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
      data-testid="ds160-workspace"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-processing-soft text-processing-strong"
        >
          <ClipboardPen className="size-[1.125rem]" />
        </span>
        <h2 id="ds160-title" className="text-base leading-6 font-semibold tracking-tight">
          DS-160 Başvuru Formu
        </h2>
      </div>

      <div className="grid gap-3 rounded-xl bg-muted/50 p-4">
        <p className="text-sm text-muted-foreground">
          Resmî DS-160 formunu CEAC üzerinde, müşterinin ilettiği DS-160 Ön Bilgi Formu&apos;ndaki
          bilgilerle doldurun.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={CEAC_DS160_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors duration-(--duration-fast) hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
            data-testid="ceac-link"
          >
            CEAC&apos;ta DS-160&apos;ı Aç
            <ExternalLink aria-hidden="true" className="size-4" />
            <span className="sr-only">(yeni sekmede açılır)</span>
          </a>
          <span className="text-xs break-all text-subtle-foreground">{CEAC_DS160_URL}</span>
        </div>
      </div>

      <div className="grid gap-2">
        <h3 className="text-sm font-semibold">Müşterinin ön bilgi formu</h3>
        {preForm ? (
          <UploadedFile
            filename={preForm.file.filename}
            downloadHref={`/api/files/${preForm.file.id}?disposition=attachment`}
            size="compact"
            testId="ds160-pre-form"
          />
        ) : (
          <p className="text-sm text-subtle-foreground">Ön bilgi formu bulunmuyor.</p>
        )}
      </div>

      <div className="grid gap-2" data-testid="ds160-confirmation">
        <h3 className="text-sm font-semibold">DS-160 onay belgesi</h3>
        {confirmationFile ? (
          <UploadedFile
            filename={confirmationFile.filename}
            downloadHref={`/api/files/${confirmationFile.id}?disposition=attachment`}
            size="compact"
            testId="ds160-confirmation-file"
          />
        ) : editable ? (
          <p className="text-sm text-subtle-foreground">
            CEAC&apos;taki onay sayfasını PDF olarak yükleyin; müşteri panelinde indirilebilir olur.
          </p>
        ) : (
          <p className="text-sm text-subtle-foreground">Onay belgesi yüklenmedi.</p>
        )}
        {editable ? (
          <UploadQueueProvider>
            <PdfUpload
              documentEndpoint={`/api/documents/${confirmation.id}`}
              expectedVersion={confirmation.version}
              size="sm"
              label={confirmationFile ? messages.files.replaceButton : "Onay Belgesini Yükle"}
              {...(confirmationFile
                ? {
                    confirm: {
                      title: messages.files.replaceConfirmTitle,
                      description: messages.files.replaceConfirmDescription,
                    },
                  }
                : {})}
            />
          </UploadQueueProvider>
        ) : null}
      </div>

      {uploaded.length > 0 ? (
        <details className="group rounded-xl border" data-testid="customer-documents">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground transition-transform duration-(--duration-fast) group-open:rotate-90"
            />
            Müşteriye ait belgeler{" "}
            <span className="font-normal text-subtle-foreground tabular-nums">
              ({uploaded.length})
            </span>
          </summary>
          <ul className="grid divide-y border-t">
            {uploaded.map((document) => (
              <li key={document.id}>
                <a
                  href={`/api/files/${document.file.id}?disposition=attachment`}
                  download=""
                  rel="noopener noreferrer"
                  title={`${document.file.filename} — ${messages.files.download}`}
                  className="group/row flex min-w-0 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                >
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate text-sm font-medium">{document.title}</span>
                    <span className="truncate text-xs text-subtle-foreground">
                      {document.file.filename}
                    </span>
                  </span>
                  <Download
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground group-hover/row:text-foreground"
                  />
                  <span className="sr-only">{messages.files.download}</span>
                </a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
