"use client";

import { CalendarCheck, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { useToast } from "@/components/shared/toast";
import { formatAppointmentAt } from "@/features/applications/components/appointment-booking-panel";
import { CallPrompt } from "@/features/applications/components/call-prompt";
import { setFollowUpDoneAction } from "@/features/workflow/actions";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

/**
 * Geri Bildirim aşaması (D-201): randevu sonrası danışanı arayıp randevunun nasıl geçtiğini sorma.
 * Solda randevu (tarih + saat, yer), sağda arama bloğu; altta "Görüşüldü" (sunucuda kaydedilir,
 * kaldırılabilir) — işaretliyse Tamamlandı'ya geçilebilir. Bildirimler toast.
 */
export function FollowUpPanel({
  applicationId,
  version,
  done,
  appointmentAt,
  consulate,
  phoneE164,
  phoneDisplay,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly done: boolean;
  readonly appointmentAt: string | null;
  readonly consulate: string | null;
  readonly phoneE164: string;
  readonly phoneDisplay: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [checked, setChecked] = useState(done);
  const [currentVersion, setCurrentVersion] = useState(version);
  const [pending, startTransition] = useTransition();

  const mark = (next: boolean) => {
    const previous = checked;
    setChecked(next);
    startTransition(async () => {
      const result = await setFollowUpDoneAction({
        applicationId,
        expectedVersion: currentVersion,
        done: next,
      });
      if (!result.ok) {
        setChecked(previous);
        toast("danger", result.error.message);
        return;
      }
      toast("success", next ? messages.followUp.marked : messages.followUp.unmarked);
      setCurrentVersion(result.data.version);
      router.refresh();
    });
  };

  return (
    <div className="grid gap-4" data-testid="follow-up">
      <CallPrompt
        phoneE164={phoneE164}
        phoneDisplay={phoneDisplay}
        testId="follow-up-phone"
        aside={
          <>
            <p className="text-xs font-medium text-subtle-foreground">Müşterinin randevusu</p>
            {appointmentAt ? (
              <p
                className="flex items-start gap-1.5 text-sm font-medium"
                data-testid="follow-up-appointment"
              >
                <CalendarCheck
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-info-strong"
                />
                {formatAppointmentAt(appointmentAt)}
              </p>
            ) : (
              <p className="text-sm text-subtle-foreground">Randevu bilgisi girilmedi.</p>
            )}
            {consulate ? (
              <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
                <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-info-strong" />
                {consulate}
              </p>
            ) : null}
          </>
        }
      >
        Danışanı arayın ve randevusunun nasıl geçtiğini sorun.
      </CallPrompt>

      <label
        className={cn(
          "flex min-h-12 items-center gap-3 rounded-xl border p-3 text-sm font-medium transition-colors duration-(--duration-fast)",
          checked ? "border-success-strong/30 bg-success-soft" : "hover:bg-muted/40",
        )}
      >
        <input
          type="checkbox"
          className="cs-checkbox"
          checked={checked}
          disabled={pending}
          onChange={(event) => mark(event.target.checked)}
          data-testid="follow-up-done"
        />
        Görüşüldü
      </label>
    </div>
  );
}
