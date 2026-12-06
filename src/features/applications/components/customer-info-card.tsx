"use client";

import { Info, Mail, Pencil, Phone, UserRound, X, type LucideIcon } from "lucide-react";
import { Dialog } from "radix-ui";
import { useRef, useState, useTransition, type FormEvent } from "react";

import { describedBy, FormField } from "@/components/dashboard/form-field";
import { useUnsavedChangesWarning } from "@/components/dashboard/use-unsaved-changes";
import { useToast } from "@/components/shared/toast";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fieldErrorsOf } from "@/lib/field-errors";
import { messages } from "@/lib/messages";

import { updateCustomerInfoAction } from "../actions";
import { customerFieldsSchema } from "../schemas";

type Customer = { firstName: string; lastName: string; phone: string; email: string };
type Props = {
  readonly applicationId: string;
  readonly version: number;
  readonly customer: Customer;
};
const FIELDS: [keyof Customer, string, LucideIcon, React.ComponentProps<typeof Input>][] = [
  ["firstName", "Ad", UserRound, { autoComplete: "off", maxLength: 120 }],
  ["lastName", "Soyad", UserRound, { autoComplete: "off", maxLength: 120 }],
  [
    "phone",
    "Telefon numarası",
    Phone,
    { type: "tel", inputMode: "tel", autoComplete: "off", maxLength: 32 },
  ],
  [
    "email",
    "E-posta adresi",
    Mail,
    { type: "email", inputMode: "email", autoComplete: "off", maxLength: 254 },
  ],
];

/** Kimlik kartı + kalem çizimi — modal başlığı (yerel satır içi SVG, marka renkleri). */
function EditCustomerArt({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 64 48" fill="none" aria-hidden="true" className={className}>
      <rect
        x="3"
        y="6"
        width="46"
        height="34"
        rx="6"
        className="fill-card stroke-primary"
        strokeWidth="2"
      />
      <rect x="3" y="6" width="46" height="9" rx="6" className="fill-primary/15" />
      <circle cx="16" cy="25" r="5" className="fill-primary/25 stroke-primary" strokeWidth="2" />
      <path
        d="M9 36c1-4 4-6 7-6s6 2 7 6"
        className="stroke-primary"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect x="28" y="22" width="15" height="3" rx="1.5" className="fill-primary/45" />
      <rect x="28" y="29" width="10" height="3" rx="1.5" className="fill-primary/25" />
      <path
        d="M56.5 21.5l4 4-15 15-5.5 1.5 1.5-5.5z"
        className="fill-processing-soft stroke-processing"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M53 25l4 4" className="stroke-processing" strokeWidth="2" />
    </svg>
  );
}

/**
 * Müşteri bilgileri (BR-03): değişiklik yalnızca bu başvuruyu etkiler; `expectedVersion` ile eski form
 * reddedilir. D-218: telefon/e-posta değişince bağlantı sunucuda otomatik yenilenir; kartta yeni bağlantının
 * müşteriyle tekrar paylaşılması gerektiği uyarısı ve bağlantı kartına geçiş gösterilir. D-216: modal + toast.
 */
