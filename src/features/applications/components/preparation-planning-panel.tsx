"use client";

import {
  CalendarCheck,
  CalendarRange,
  ChevronRight,
  Hourglass,
  Presentation,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { useState, useTransition, type FormEvent } from "react";

import { describedBy, FormField } from "@/components/dashboard/form-field";
import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { displayYmd, parseYmd } from "@/components/ui/calendar-utils";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { formatAppointmentAt } from "@/features/applications/components/appointment-booking-panel";
import { CallPrompt } from "@/features/applications/components/call-prompt";
import type { PreparationWindow } from "@/features/applications/domain/preparation";
import { setMockInterviewAction } from "@/features/workflow/actions";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

const ISTANBUL_PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function toLocalParts(iso: string): { date: string; time: string } {
  const parts = Object.fromEntries(
    ISTANBUL_PARTS.formatToParts(new Date(iso)).map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

const shortDay = (value: string) => {
  const day = parseYmd(value);
  return day ? displayYmd(day) : value;
};

/**
 * Hazırlık Planlaması (D-189). Pencere (`planning`) sunucuda Europe/Istanbul gününe göre hesaplanır:
 * - Randevuya 10 günden fazla varsa: yalnızca bilgilendirme ("10 gün kala aktif hale gelecektir").
 * - Aktifse: danışanı arama bloğu + mülakat provası günü/saati modalı (bugün veya sonrası, randevudan en az
 *   5 gün önce — sunucu aynı kuralı kilit altında yeniden uygular).
 */
export function PreparationPlanningPanel({
  applicationId,
  version,
  appointmentAt,
  mockInterviewAt,
  planning,
  activationDay,
  phoneE164,
  phoneDisplay,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly appointmentAt: string;
  readonly mockInterviewAt: string | null;
  readonly planning: PreparationWindow;
  /** Aşamanın aktif olacağı gün (`yyyy-mm-dd`). */
  readonly activationDay: string;
  readonly phoneE164: string;
  readonly phoneDisplay: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const initial = () => (mockInterviewAt ? toLocalParts(mockInterviewAt) : { date: "", time: "" });
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  if (!planning.active) {
    return (
      <div
        className="grid justify-items-center gap-3 rounded-xl border border-dashed border-info-strong/30 bg-info-soft/40 px-4 py-8 text-center"
        data-testid="preparation-inactive"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-16 items-center justify-center rounded-full bg-card text-info-strong shadow-xs"
        >
          <Hourglass className="size-8" />
        </span>
        <p className="max-w-md text-base font-semibold text-foreground">
          Bu aşama randevu tarihine 10 gün kala aktif hale gelecektir.
        </p>
        <dl className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
          <div className="flex gap-1.5">
            <dt>Randevu:</dt>
            <dd className="font-medium text-foreground">{formatAppointmentAt(appointmentAt)}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>Aktif olacağı gün:</dt>
            <dd className="font-medium text-foreground tabular-nums">{shortDay(activationDay)}</dd>
          </div>
        </dl>
      </div>
    );
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await setMockInterviewAction({
        applicationId,
        expectedVersion: version,
        ...values,
      });
      if (result.ok) {
        setErrors({});
        setOpen(false);
        toast("success", messages.mockInterview.saved);
        router.refresh();
        return;
      }
      setErrors(result.error.fieldErrors ?? {});
      toast("danger", result.error.message);
    });
  }

  return (
    <div className="grid gap-4" data-testid="preparation-planning">
      <CallPrompt
        phoneE164={phoneE164}
        phoneDisplay={phoneDisplay}
        testId="preparation-phone"
        aside={
          <>
            <p className="text-xs font-medium text-subtle-foreground">Müşterinin randevusu</p>
            <p
              className="flex items-start gap-1.5 text-sm font-medium"
              data-testid="preparation-appointment"
            >
              <CalendarCheck
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-info-strong"
              />
              {formatAppointmentAt(appointmentAt)}
            </p>
          </>
        }
      >
        Danışanı arayın ve mülakat provası için randevu tarihinden en az 5 gün önce olacak şekilde
        (bugün de olabilir) bir tarih ve saat belirleyin; belirlenen tarihi sisteme girin.
      </CallPrompt>

      {/* D-191: düzenleme düğmesi solda, girilmiş mülakat provası sağında. */}
      <div className={cn("grid gap-3", mockInterviewAt && "sm:grid-cols-2 sm:items-center")}>
        {planning.hasRange ? (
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
                data-testid="mock-interview-trigger"
              >
                <span className="grid h-16 w-20 shrink-0 place-items-center rounded-lg bg-card text-info-strong shadow-xs">
                  <Presentation
                    aria-hidden="true"
                    className="size-9 transition-transform duration-(--duration-fast) group-hover:scale-105"
                  />
                </span>
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="text-sm font-semibold group-hover:underline">
                    {mockInterviewAt
                      ? "Mülakat Provası Tarihini Düzenle"
                      : "Mülakat Provası Tarihini Sisteme Girin"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Danışanla telefonda belirlenen gün ve saat.
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-5 shrink-0 text-muted-foreground"
                />
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
              <Dialog.Content
                className="dialog-panel fixed top-1/2 left-1/2 z-50 grid w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6"
                data-testid="mock-interview-dialog"
              >
                <Dialog.Title className="flex items-center gap-3 pr-8 text-lg leading-7 font-semibold">
                  <Presentation aria-hidden="true" className="size-6 text-info-strong" />
                  Mülakat provası
                </Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">
                  Danışanla belirlenen günü ve saati (Türkiye saati) seçin.
                </Dialog.Description>
                <p className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  <CalendarRange aria-hidden="true" className="size-4 shrink-0 text-info-strong" />
                  Seçilebilir aralık:{" "}
                  <span className="font-medium text-foreground tabular-nums">
                    {shortDay(planning.minDate)} – {shortDay(planning.maxDate)}
                  </span>
                </p>
                <form onSubmit={onSubmit} noValidate aria-busy={pending} className="grid gap-4">
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
                    <FormField id="mock-date" label="Gün" required error={errors.date}>
                      <DatePicker
                        id="mock-date"
                        value={values.date}
                        min={planning.minDate}
                        max={planning.maxDate}
                        disabled={pending}
                        onValueChange={(date) => setValues((current) => ({ ...current, date }))}
                        aria-invalid={errors.date ? true : undefined}
                        aria-describedby={describedBy("mock-date", { error: errors.date })}
                      />
                    </FormField>
                    <FormField id="mock-time" label="Saat" required error={errors.time}>
                      <Input
                        id="mock-time"
                        type="time"
                        step={300}
                        value={values.time}
                        disabled={pending}
                        onChange={(event) =>
                          setValues((current) => ({ ...current, time: event.target.value }))
                        }
                        aria-invalid={errors.time ? true : undefined}
                        aria-describedby={describedBy("mock-time", { error: errors.time })}
                      />
                    </FormField>
                  </div>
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
        ) : (
          <p
            role="status"
            className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning-strong"
          >
            Randevu çok yakın: bugün veya sonrası ve randevudan en az 5 gün önce seçilebilecek bir
            gün kalmadı.
          </p>
        )}
        {mockInterviewAt ? (
          <div className="grid gap-1 px-1">
            <p className="text-xs font-medium text-subtle-foreground">Mülakat provası</p>
            <p
              className="flex items-center gap-1.5 text-sm font-medium"
              data-testid="mock-interview-at"
            >
              <Presentation aria-hidden="true" className="size-4 shrink-0 text-info-strong" />
              {formatAppointmentAt(mockInterviewAt)}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
