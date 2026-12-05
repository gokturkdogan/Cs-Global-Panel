"use client";

import { CircleCheck, Copy, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { useState, useTransition } from "react";

import { WhatsAppIcon, WHATSAPP_BUTTON } from "@/components/icons/whatsapp-icon";
import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { buildWhatsAppUrl } from "@/features/applications/domain/whatsapp";
import type { ActionResult } from "@/lib/action-result";
import { copyText } from "@/lib/clipboard";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

type MarkAction = (input: {
  readonly applicationId: string;
  readonly expectedVersion: number;
  readonly notified: boolean;
}) => Promise<ActionResult<{ readonly version: number }>>;

/**
 * D-187/D-195: müşteriyi WhatsApp ile bilgilendirme (Randevu Alma ve Rezervasyonlar ortak). Öneri mesaj
 * çağıran tarafça üretilir, modalda düzenlenebilir; kopyalanabilir veya WhatsApp'ta (müşterinin
 * numarasıyla) açılır — otomatik gönderim yoktur. "Müşteri bilgilendirildi" işareti sunucuda tutulur
 * (`markAction`): WhatsApp'a gidilince kendiliğinden işaretlenir, elle kaldırılabilir. Bildirimler toast.
 */
export function CustomerNotifyDialog({
  applicationId,
  version,
  notified,
  customer,
  suggestedMessage,
  subtitle,
  markAction,
  testIdPrefix,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly notified: boolean;
  readonly customer: {
    readonly firstName: string;
    readonly lastName: string;
    readonly phoneE164: string;
    readonly phoneDisplay: string;
  };
  readonly suggestedMessage: string;
  /** Düğmenin alt satırı (ne hakkında bilgilendirileceği). */
  readonly subtitle: string;
  readonly markAction: MarkAction;
  readonly testIdPrefix: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const suggested = () => suggestedMessage;
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(suggested);
  const [checked, setChecked] = useState(notified);
  const [currentVersion, setCurrentVersion] = useState(version);
  const [pending, startTransition] = useTransition();

  const mark = (next: boolean) => {
    const previous = checked;
    setChecked(next);
    startTransition(async () => {
      const result = await markAction({
        applicationId,
        expectedVersion: currentVersion,
        notified: next,
      });
      if (!result.ok) {
        setChecked(previous);
        toast("danger", result.error.message);
        return;
      }
      toast(
        "success",
        next ? "Müşteri bilgilendirildi olarak işaretlendi." : "Bilgilendirme işareti kaldırıldı.",
      );
      setCurrentVersion(result.data.version);
      router.refresh();
    });
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setMessage(suggested());
          setChecked(notified);
          setCurrentVersion(version);
        }
      }}
    >
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="group flex h-full w-full items-center gap-4 rounded-xl border border-[#25D366]/40 bg-[#25D366]/8 p-3 text-left transition-colors duration-(--duration-fast) hover:bg-[#25D366]/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          data-testid={`${testIdPrefix}-trigger`}
        >
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#25D366] text-white shadow-xs">
            <WhatsAppIcon className="size-6" />
          </span>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="text-sm font-semibold group-hover:underline">
              Müşteriyi Bilgilendirin
            </span>
            <span className="text-xs text-muted-foreground">{subtitle}</span>
          </span>
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-medium ring-1 ring-inset",
              notified
                ? "bg-success-soft text-success-strong ring-success-strong/20"
                : "bg-muted text-muted-foreground ring-foreground/10",
            )}
            data-testid={`${testIdPrefix}-status`}
          >
            {notified ? <CircleCheck aria-hidden="true" className="size-3" /> : null}
            {notified ? "Bilgilendirildi" : "Bilgilendirilmedi"}
          </span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/60" />
        <Dialog.Content
          className="dialog-panel fixed top-1/2 left-1/2 z-50 grid max-h-[94dvh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-2xl border bg-card p-5 shadow-lg focus:outline-none sm:p-6"
          data-testid={`${testIdPrefix}-dialog`}
        >
          <Dialog.Title className="flex items-center gap-3 pr-8 text-lg leading-7 font-semibold">
            <span className="grid size-8 place-items-center rounded-full bg-[#25D366] text-white">
              <WhatsAppIcon className="size-4" />
            </span>
            Müşteriyi bilgilendirin
          </Dialog.Title>
          <Dialog.Description className="text-sm text-muted-foreground">
            Mesaj otomatik gönderilmez. İsterseniz düzenleyin; ardından kopyalayın veya
            WhatsApp&apos;ta açıp göndermeyi siz yapın.
          </Dialog.Description>
          <dl className="grid gap-1 rounded-lg border bg-muted/40 p-3 text-sm">
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">Alıcı:</dt>
              <dd className="font-medium">
                {customer.firstName} {customer.lastName}
              </dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">Telefon:</dt>
              <dd className="font-medium tabular-nums">{customer.phoneDisplay}</dd>
            </div>
          </dl>
          <div className="grid gap-1.5">
            <label htmlFor="appointment-message" className="text-sm font-medium">
              Mesaj
            </label>
            <Textarea
              id="appointment-message"
              value={message}
              rows={11}
              maxLength={2000}
              onChange={(event) => setMessage(event.target.value)}
              data-testid={`${testIdPrefix}-message`}
            />
            <button
              type="button"
              className="w-fit text-xs text-primary-dark hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              onClick={() => setMessage(suggested())}
            >
              Önerilen mesajı geri yükle
            </button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button asChild className={`h-11 ${WHATSAPP_BUTTON}`}>
              <a
                href={buildWhatsAppUrl(customer.phoneE164, message)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (!checked) mark(true);
                }}
                data-testid={`${testIdPrefix}-whatsapp`}
              >
                <WhatsAppIcon />
                WhatsApp ile gönder
              </a>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={async () =>
                (await copyText(message))
                  ? toast("success", messages.applications.messageCopied)
                  : toast("danger", messages.applications.copyFailed)
              }
            >
              <Copy aria-hidden="true" />
              Mesajı kopyala
            </Button>
          </div>
          <label className="flex min-h-11 items-center gap-2.5 rounded-lg border p-3 text-sm font-medium">
            <input
              type="checkbox"
              className="cs-checkbox"
              checked={checked}
              disabled={pending}
              onChange={(event) => mark(event.target.checked)}
              data-testid={`${testIdPrefix}-checkbox`}
            />
            Müşteri bilgilendirildi
          </label>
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
