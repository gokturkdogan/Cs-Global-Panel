"use client";

import {
  CalendarCheck,
  CalendarClock,
  ChevronRight,
  Download,
  Eye,
  FileText,
  KeyRound,
  Pencil,
  X,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";

import { describedBy, FormField } from "@/components/dashboard/form-field";
import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatAppointmentAt } from "@/features/applications/components/appointment-booking-panel";
import {
  PREFERENCE_LABELS,
  preferredDateLabel,
} from "@/features/applications/components/appointment-date-panel";
import { messages } from "@/lib/messages";

import { revealAppointmentSecretAction, saveAppointmentAccountAction } from "../actions";
import type { AppointmentSecretField } from "../schemas";
import type { AppointmentAccountView } from "../service";

type Values = {
  username: string;
  password: string;
  passwordConfirm: string;
  email: string;
  givenName: string;
  surname: string;
  securityQuestion1: string;
  securityAnswer1: string;
  securityQuestion2: string;
  securityAnswer2: string;
  securityQuestion3: string;
  securityAnswer3: string;
};

/** Gizli alanlar her zaman boş başlar: düz değer sayfaya hiç gelmez (D-180). */
function toValues(account: AppointmentAccountView | null): Values {
  return {
    username: account?.username ?? "",
    password: "",
    passwordConfirm: "",
    email: account?.email ?? "",
    givenName: account?.givenName ?? "",
    surname: account?.surname ?? "",
    securityQuestion1: account?.questions[0] ?? "",
    securityAnswer1: "",
    securityQuestion2: account?.questions[1] ?? "",
    securityAnswer2: "",
    securityQuestion3: account?.questions[2] ?? "",
    securityAnswer3: "",
  };
}

const MASK = "••••••••";
const REVEAL_MS = 5_000;

