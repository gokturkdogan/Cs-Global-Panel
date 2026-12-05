"use client";

import {
  CalendarCheck,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  MapPin,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { useState, useTransition, type FormEvent } from "react";

import { describedBy, FormField } from "@/components/dashboard/form-field";
import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { formatYmd, istanbulToday } from "@/components/ui/calendar-utils";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { preferredDateLabel } from "@/features/applications/components/appointment-date-panel";
import { CustomerNotifyDialog } from "@/features/applications/components/customer-notify-dialog";
import { buildAppointmentMessage } from "@/features/applications/domain/whatsapp";
import { Ds160ConfirmationUpload } from "@/features/applications/components/ds160-confirmation-upload";
import { UploadQueueProvider } from "@/features/documents/components/upload-queue";
import {
  setAppointmentBookingAction,
  setAppointmentNotifiedAction,
} from "@/features/workflow/actions";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

/** ABD vize randevu sistemi (Product Owner'ın verdiği adres). */
const SCHEDULING_URL = "https://www.usvisascheduling.com/";

const ISTANBUL_PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const DISPLAY = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "numeric",
  month: "long",
  year: "numeric",
  weekday: "long",
  hour: "2-digit",
  minute: "2-digit",
});

/** Alınan randevunun gösterimi (Europe/Istanbul, gün adı ve saatle). */
export function formatAppointmentAt(iso: string): string {
  return DISPLAY.format(new Date(iso));
}