export function CustomerInfoCard({ applicationId, version, customer }: Props) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(customer);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState(false);
  const [contactWarning, setContactWarning] = useState(false);
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);
  const firstRef = useRef<HTMLInputElement>(null);

  const dirty = open && JSON.stringify(values) !== JSON.stringify(customer);
  useUnsavedChangesWarning(dirty && !pending);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submitting.current) return;
    setConflict(false);
    const check = customerFieldsSchema.safeParse(values);
    if (!check.success) {
      setErrors(fieldErrorsOf(check.error));
      firstRef.current?.focus();
      return;
    }
    setErrors({});
    submitting.current = true;
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof updateCustomerInfoAction>>;
      try {
        result = await updateCustomerInfoAction({
          applicationId,
          expectedVersion: version,
          ...values,
        });
      } catch {
        result = { ok: false, error: { code: "INTERNAL", message: messages.common.internal } };
      }
      submitting.current = false;
      if (result.ok) {
        setOpen(false);
        setContactWarning(result.data.contactChanged);
        toast(
          "success",
          result.data.contactChanged
            ? messages.applications.contactChangedWarning
            : messages.common.saved,
        );
        return;
      }
      setErrors(result.error.fieldErrors ?? {});
      setConflict(result.error.code === "CONFLICT");
      toast("danger", result.error.message);
    });
  }

  return (
    <section
      aria-labelledby="customer-title"
      className="grid content-start gap-4 rounded-2xl border bg-card p-5 shadow-sm"
    >
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
          if (next) {
            setValues(customer);
            setErrors({});
            setConflict(false);
          }
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            id="customer-title"
            className="flex min-w-0 items-center gap-2.5 text-base leading-6 font-semibold"
          >
            <span
              aria-hidden="true"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary"
            >
              <UserRound className="size-4" />
            </span>
            Müşteri bilgileri
          </h2>
          <Dialog.Trigger asChild>
            <Button variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs">
              <Pencil aria-hidden="true" className="size-3" />
              Düzenle
            </Button>
          </Dialog.Trigger>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3" data-testid="customer-info">
          {FIELDS.map(([name, label]) => (
            <div
              key={name}
              className={`grid min-w-0 gap-0.5 ${name === "email" || name === "phone" ? "col-span-2" : ""}`}
            >
              <dt className="text-xs text-subtle-foreground">{label}</dt>
              {/* PHASE 11: uzun e-posta/ad kart dışına taşmaz (grid öğesi min-w-0 + her yerde kırılabilir). */}
              <dd className="min-w-0 font-medium wrap-anywhere text-foreground">
                {customer[name]}
              </dd>
            </div>
          ))}
        </dl>

        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
          <Dialog.Content
            className="dialog-panel fixed top-1/2 left-1/2 z-50 grid max-h-[94dvh] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              firstRef.current?.focus();
            }}
            data-testid="customer-edit-dialog"
          >
            <div className="flex items-center gap-3 pr-8">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary-light">
                <EditCustomerArt className="h-10 w-auto" />
              </span>
              <div className="grid gap-0.5">
                <Dialog.Title className="text-lg leading-7 font-semibold">
                  Müşteri bilgilerini düzenle
                </Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">
                  Değişiklik yalnızca bu başvuruyu etkiler.
                </Dialog.Description>
              </div>
            </div>

            <form
              onSubmit={onSubmit}
              noValidate
              aria-busy={pending}
              aria-label="Müşteri bilgilerini düzenle"
              className="grid gap-5"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {FIELDS.map(([name, label, Icon, props], index) => (
                  <FormField
                    key={name}
                    id={`customer-${name}`}
                    label={label}
                    required
                    error={errors[name]}
                  >
                    <div className="relative">
                      <Icon
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle-foreground"
                      />
                      <Input
                        ref={index === 0 ? firstRef : undefined}
                        id={`customer-${name}`}
                        value={values[name]}
                        className="pl-9"
                        onChange={(event) =>
                          setValues((current) => ({ ...current, [name]: event.target.value }))
                        }
                        aria-invalid={errors[name] ? true : undefined}
                        aria-describedby={describedBy(`customer-${name}`, { error: errors[name] })}
                        {...props}
                      />
                    </div>
                  </FormField>
                ))}
              </div>
              <p className="flex gap-2.5 rounded-xl bg-warning-soft/60 px-3 py-2.5 text-xs text-warning-strong">
                <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {messages.applications.contactChangeNotice}
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
                {conflict ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="sm:mr-auto"
                    onClick={() => window.location.reload()}
                  >
                    Sayfayı yenile
                  </Button>
                ) : null}
                <Dialog.Close asChild>
                  <Button type="button" variant="outline" disabled={pending}>
                    Vazgeç
                  </Button>
                </Dialog.Close>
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
                disabled={pending}
              >
                <X aria-hidden="true" className="size-5" />
              </Button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {contactWarning ? (
        <Alert variant="destructive" role="note">
          <AlertDescription>
            {messages.applications.contactChangedWarning}{" "}
            <a href="#access-link-title" className="font-medium underline">
              Yeni bağlantıya git
            </a>
          </AlertDescription>
        </Alert>
      ) : null}
    </section>
  );
}
