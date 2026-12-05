"use client";

import { ClipboardList, Copy, Download, FileText, Hand } from "lucide-react";

import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { formatAppointmentAt } from "@/features/applications/components/appointment-booking-panel";
import { CustomerNotifyDialog } from "@/features/applications/components/customer-notify-dialog";
import {
  appointmentDayChecklistText,
  appointmentDayItemLabels,
  type ChecklistItem,
} from "@/features/applications/domain/appointment-day";
import { buildAppointmentDayMessage } from "@/features/applications/domain/whatsapp";
import { setAppointmentDayNotifiedAction } from "@/features/workflow/actions";
import { copyText } from "@/lib/clipboard";
import { messages } from "@/lib/messages";

/**
 * Randevu Günü (D-198): danışanın randevu günü yanında bulunduracağı belgelerin listesi; sistemde
 * karşılığı olan maddelerde indirme bağlantıları, olmayanlarda "danışan getirecek". Liste danışana
 * göndermek için düz metin olarak kopyalanabilir; D-199: altta WhatsApp bilgilendirme modalı (düzenlenebilir
 * hazır mesaj + "Müşteri bilgilendirildi"). Bildirimler toast. Dosyalar yalnızca `/api/files/<id>`.
 */
export function AppointmentDayPanel({
  items,
  applicationId,
  version,
  notified,
  customer,
  appointmentAt,
  consulate,
}: {
  readonly items: readonly ChecklistItem[];
  readonly applicationId: string;
  readonly version: number;
  readonly notified: boolean;
  readonly customer: {
    readonly firstName: string;
    readonly lastName: string;
    readonly phoneE164: string;
    readonly phoneDisplay: string;
  };
  readonly appointmentAt: string | null;
  readonly consulate: string | null;
}) {
  const toast = useToast();
  return (
    <section
      aria-labelledby="appointment-day-title"
      className="grid gap-3"
      data-testid="appointment-day"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="appointment-day-title" className="flex items-center gap-2 text-sm font-semibold">
          <ClipboardList aria-hidden="true" className="size-4 text-info-strong" />
          Randevu günü yanında bulundurulacak belgeler
        </h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () =>
            (await copyText(appointmentDayChecklistText()))
              ? toast("success", messages.appointmentDay.listCopied)
              : toast("danger", messages.applications.copyFailed)
          }
        >
          <Copy aria-hidden="true" />
          Listeyi kopyala
        </Button>
      </div>
      <ol className="divide-y rounded-xl border" data-testid="appointment-day-checklist">
        {items.map((item) => (
          <li
            key={item.key}
            className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            data-testid={`appointment-day-${item.key}`}
          >
            <span className="flex min-w-0 items-center gap-2.5 text-sm">
              <span className="font-medium">{item.title}</span>
              {item.note ? (
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] text-muted-foreground">
                  {item.note}
                </span>
              ) : null}
            </span>
            {item.files.length > 0 ? (
              <span className="flex flex-wrap gap-1.5 sm:justify-end">
                {item.files.map((file) => (
                  <a
                    key={file.id}
                    href={`/api/files/${file.id}?disposition=attachment`}
                    download=""
                    rel="noopener noreferrer"
                    title={`${file.filename} — ${messages.files.download}`}
                    className="group inline-flex max-w-56 min-w-0 items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs transition-colors duration-(--duration-fast) hover:border-border-strong hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <FileText
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-destructive-strong"
                    />
                    <span className="truncate font-medium group-hover:underline">{file.label}</span>
                    <Download
                      aria-hidden="true"
                      className="size-3 shrink-0 text-muted-foreground"
                    />
                    <span className="sr-only">{messages.files.download}</span>
                  </a>
                ))}
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs text-subtle-foreground">
                <Hand aria-hidden="true" className="size-3.5" />
                Danışan getirecek
              </span>
            )}
          </li>
        ))}
      </ol>
      <CustomerNotifyDialog
        applicationId={applicationId}
        version={version}
        notified={notified}
        customer={customer}
        suggestedMessage={buildAppointmentDayMessage({
          firstName: customer.firstName,
          lastName: customer.lastName,
          appointmentLabel: appointmentAt ? formatAppointmentAt(appointmentAt) : null,
          consulate,
          items: appointmentDayItemLabels(),
        })}
        subtitle="Randevu günü yanında bulunduracağı belgeler için hazır WhatsApp mesajı."
        markAction={setAppointmentDayNotifiedAction}
        testIdPrefix="appointment-day-notify"
      />
    </section>
  );
}