/** Kimlik kartı + anahtar çizimi — düğme kapağı (yerel satır içi SVG, marka renkleri). */
function AccountArt({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 72 56" fill="none" aria-hidden="true" className={className}>
      <rect
        x="4"
        y="8"
        width="52"
        height="38"
        rx="7"
        className="fill-card stroke-info"
        strokeWidth="2"
      />
      <rect x="4" y="8" width="52" height="11" rx="7" className="fill-info/20" />
      <circle cx="19" cy="30" r="6" className="fill-info/30 stroke-info" strokeWidth="2" />
      <path
        d="M10 43c1-5 5-8 9-8s8 3 9 8"
        className="stroke-info"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect x="34" y="27" width="16" height="3" rx="1.5" className="fill-info/50" />
      <rect x="34" y="34" width="11" height="3" rx="1.5" className="fill-info/30" />
      <circle
        cx="56"
        cy="40"
        r="9"
        className="fill-processing-soft stroke-processing"
        strokeWidth="2"
      />
      <circle cx="56" cy="40" r="2.5" className="fill-processing" />
      <path
        d="M62 46l6 6m-3-3 3-3"
        className="stroke-processing"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * D-178/D-180/D-181: randevu hesabı bilgileri — tek büyük düğme (kapak çizimi + başlık) ve modal. Bilgi yoksa
 * "Bilgileri Gir" (form), varsa "Görüntüle" (salt okunur; `editable` iken modalda "Düzenle"). Form modalda
 * iki sütunlu, kaydırmasız. `editable` yalnızca `APPOINTMENT_ACCOUNT`'ta (sunucu aynı kuralı kilit altında
 * uygular). Şifre ve güvenlik cevapları sayfa yanıtında YOKTUR — her yerde maskeli; "Göster" yalnızca o
 * alanı sunucudan ister, değer 5 sn sonra bellekten silinir. Düzenlemede gizli alanlar boş gelir.
 */
export function AppointmentAccountCard({
  applicationId,
  version,
  editable,
  account,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly editable: boolean;
  readonly account: AppointmentAccountView | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Values>(() => toValues(account));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const creating = account === null;

  if (account === null && !editable) return null;

  const showForm = editable && (creating || editing);
  const title = account ? "Randevu Hesabı Bilgilerini Görüntüle" : "Randevu Hesabı Bilgilerini Gir";
  const subtitle = account
    ? `${account.username} · ${account.email}`
    : "Müşteri adına oluşturduğunuz hesabın bilgilerini kaydedin.";

  const field = (
    name: keyof Values,
    label: string,
    type: "text" | "email" | "password" = "text",
  ) => {
    const id = `appointment-${name}`;
    const secret = type === "password";
    return (
      <FormField id={id} label={label} required={!secret || creating} error={errors[name]}>
        <Input
          id={id}
          type={type}
          value={values[name]}
          autoComplete={secret ? "new-password" : "off"}
          spellCheck={false}
          placeholder={secret && !creating ? "Değiştirmek için yazın" : undefined}
          onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))}
          aria-invalid={errors[name] ? true : undefined}
          aria-describedby={describedBy(id, { error: errors[name] })}
        />
      </FormField>
    );
  };

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveAppointmentAccountAction({
        applicationId,
        expectedVersion: version,
        ...values,
      });
      if (result.ok) {
        setErrors({});
        setEditing(false);
        setOpen(false);
        setValues(toValues(account));
        toast("success", messages.appointmentAccount.saved);
        router.refresh();
        return;
      }
      setErrors(result.error.fieldErrors ?? {});
      toast("danger", result.error.message);
    });
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setValues(toValues(account));
          setErrors({});
        } else setEditing(false);
      }}
    >
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="group flex w-full items-center gap-4 rounded-xl border bg-info-soft/40 p-3 text-left transition-colors duration-(--duration-fast) hover:border-border-strong hover:bg-info-soft/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          data-testid="appointment-account-trigger"
        >
          <span className="grid h-16 w-20 shrink-0 place-items-center rounded-lg bg-card shadow-xs">
            <AccountArt className="h-12 w-auto transition-transform duration-(--duration-fast) group-hover:scale-105" />
          </span>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="text-sm font-semibold group-hover:underline">{title}</span>
            <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
          </span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
        <Dialog.Content
          className="dialog-panel fixed top-1/2 left-1/2 z-50 grid max-h-[94dvh] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6"
          data-testid="appointment-account-dialog"
        >
          <Dialog.Title className="flex items-center gap-3 pr-8 text-lg leading-7 font-semibold">
            <AccountArt className="h-8 w-auto" />
            Randevu hesabı bilgileri
          </Dialog.Title>
          <Dialog.Description className="sr-only">
            Müşteri adına randevu sisteminde oluşturulan hesabın bilgileri.
          </Dialog.Description>

          {showForm ? (
            <form
              onSubmit={onSubmit}
              noValidate
              autoComplete="off"
              aria-busy={pending}
              aria-label="Randevu hesabı bilgileri"
              className="grid gap-4"
            >
              <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2">
                {field("username", "Kullanıcı adı (Username)")}
                {field("email", "E-posta (Email Address)", "email")}
                {field("password", "Şifre (Password)", "password")}
                {field("passwordConfirm", "Şifre tekrar", "password")}
                {field("givenName", "Ad (Given Name)")}
                {field("surname", "Soyad (Surname)")}
                {field("securityQuestion1", "Güvenlik sorusu 1")}
                {field("securityAnswer1", "Cevap 1", "password")}
                {field("securityQuestion2", "Güvenlik sorusu 2")}
                {field("securityAnswer2", "Cevap 2", "password")}
                {field("securityQuestion3", "Güvenlik sorusu 3")}
                {field("securityAnswer3", "Cevap 3", "password")}
              </div>
              {!creating ? (
                <p className="text-xs text-muted-foreground">
                  Şifre ve cevap alanlarını değiştirmek istemiyorsanız boş bırakın.
                </p>
              ) : null}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    if (creating) setOpen(false);
                    else {
                      setEditing(false);
                      setErrors({});
                      setValues(toValues(account));
                    }
                  }}
                >
                  Vazgeç
                </Button>
                <Button type="submit" disabled={pending}>
                  {pending ? "Kaydediliyor…" : "Kaydet"}
                </Button>
              </div>
            </form>
          ) : account ? (
            <>
              <dl
                className="grid gap-x-4 gap-y-3 sm:grid-cols-2"
                data-testid="appointment-account-info"
              >
                <Item label="Kullanıcı adı">{account.username}</Item>
                <Item label="E-posta">{account.email}</Item>
                <Item label="Şifre">
                  <SecretValue
                    applicationId={applicationId}
                    field="password"
                    label="Şifreyi göster"
                  />
                </Item>
                <Item label="Ad Soyad">{`${account.givenName} ${account.surname}`}</Item>
                {account.questions.map((question, index) => (
                  <Item key={index} label={`Soru ${index + 1}: ${question}`}>
                    <SecretValue
                      applicationId={applicationId}
                      field={`answer${index + 1}` as AppointmentSecretField}
                      label={`Cevap ${index + 1}'i göster`}
                    />
                  </Item>
                ))}
              </dl>
              {editable ? (
                <div className="flex justify-end">
                  <Button type="button" variant="outline" onClick={() => setEditing(true)}>
                    <Pencil aria-hidden="true" />
                    Düzenle
                  </Button>
                </div>
              ) : null}
            </>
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
  );
}