/** ISO (UTC) → Europe/Istanbul `yyyy-mm-dd` + `HH:mm` (form ön değeri). */
function toLocalParts(iso: string): { date: string; time: string } {
  const parts = Object.fromEntries(
    ISTANBUL_PARTS.formatToParts(new Date(iso)).map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** Takvim + konum işareti çizimi — düğme kapağı (yerel satır içi SVG, marka renkleri). */
function BookingArt({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 72 56" fill="none" aria-hidden="true" className={className}>
      <rect
        x="4"
        y="9"
        width="48"
        height="42"
        rx="7"
        className="fill-card stroke-info"
        strokeWidth="2"
      />
      <path d="M4 16a7 7 0 0 1 7-7h34a7 7 0 0 1 7 7v6H4z" className="fill-info/25" />
      <path d="M16 5v8M40 5v8" className="stroke-info" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="11" y="29" width="14" height="13" rx="2.5" className="fill-info/60" />
      <rect x="31" y="29" width="7" height="5" rx="1.5" className="fill-info/30" />
      <rect x="31" y="37" width="7" height="5" rx="1.5" className="fill-info/30" />
      <path
        d="M58 52s-11-9.5-11-18a11 11 0 1 1 22 0c0 8.5-11 18-11 18z"
        className="fill-processing-soft stroke-processing"
        strokeWidth="2"
      />
      <circle cx="58" cy="34" r="4" className="fill-processing" />
    </svg>
  );
}

/**
 * Randevu Alma aşaması (D-185): yönerge bloğu (randevu sistemi bağlantısı + danışanın 3 uygun tarihi) ve
 * kapak çizimli düğme. Modalda randevunun günü (tarih seçici) + saati, konsolosluk ve randevu onay
 * belgesi (PDF — mevcut doğrulamalı yükleme hattı, personel belgesi). Gün/saat/konsolosluk "Kaydet" ile;
 * PDF seçildiği anda yüklenir. Kayıtlı bilgiler düğmenin üstünde gösterilir.
 */
export function AppointmentBookingPanel({
  applicationId,
  version,
  preferredDates,
  appointmentAt,
  consulate,
  confirmation,
  confirmationFile,
  notified,
  customer,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly preferredDates: readonly string[] | null;
  readonly appointmentAt: string | null;
  readonly consulate: string | null;
  readonly confirmation: { readonly id: string; readonly version: number } | null;
  readonly confirmationFile: { readonly id: string; readonly filename: string } | null;
  /** D-187: müşteri randevu hakkında bilgilendirildi mi. */
  readonly notified: boolean;
  readonly customer: {
    readonly firstName: string;
    readonly lastName: string;
    readonly phoneE164: string;
    readonly phoneDisplay: string;
  };
}) {
  const router = useRouter();
  const toast = useToast();
  const initial = () => ({
    ...(appointmentAt ? toLocalParts(appointmentAt) : { date: "", time: "" }),
    consulate: consulate ?? "",
  });
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const saved = appointmentAt !== null && consulate !== null;
  const hasPreferred = preferredDates !== null && preferredDates.length > 0;
  const appointmentLabel = appointmentAt ? DISPLAY.format(new Date(appointmentAt)) : null;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await setAppointmentBookingAction({
        applicationId,
        expectedVersion: version,
        ...values,
      });
      if (result.ok) {
        setErrors({});
        setOpen(false);
        toast("success", messages.appointmentBooking.saved);
        router.refresh();
        return;
      }
      setErrors(result.error.fieldErrors ?? {});
      toast("danger", result.error.message);
    });
  }

  return (
    <div className="grid gap-4" data-testid="appointment-booking">
      {/* D-188: danışanın tarihleri solda, sade alt alta liste; yönerge sağda. */}
      <div
        className={cn(
          "grid gap-4 rounded-xl bg-muted/50 p-4 sm:p-5",
          hasPreferred && "sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-center",
        )}
      >
        {hasPreferred ? (
          <div className="grid content-start gap-2 sm:border-r sm:pr-5">
            <p className="text-xs font-medium text-subtle-foreground">Danışanın uygun tarihleri</p>
            <ol className="grid gap-1.5 text-sm" data-testid="booking-preferred-dates">
              {(preferredDates ?? []).map((value, index) => (
                <li key={value} className="flex items-baseline gap-2">
                  <span className="w-4 shrink-0 text-xs text-subtle-foreground tabular-nums">
                    {index + 1}.
                  </span>
                  <span>{preferredDateLabel(value)}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        <div className="grid justify-items-center gap-3 py-2 text-center">
          <span
            aria-hidden="true"
            className="inline-flex size-16 items-center justify-center rounded-full bg-primary-light text-primary"
          >
            <CalendarCheck className="size-8" />
          </span>
          <p className="max-w-md text-sm text-muted-foreground">
            Danışanın verdiği tarihlere uygun randevuyu randevu sisteminden alın; ardından randevu
            bilgilerini ve randevu onay belgesini sisteme girin.
          </p>
          <a
            href={SCHEDULING_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 w-fit items-center gap-1.5 rounded-lg bg-primary px-3 text-[0.8125rem] font-medium text-primary-foreground shadow-xs transition-colors duration-(--duration-fast) hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
            data-testid="scheduling-link"
          >
            Randevu Sistemini Aç
            <ExternalLink aria-hidden="true" className="size-4" />
            <span className="sr-only">(yeni sekmede açılır)</span>
          </a>
        </div>
      </div>

      {/* D-188: alınan randevu — tek satırlık sade özet (kutu/rozet yok); dar ekranda alt alta. */}
      {saved || confirmationFile ? (
        <div className="grid gap-1.5 px-1">
          <p className="text-xs font-medium text-subtle-foreground">Müşteri için alınan randevu</p>
          <ul
            className="flex flex-col gap-x-5 gap-y-1.5 text-sm sm:flex-row sm:flex-wrap sm:items-center"
            data-testid="appointment-booking-info"
          >
            {saved ? (
              <>
                <li className="flex min-w-0 items-center gap-1.5">
                  <CalendarCheck aria-hidden="true" className="size-4 shrink-0 text-info-strong" />
                  <span className="sr-only">Randevu:</span>
                  <span className="font-medium">{appointmentLabel}</span>
                </li>
                <li className="flex min-w-0 items-center gap-1.5">
                  <MapPin aria-hidden="true" className="size-4 shrink-0 text-info-strong" />
                  <span className="sr-only">Konsolosluk:</span>
                  <span className="wrap-anywhere">{consulate}</span>
                </li>
              </>
            ) : null}
            {confirmationFile ? (
              <li className="flex min-w-0 items-center gap-1.5">
                <a
                  href={`/api/files/${confirmationFile.id}?disposition=attachment`}
                  download=""
                  rel="noopener noreferrer"
                  title={`${confirmationFile.filename} — ${messages.files.download}`}
                  className="group inline-flex min-w-0 items-center gap-1.5 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  data-testid="appointment-confirmation-download"
                >
                  <FileText aria-hidden="true" className="size-4 shrink-0 text-info-strong" />
                  <span className="sr-only">Onay belgesi:</span>
                  <span className="max-w-56 truncate text-muted-foreground group-hover:text-foreground group-hover:underline">
                    {confirmationFile.filename}
                  </span>
                  <Download
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
                  />
                  <span className="sr-only">{messages.files.download}</span>
                </a>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}

      {/* D-188: bilgilendirme ve randevu düzenleme yan yana, eşit genişlik/yükseklik. */}
      <div className={cn("grid gap-3", saved && "sm:grid-cols-2")}>
        {saved && appointmentLabel !== null && consulate !== null ? (
          <CustomerNotifyDialog
            applicationId={applicationId}
            version={version}
            notified={notified}
            customer={customer}
            suggestedMessage={buildAppointmentMessage({
              firstName: customer.firstName,
              lastName: customer.lastName,
              appointmentLabel,
              consulate,
              hasConfirmation: confirmationFile !== null,
            })}
            subtitle="Randevu günü, saati ve yeri için hazır WhatsApp mesajı."
            markAction={setAppointmentNotifiedAction}
            testIdPrefix="appointment-notify"
          />
        ) : null}

        <Dialog.Root
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) {
              setValues(initial());
              setErrors({});
            }
          }}
        >
          <Dialog.Trigger asChild>
            <button
              type="button"
              className="group flex h-full w-full items-center gap-4 rounded-xl border bg-info-soft/40 p-3 text-left transition-colors duration-(--duration-fast) hover:border-border-strong hover:bg-info-soft/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              data-testid="appointment-booking-trigger"
            >
              <span className="grid h-16 w-20 shrink-0 place-items-center rounded-lg bg-card shadow-xs">
                <BookingArt className="h-12 w-auto transition-transform duration-(--duration-fast) group-hover:scale-105" />
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="text-sm font-semibold group-hover:underline">
                  {saved
                    ? "Randevu Bilgilerini Düzenle"
                    : "Alınan Randevu Bilgilerini Sisteme Girin"}
                </span>
                <span className="text-xs text-muted-foreground">
                  Randevu günü ve saati, konsolosluk ve randevu onay belgesi.
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
            <Dialog.Content
              className="dialog-panel fixed top-1/2 left-1/2 z-50 grid max-h-[94dvh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6"
              data-testid="appointment-booking-dialog"
            >
              <Dialog.Title className="flex items-center gap-3 pr-8 text-lg leading-7 font-semibold">
                <BookingArt className="h-8 w-auto" />
                Randevu bilgileri
              </Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">
                Randevu sisteminden alınan randevunun günü, saati (Türkiye saati) ve konsolosluğu.
              </Dialog.Description>
              <form onSubmit={onSubmit} noValidate aria-busy={pending} className="grid gap-4">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
                  <FormField id="booking-date" label="Randevu günü" required error={errors.date}>
                    <DatePicker
                      id="booking-date"
                      value={values.date}
                      min={formatYmd(istanbulToday())}
                      disabled={pending}
                      onValueChange={(date) => setValues((current) => ({ ...current, date }))}
                      aria-invalid={errors.date ? true : undefined}
                      aria-describedby={describedBy("booking-date", { error: errors.date })}
                    />
                  </FormField>
                  <FormField id="booking-time" label="Saat" required error={errors.time}>
                    <Input
                      id="booking-time"
                      type="time"
                      step={300}
                      value={values.time}
                      disabled={pending}
                      onChange={(event) =>
                        setValues((current) => ({ ...current, time: event.target.value }))
                      }
                      aria-invalid={errors.time ? true : undefined}
                      aria-describedby={describedBy("booking-time", { error: errors.time })}
                    />
                  </FormField>
                </div>
                <FormField
                  id="booking-consulate"
                  label="Konsolosluk"
                  required
                  error={errors.consulate}
                >
                  <Input
                    id="booking-consulate"
                    value={values.consulate}
                    maxLength={200}
                    placeholder="Ör. ABD İstanbul Başkonsolosluğu"
                    disabled={pending}
                    onChange={(event) =>
                      setValues((current) => ({ ...current, consulate: event.target.value }))
                    }
                    aria-invalid={errors.consulate ? true : undefined}
                    aria-describedby={describedBy("booking-consulate", { error: errors.consulate })}
                  />
                </FormField>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => setOpen(false)}
                  >
                    Vazgeç
                  </Button>
                  <Button type="submit" disabled={pending}>
                    {pending ? "Kaydediliyor…" : "Kaydet"}
                  </Button>
                </div>
              </form>
              {confirmation ? (
                <div className="grid gap-1.5 border-t pt-4" data-testid="appointment-confirmation">
                  <h3 className="text-sm font-semibold">Randevu onay belgesi</h3>
                  <p className="text-xs text-muted-foreground">
                    Yalnızca PDF. Seçtiğiniz dosya hemen yüklenir; müşteri panelinde indirilebilir.
                  </p>
                  <UploadQueueProvider>
                    <Ds160ConfirmationUpload
                      documentEndpoint={`/api/documents/${confirmation.id}`}
                      expectedVersion={confirmation.version}
                      file={confirmationFile}
                      testIdPrefix="appointment-confirmation"
                    />
                  </UploadQueueProvider>
                </div>
              ) : null}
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
      </div>
    </div>
  );
}
