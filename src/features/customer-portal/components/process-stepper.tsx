import { Route } from "lucide-react";

import {
  JourneyCancelled,
  JourneyMeter,
  JourneyTrack,
} from "@/features/applications/components/application-journey";
import type { ApplicationStatus } from "@/config/statuses";
import { messages } from "@/lib/messages";

/**
 * Müşteri süreç göstergesi (BR §11.1; PHASE 13.2 görsel yolculuk): aşama özeti + SVG ikonlu adımlar; dar
 * ekranda dikey zaman çizelgesi, ≥640px yatay. İptalde adım yerine bilgi kartı. Tamamen salt okunur.
 */
export function ProcessStepper({ status }: { readonly status: ApplicationStatus }) {
  return (
    <section
      aria-labelledby="process-title"
      className="grid gap-5 rounded-3xl border bg-card p-5 shadow-sm sm:p-6"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-10 items-center justify-center rounded-xl bg-primary-light text-primary"
        >
          <Route className="size-5" />
        </span>
        <h2 id="process-title" className="text-lg leading-7 font-semibold tracking-tight">
          Başvuru süreci
        </h2>
      </div>
      {status === "CANCELLED" ? (
        <JourneyCancelled>
          <p>
            Bu başvuru iptal edilmiştir. Sorularınız için CS Global ile iletişime geçebilirsiniz.
          </p>
        </JourneyCancelled>
      ) : (
        <>
          <JourneyMeter status={status} />
          <JourneyTrack status={status} layout="portal" />
          <p className="text-sm text-subtle-foreground">{messages.portal.progressDisclaimer}</p>
        </>
      )}
    </section>
  );
}