/**
 * D-182: Randevu Hesabı'ndan sonraki aşamalarda sağdaki sabit yan panelde sürekli duran kart; bilgiler
 * "Müşteriye ait evraklar" gibi tıklamayla modalda açılır (salt okunur). Gizli alanlar D-180 ile aynı:
 * sayfada yok, maskeli, "Göster" ile 5 sn.
 */
/** D-186: Randevu Alma ve sonrasında panel "Randevu bilgileri" olur; modala tarih/randevu bölümleri eklenir. */
export type AppointmentDetails = {
  readonly preferredDates: readonly string[] | null;
  readonly appointmentAt: string | null;
  readonly consulate: string | null;
  readonly confirmationFile: { readonly id: string; readonly filename: string } | null;
};

export function AppointmentAccountPanel({
  applicationId,
  account,
  details = null,
}: {
  readonly applicationId: string;
  readonly account: AppointmentAccountView;
  readonly details?: AppointmentDetails | null;
}) {
  const title = details ? "Randevu bilgileri" : "Randevu hesabı";
  return (
    <section
      aria-labelledby="appointment-panel-title"
      className="grid content-start gap-3 rounded-2xl border bg-card p-5 shadow-sm"
      data-testid="appointment-account-panel"
    >
      <h2
        id="appointment-panel-title"
        className="flex items-center gap-2.5 text-base leading-6 font-semibold"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-info-soft"
        >
          <AccountArt className="h-5 w-auto" />
        </span>
        {title}
      </h2>
      <Dialog.Root>
        <Dialog.Trigger asChild>
          <Button
            variant="outline"
            className="h-10 justify-between"
            data-testid="appointment-account-panel-trigger"
          >
            Bilgileri Görüntüle
            <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
          <Dialog.Content className="dialog-panel fixed top-1/2 left-1/2 z-50 grid max-h-[94dvh] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6">
            <Dialog.Title className="flex items-center gap-3 pr-8 text-lg leading-7 font-semibold">
              <AccountArt className="h-8 w-auto" />
              {details ? "Randevu bilgileri" : "Randevu hesabı bilgileri"}
            </Dialog.Title>
            <Dialog.Description className="sr-only">
              Müşteri adına randevu sisteminde oluşturulan hesabın ve randevunun bilgileri; yalnızca
              görüntüleme.
            </Dialog.Description>
            {details ? (
              <h3 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-info-strong uppercase">
                <KeyRound aria-hidden="true" className="size-4" />
                Randevu hesabı bilgileri
              </h3>
            ) : null}
            <dl
              className="grid gap-x-4 gap-y-3 sm:grid-cols-2"
              data-testid="appointment-account-info"
            >
              <Item label="Kullanıcı adı">{account.username}</Item>
              <Item label="E-posta">{account.email}</Item>
              <Item label="Şifre">
                <SecretValue
                  applicationId={applicationId}
                  field="password"
                  label="Şifreyi göster"
                />
              </Item>
              <Item label="Ad Soyad">{`${account.givenName} ${account.surname}`}</Item>
              {account.questions.map((question, index) => (
                <Item key={index} label={`Soru ${index + 1}: ${question}`}>
                  <SecretValue
                    applicationId={applicationId}
                    field={`answer${index + 1}` as AppointmentSecretField}
                    label={`Cevap ${index + 1}'i göster`}
                  />
                </Item>
              ))}
            </dl>
            {details ? <AppointmentSections details={details} /> : null}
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

function SectionTitle({
  icon: Icon,
  children,
}: {
  readonly icon: LucideIcon;
  readonly children: React.ReactNode;
}) {
  return (
    <h3 className="flex items-center gap-2 border-t pt-4 text-xs font-semibold tracking-wide text-info-strong uppercase">
      <Icon aria-hidden="true" className="size-4" />
      {children}
    </h3>
  );
}

/** D-186: tercih edilen tarihler ve (girildiyse) alınan randevu: gün/saat, konsolosluk, onay belgesi. */
function AppointmentSections({ details }: { readonly details: AppointmentDetails }) {
  return (
    <>
      <SectionTitle icon={CalendarClock}>Müşterinin tercih ettiği tarihler</SectionTitle>
      {details.preferredDates && details.preferredDates.length > 0 ? (
        <ol className="grid gap-2 sm:grid-cols-3" data-testid="appointment-preferred-dates">
          {details.preferredDates.map((value, index) => (
            <li key={value} className="grid gap-0.5 rounded-xl border bg-info-soft/30 px-3 py-2.5">
              <span className="text-[0.6875rem] font-semibold tracking-wide text-info-strong uppercase">
                {PREFERENCE_LABELS[index]}
              </span>
              <span className="text-sm font-medium">{preferredDateLabel(value)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-subtle-foreground">Tercih edilen tarih girilmedi.</p>
      )}
      {details.appointmentAt !== null && details.consulate !== null ? (
        <>
          <SectionTitle icon={CalendarCheck}>Müşteri için alınan randevu</SectionTitle>
          <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2" data-testid="appointment-booked-info">
            <Item label="Tarih ve saat">{formatAppointmentAt(details.appointmentAt)}</Item>
            <Item label="Konsolosluk">{details.consulate}</Item>
            <Item label="Randevu onay belgesi">
              {details.confirmationFile ? (
                <a
                  href={`/api/files/${details.confirmationFile.id}?disposition=attachment`}
                  download=""
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1.5 text-primary-dark hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <FileText aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">{details.confirmationFile.filename}</span>
                  <Download aria-hidden="true" className="size-3.5 shrink-0" />
                </a>
              ) : (
                <span className="text-subtle-foreground">Yüklenmedi</span>
              )}
            </Item>
          </dl>
        </>
      ) : null}
    </>
  );
}

/** Maskeli değer + "Göster": yalnızca bu alan sunucudan istenir, 5 sn sonra bellekten silinir. */
function SecretValue({
  applicationId,
  field,
  label,
}: {
  readonly applicationId: string;
  readonly field: AppointmentSecretField;
  readonly label: string;
}) {
  const toast = useToast();
  const [value, setValue] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const reveal = () =>
    startTransition(async () => {
      const result = await revealAppointmentSecretAction({ applicationId, field });
      if (!result.ok) {
        toast("danger", result.error.message);
        return;
      }
      setValue(result.data.value);
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(() => setValue(null), REVEAL_MS);
    });

  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="min-w-0 font-mono wrap-anywhere" aria-live="polite">
        {value ?? MASK}
      </span>
      {value === null ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 shrink-0 px-2 text-xs"
          disabled={pending}
          aria-label={label}
          onClick={reveal}
        >
          <Eye aria-hidden="true" />
          Göster
        </Button>
      ) : (
        <span className="shrink-0 text-xs text-subtle-foreground">5 sn</span>
      )}
    </span>
  );
}

function Item({ label, children }: { readonly label: string; readonly children: React.ReactNode }) {
  return (
    <div className="grid min-w-0 gap-0.5">
      <dt className="text-xs wrap-anywhere text-subtle-foreground">{label}</dt>
      <dd className="min-w-0 font-medium wrap-anywhere">{children}</dd>
    </div>
  );
}
