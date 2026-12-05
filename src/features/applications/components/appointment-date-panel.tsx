"use client";

import { ChevronRight, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { useState, useTransition, type FormEvent } from "react";

import { FormField } from "@/components/dashboard/form-field";
import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { formatYmd, istanbulToday, longDayLabel, parseYmd } from "@/components/ui/calendar-utils";
import { DatePicker } from "@/components/ui/date-picker";
import { CallPrompt } from "@/features/applications/components/call-prompt";
import { setPreferredAppointmentDatesAction } from "@/features/workflow/actions";
import { messages } from "@/lib/messages";

type Dates = [string, string, string];
const EMPTY: Dates = ["", "", ""];
export const PREFERENCE_LABELS = ["1. tercih", "2. tercih", "3. tercih"] as const;

/** Takvim + onay işareti çizimi — düğme kapağı (yerel satır içi SVG, marka renkleri). */
function CalendarArt({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 72 56" fill="none" aria-hidden="true" className={className}>
      <rect
        x="6"
        y="9"
        width="50"
        height="42"
        rx="7"
        className="fill-card stroke-info"
        strokeWidth="2"
      />
      <path d="M6 16a7 7 0 0 1 7-7h36a7 7 0 0 1 7 7v6H6z" className="fill-info/25" />
      <path d="M18 5v8M44 5v8" className="stroke-info" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="13" y="28" width="7" height="6" rx="1.5" className="fill-info/30" />
      <rect x="27" y="28" width="7" height="6" rx="1.5" className="fill-info/60" />
      <rect x="41" y="28" width="7" height="6" rx="1.5" className="fill-info/30" />
      <rect x="13" y="39" width="7" height="6" rx="1.5" className="fill-info/60" />
      <rect x="27" y="39" width="7" height="6" rx="1.5" className="fill-info/30" />
      <circle cx="56" cy="42" r="10" className="fill-success-soft stroke-success" strokeWidth="2" />
      <path
        d="m51.5 42 3 3 6-6"
        className="stroke-success"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function preferredDateLabel(value: string) {
  const day = parseYmd(value);
  return day ? longDayLabel(day) : value;
}

/**
 * Randevu Tarihi aşaması (D-184): danışanı arama bloğu + kapak çizimli düğme. Düğme modalda üç tarih
 * seçici açar (en az 3 farklı tarih, bugünden önce değil — sunucu da doğrular); kayıtlı tarihler düğmenin
 * üstünde tercih sırasıyla gösterilir. Başarı toast'ta; modal kapanır.
 */
export function AppointmentDatePanel({
  applicationId,
  version,
  phoneE164,
  phoneDisplay,
  dates,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly phoneE164: string;
  readonly phoneDisplay: string;
  readonly dates: readonly string[] | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const saved = dates !== null && dates.length === 3 ? (dates as Dates) : null;
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Dates>(saved ?? EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const today = formatYmd(istanbulToday());

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (values.some((value) => value === "")) {
      setError("Üç tarihin tamamını seçiniz.");
      return;
    }
    startTransition(async () => {
      const result = await setPreferredAppointmentDatesAction({
        applicationId,
        expectedVersion: version,
        dates: values,
      });
      if (result.ok) {
        setError(null);
        setOpen(false);
        toast("success", messages.appointmentDates.saved);
        router.refresh();
        return;
      }
      setError(result.error.message);
    });
  }

  return (
    <div className="grid gap-4" data-testid="appointment-date">
      <CallPrompt phoneE164={phoneE164} phoneDisplay={phoneDisplay} testId="appointment-date-phone">
        Danışanı arayıp uygun olduğu randevu tarihlerini sorun; en az 3 farklı tarih alın.
      </CallPrompt>

      {saved ? (
        <ol className="grid gap-2 sm:grid-cols-3" data-testid="preferred-dates">
          {saved.map((value, index) => (
            <li key={value} className="grid gap-0.5 rounded-xl border bg-info-soft/30 px-3 py-2.5">
              <span className="text-[0.6875rem] font-semibold tracking-wide text-info-strong uppercase">
                {PREFERENCE_LABELS[index]}
              </span>
              <span className="text-sm font-medium">{preferredDateLabel(value)}</span>
            </li>
          ))}
        </ol>
      ) : null}

      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) {
            setValues(saved ?? EMPTY);
            setError(null);
          }
        }}
      >
        <Dialog.Trigger asChild>
          <button
            type="button"
            className="group flex w-full items-center gap-4 rounded-xl border bg-info-soft/40 p-3 text-left transition-colors duration-(--duration-fast) hover:border-border-strong hover:bg-info-soft/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            data-testid="appointment-date-trigger"
          >
            <span className="grid h-16 w-20 shrink-0 place-items-center rounded-lg bg-card shadow-xs">
              <CalendarArt className="h-12 w-auto transition-transform duration-(--duration-fast) group-hover:scale-105" />
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="text-sm font-semibold group-hover:underline">
                {saved ? "Uygun Tarihleri Düzenle" : "Müşteriden Alınan Tarihleri Sisteme Girin"}
              </span>
              <span className="text-xs text-muted-foreground">
                {saved
                  ? "Danışanın uygun olduğu 3 tarih kayıtlı."
                  : "Danışanın uygun olduğu en az 3 farklı tarihi seçin."}
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          </button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
          <Dialog.Content
            className="dialog-panel fixed top-1/2 left-1/2 z-50 grid w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6"
            data-testid="appointment-date-dialog"
          >
            <Dialog.Title className="flex items-center gap-3 pr-8 text-lg leading-7 font-semibold">
              <CalendarArt className="h-8 w-auto" />
              Uygun randevu tarihleri
            </Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">
              Danışandan alınan tarihleri tercih sırasıyla seçin. Tarihler birbirinden farklı ve
              bugün ya da sonrası olmalıdır.
            </Dialog.Description>
            <form onSubmit={onSubmit} noValidate aria-busy={pending} className="grid gap-4">
              {PREFERENCE_LABELS.map((text, index) => {
                const id = `preferred-date-${index + 1}`;
                return (
                  <FormField key={id} id={id} label={text} required>
                    <DatePicker
                      id={id}
                      value={values[index]}
                      min={today}
                      disabled={pending}
                      onValueChange={(value) =>
                        setValues((current) => {
                          const next: Dates = [...current];
                          next[index] = value;
                          return next;
                        })
                      }
                      aria-invalid={error && values[index] === "" ? true : undefined}
                    />
                  </FormField>
                );
              })}
              {error ? (
                <p role="alert" className="text-sm text-destructive-strong">
                  {error}
                </p>
              ) : null}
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
    </div>
  );
}
