"use client";

import { Download, FileCheck2, X } from "lucide-react";
import { Dialog } from "radix-ui";

import { Button } from "@/components/ui/button";
import { messages } from "@/lib/messages";

import { DocumentKindIcon } from "./document-kind-icon";

export type CustomerDocumentRow = {
  readonly id: string;
  readonly title: string;
  readonly fileId: string;
  readonly filename: string;
};

/**
 * Evrak incelemesi tamamlandıktan sonraki aşamalarda (DOCUMENTS_APPROVED, DS160, APPOINTMENT_ACCOUNT,
 * VISA_FEE … APPOINTMENT_DAY, COMPLETED) müşteri evrakları artık düzenlenemez — bu aşamalarda büyük evrak
 * ızgarası yerine yan panelde kompakt bir düğme + modal (D-170; ekran sadeliği). Yalnızca görüntüleme/
 * indirme; yükleme veya karar aksiyonu yoktur (zaten bu aşamalarda izinli değil).
 */
export function CustomerDocumentsDialog({
  documents,
}: {
  readonly documents: readonly CustomerDocumentRow[];
}) {
  return (
    <section
      aria-labelledby="customer-documents-title"
      className="grid content-start gap-3 rounded-2xl border bg-card p-5 shadow-sm"
      data-testid="customer-documents-card"
    >
      <h2
        id="customer-documents-title"
        className="flex items-center gap-2.5 text-base leading-6 font-semibold"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success-strong"
        >
          <FileCheck2 className="size-4" />
        </span>
        Müşteriye ait evraklar
      </h2>
      <Dialog.Root>
        <Dialog.Trigger asChild>
          <Button
            variant="outline"
            className="h-10 justify-between"
            data-testid="customer-documents-trigger"
          >
            Evrakları Görüntüle
            <span className="text-muted-foreground tabular-nums">({documents.length})</span>
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
          <Dialog.Content className="dialog-panel fixed top-1/2 left-1/2 z-50 grid max-h-[85dvh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 overflow-hidden rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6">
            <Dialog.Title className="pr-8 text-lg leading-7 font-semibold text-foreground">
              Müşteriye ait evraklar
            </Dialog.Title>
            <Dialog.Description className="sr-only">
              Müşterinin yüklediği evraklar; yalnızca görüntüleme ve indirme.
            </Dialog.Description>
            {documents.length === 0 ? (
              <p className="text-sm text-muted-foreground">Yüklenmiş evrak bulunmuyor.</p>
            ) : (
              <ul className="grid gap-1 overflow-y-auto" data-testid="customer-documents-list">
                {documents.map((document) => (
                  <li key={document.id}>
                    <a
                      href={`/api/files/${document.fileId}?disposition=attachment`}
                      download=""
                      rel="noopener noreferrer"
                      title={`${document.filename} — ${messages.files.download}`}
                      className="group/row flex min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                    >
                      <DocumentKindIcon title={document.title} className="size-9 rounded-lg" />
                      <span className="grid min-w-0 flex-1">
                        <span className="truncate text-sm font-medium">{document.title}</span>
                        <span className="truncate text-xs text-subtle-foreground">
                          {document.filename}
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
            )}
            <Dialog.Close asChild>
              <Button
                variant="ghost"
                size="icon-lg"
                className="absolute top-2.5 right-2"
                aria-label="Kapat"
              >
                <X aria-hidden="true" className="size-5" />
              </Button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
