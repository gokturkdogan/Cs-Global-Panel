"use client";

import { BriefcaseBusiness, UserRound } from "lucide-react";

import { useRef, useState, useTransition, type FormEvent } from "react";

import { describedBy, FormField } from "@/components/dashboard/form-field";
import { useUnsavedChangesWarning } from "@/components/dashboard/use-unsaved-changes";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action-result";
import { fieldErrorsOf } from "@/lib/field-errors";
import { messages } from "@/lib/messages";

import { createApplicationAction } from "../actions";
import { customerFieldsSchema } from "../schemas";
import type { CreatedApplication } from "../service";
import { CreateSuccess } from "./create-success";
import { selectionOf, ServiceDocumentsPreview, ServicePicker } from "./service-picker";

const EMPTY = { firstName: "", lastName: "", phone: "", email: "" };
type Field = keyof typeof EMPTY | "serviceKey";
const ORDER: Field[] = ["firstName", "lastName", "phone", "email", "serviceKey"];

/**
 * Yeni başvuru formu. Hizmet kod içi katalogdan adım adım seçilir (OD-31); evrak listesi katalogdan
 * gösterilir ve başvuruya sunucuda aynı katalogdan kopyalanır. Aynı form gönderimi (çift tıklama/ağ
 * hatası) aynı idempotency anahtarıyla tekrar edilir → tek kayıt.
 */
export function ApplicationCreateForm() {
  const [values, setValues] = useState(EMPTY);
  const [servicePath, setServicePath] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [result, setResult] = useState<CreatedApplication | null>(null);
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);
  const idempotencyKey = useRef<string | null>(null);
  const refs = useRef<Partial<Record<Field, HTMLInputElement | HTMLButtonElement | null>>>({});

  const dirty =
    result === null && (JSON.stringify(values) !== JSON.stringify(EMPTY) || servicePath.length > 0);
  useUnsavedChangesWarning(dirty && !pending);

  const set = (field: keyof typeof EMPTY, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));
  const focusFirst = (fieldErrors: Record<string, string>) => {
    const field = ORDER.find((name) => fieldErrors[name]);
    if (field) refs.current[field]?.focus();
  };

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submitting.current) return;
    setFeedback(null);
    const check = customerFieldsSchema.safeParse(values);
    const fieldErrors = check.success ? {} : fieldErrorsOf(check.error);
    const selection = selectionOf(servicePath);
    if (selection.kind === "none") {
      fieldErrors.serviceKey = messages.applications.validation.serviceRequired;
    } else if (selection.kind === "coming-soon") {
      fieldErrors.serviceKey = messages.applications.serviceComingSoon;
    }
    if (Object.keys(fieldErrors).length > 0 || selection.kind !== "service") {
      setErrors(fieldErrors);
      focusFirst(fieldErrors);
      return;
    }
    setErrors({});
    submitting.current = true;
    idempotencyKey.current ??= crypto.randomUUID();
    const input = { ...values, serviceKey: selection.key, idempotencyKey: idempotencyKey.current };
    startTransition(async () => {
      let response: ActionResult<CreatedApplication>;
      try {
        response = await createApplicationAction(input);
      } catch {
        // Ağ hatası: anahtar korunur; tekrar gönderim aynı başvuruyu döndürür (çift kayıt yok).
        response = { ok: false, error: { code: "INTERNAL", message: messages.common.internal } };
      }
      submitting.current = false;
      if (response.ok) {
        setResult(response.data);
        window.scrollTo({ top: 0 });
        return;
      }
      setErrors(response.error.fieldErrors ?? {});
      focusFirst(response.error.fieldErrors ?? {});
      setFeedback(response.error.message);
    });
  }

  if (result !== null) {
    return (
      <CreateSuccess
        result={result}
        onNew={() => {
          setResult(null);
          setValues(EMPTY);
          setServicePath([]);
          idempotencyKey.current = null; // bilinçli yeni başvuru: yeni anahtar
        }}
      />
    );
  }

  const field = (
    name: keyof typeof EMPTY,
    label: string,
    props: React.ComponentProps<typeof Input>,
    hint?: string,
  ) => (
    <FormField id={`application-${name}`} label={label} required error={errors[name]} hint={hint}>
      <Input
        ref={(element) => {
          refs.current[name] = element;
        }}
        id={`application-${name}`}
        value={values[name]}
        onChange={(event) => set(name, event.target.value)}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={describedBy(`application-${name}`, {
          hint: Boolean(hint),
          error: errors[name],
        })}
        {...props}
      />
    </FormField>
  );

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-busy={pending}
      className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
    >
      <section
        aria-labelledby="customer-section"
        className="grid content-start gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
      >
        <div className="grid gap-1">
          <h2
            id="customer-section"
            className="flex items-center gap-2.5 text-base leading-6 font-semibold tracking-tight"
          >
            <span
              aria-hidden="true"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary"
            >
              <UserRound className="size-4" />
            </span>
            Müşteri Bilgileri
          </h2>
          <p className="text-sm text-muted-foreground">
            Müşteriyle iletişim için kullanılacak bilgiler.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("firstName", "Ad", { autoComplete: "off", maxLength: 120 })}
          {field("lastName", "Soyad", { autoComplete: "off", maxLength: 120 })}
        </div>
        {field(
          "phone",
          "Telefon numarası",
          {
            type: "tel",
            inputMode: "tel",
            autoComplete: "off",
            maxLength: 32,
            placeholder: "0532 123 45 67",
          },
          "Türkiye numaraları 0 ile; yurt dışı numaralar + ve ülke koduyla. Numara doğrulanmaz, yalnızca biçimi kontrol edilir.",
        )}
        {field(
          "email",
          "E-posta adresi",
          { type: "email", inputMode: "email", autoComplete: "off", maxLength: 254 },
          "Sistem e-posta göndermez.",
        )}
      </section>

      <section
        aria-labelledby="service-section"
        className="grid content-start gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
      >
        <div className="grid gap-1">
          <h2
            id="service-section"
            className="flex items-center gap-2.5 text-base leading-6 font-semibold tracking-tight"
          >
            <span
              aria-hidden="true"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-processing-soft text-processing-strong"
            >
              <BriefcaseBusiness className="size-4" />
            </span>
            Hizmet Bilgileri
          </h2>
          <p className="text-sm text-muted-foreground">
            Hizmeti seçin; müşteriden istenecek evraklar otomatik listelenir.
          </p>
        </div>
        <ServicePicker
          path={servicePath}
          onChange={(path) => {
            setServicePath(path);
            setErrors((current) =>
              Object.fromEntries(Object.entries(current).filter(([key]) => key !== "serviceKey")),
            );
          }}
          error={errors.serviceKey}
          firstFieldRef={(element) => {
            refs.current.serviceKey = element;
          }}
        />
      </section>

      <ServiceDocumentsPreview path={servicePath} />

      <div aria-hidden="true" className="h-16 xl:col-span-2" />
      <div
        className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75 lg:left-62"
        data-testid="create-action-bar"
      >
        <div className="mx-auto grid w-full max-w-[90rem] gap-2 px-4 py-3 sm:px-6 lg:px-10">
          {errors._form ? (
            <Alert variant="destructive">
              <AlertDescription>{errors._form}</AlertDescription>
            </Alert>
          ) : null}
          {feedback ? (
            <p role="alert" className="text-sm text-destructive-strong">
              {feedback}
            </p>
          ) : null}
          <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-end">
            <Button type="submit" size="lg" loading={pending}>
              {pending ? "Oluşturuluyor…" : "Başvuru Oluştur"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
