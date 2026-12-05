"use client";

import { CircleCheck, Hourglass, PhoneOff, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { useToast } from "@/components/shared/toast";
import { TONE } from "@/components/ui/tone";
import { VISA_FEE_STATUSES, type VisaFeeStatus } from "@/config/statuses";
import { CallPrompt } from "@/features/applications/components/call-prompt";
import { VISA_FEE_STATUS_PRESENTATION } from "@/features/applications/domain/status-labels";
import { setVisaFeeStatusAction } from "@/features/workflow/actions";
import { cn } from "@/lib/utils";

const STATUS_ICON = {
  CUSTOMER_UNREACHABLE: PhoneOff,
  PAYMENT_PENDING: Hourglass,
  PAYMENT_COMPLETED: CircleCheck,
} as const satisfies Record<VisaFeeStatus, LucideIcon>;

/**
 * Vize Harcı aşaması (D-177): danışanın telefonu (tıklanınca arama), arama talimatı ve alt statü seçimi.
 * Alt statü sunucuda kilit altında yazılır; "Ödeme tamamlandı" olmadan Randevu Tarihi'ne geçiş sunucu
 * guard'ıyla (`VISA_FEE_NOT_PAID`) engellenir. Başarı sessiz (seçim görünür); hata toast'ta.
 */
export function VisaFeePanel({
  applicationId,
  version,
  status,
  phoneE164,
  phoneDisplay,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly status: VisaFeeStatus | null;
  readonly phoneE164: string;
  readonly phoneDisplay: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const select = (next: VisaFeeStatus) => {
    if (next === status || pending) return;
    startTransition(async () => {
      const result = await setVisaFeeStatusAction({
        applicationId,
        expectedVersion: version,
        visaFeeStatus: next,
      });
      if (!result.ok) toast("danger", result.error.message);
      router.refresh();
    });
  };

  return (
    <div className="grid gap-5" data-testid="visa-fee">
      <CallPrompt phoneE164={phoneE164} phoneDisplay={phoneDisplay} testId="visa-fee-phone">
        Danışanı arayıp vize harcı ücretini bildirin ve ödeme isteyin.
      </CallPrompt>

      <div className="grid gap-2">
        <h3 id="visa-fee-status-title" className="text-sm font-semibold">
          Ödeme durumu
        </h3>
        <div
          role="radiogroup"
          aria-labelledby="visa-fee-status-title"
          className="grid gap-2 sm:grid-cols-3"
        >
          {VISA_FEE_STATUSES.map((option) => {
            const { label, tone } = VISA_FEE_STATUS_PRESENTATION[option];
            const Icon = STATUS_ICON[option];
            const checked = option === status;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={checked}
                disabled={pending}
                onClick={() => select(option)}
                data-visa-fee-status={option}
                className={cn(
                  "flex min-h-11 items-center gap-2.5 rounded-xl border bg-card px-3 py-2 text-left text-sm font-medium transition-colors duration-(--duration-fast) hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60",
                  checked && cn("border-transparent ring-1 ring-inset", TONE[tone].soft),
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex size-7 shrink-0 items-center justify-center rounded-lg",
                    checked ? "bg-card/70" : TONE[tone].tile,
                  )}
                >
                  <Icon className="size-4" />
                </span>
                {label}
              </button>
            );
          })}
        </div>
        {status !== "PAYMENT_COMPLETED" ? (
          <p className="text-xs text-subtle-foreground">
            &quot;Ödeme tamamlandı&quot; işaretlenmeden Randevu Tarihi aşamasına geçilemez.
          </p>
        ) : null}
      </div>
    </div>
  );
}
