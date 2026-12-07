import { JourneyIllustration } from "@/components/illustrations/illustrations";
import {
  JourneyCancelled,
  JourneyTrack,
} from "@/features/applications/components/application-journey";
import { ApplicationStatusBadge } from "@/features/applications/components/application-status-badge";
import { APPLICATION_STATUS_PRESENTATION } from "@/features/applications/domain/status-labels";
import { TONE } from "@/components/ui/tone";
import { APPLICATION_STATUS_ICON } from "@/features/applications/components/status-visuals";
import { formatDateTime } from "@/lib/format";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

import { CUSTOMER_STATUS_MESSAGE } from "../domain/progress";
import type { CustomerPortalView } from "../queries";

/**
 * Karşılama + başvuru özeti (salt okunur; PHASE 13.2 lacivert kahraman yüzeyi + yolculuk illüstrasyonu).
 * D-222: süreç göstergesi personel detayındaki gibi aynı üst bilgi kartına entegre (kartın alt bölümü);
 * iptalde adımlar yerine bilgi kutusu. Hizmet adı başvuru anındaki snapshot'tır. Yalnızca müşteri DTO'sundaki
 * alanlar kullanılır.
 */
export function WelcomeCard({ view }: { readonly view: CustomerPortalView }) {
  const { application, customer } = view;
  const tone = APPLICATION_STATUS_PRESENTATION[application.status].tone;
  const StatusIcon = APPLICATION_STATUS_ICON[application.status];
  return (
    <section aria-labelledby="welcome-title" className="cs-enter grid gap-3">
      <div className="overflow-hidden rounded-3xl border bg-card shadow-lg">
        <div className="cs-ink-surface relative overflow-hidden p-5 sm:p-7">
          <JourneyIllustration className="pointer-events-none absolute -top-2 -right-6 hidden w-52 opacity-90 sm:block" />
          <div className="relative grid gap-5">
            <div className="grid gap-1.5 sm:pr-40">
              <p className="text-xs font-semibold tracking-[0.08em] text-ink-accent uppercase">
                Başvuru takibi
              </p>
              <h1
                id="welcome-title"
                className="text-2xl leading-8 font-semibold tracking-tight wrap-anywhere sm:text-[1.75rem] sm:leading-9"
              >
                Merhaba, {customer.firstName} {customer.lastName}
              </h1>
              <p className="text-base text-ink-muted">Başvuru takip panelinize hoş geldiniz.</p>
            </div>
            <dl
              className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-ink-line ring-1 ring-ink-line lg:grid-cols-4"
              data-testid="portal-summary"
            >
              <div className="col-span-2 grid gap-1 bg-ink-raised/90 p-3.5 sm:col-span-1">
                <dt className="text-xs text-ink-muted">Başvuru No</dt>
                <dd className="text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums">
                  {application.number}
                </dd>
              </div>
              <div className="grid gap-1 bg-ink-raised/90 p-3.5">
                <dt className="text-xs text-ink-muted">Durum</dt>
                <dd>
                  <ApplicationStatusBadge status={application.status} />
                </dd>
              </div>
              <div className="order-last col-span-2 grid gap-1 bg-ink-raised/90 p-3.5 sm:order-none sm:col-span-1">
                <dt className="text-xs text-ink-muted">Hizmet</dt>
                <dd className="text-[0.9375rem] font-medium wrap-anywhere">
                  {application.serviceName}
                </dd>
              </div>
              <div className="grid gap-1 bg-ink-raised/90 p-3.5">
                <dt className="text-xs text-ink-muted">Oluşturulma tarihi</dt>
                <dd className="text-[0.9375rem] tabular-nums">
                  <time dateTime={application.createdAt}>
                    {formatDateTime(application.createdAt)}
                  </time>
                </dd>
              </div>
            </dl>
          </div>
        </div>
        <div
          role="group"
          aria-labelledby="process-title"
          className="grid gap-4 p-5 sm:p-6"
          data-testid="portal-process"
        >
          <h2 id="process-title" className="text-base leading-6 font-semibold tracking-tight">
            Başvuru süreci
          </h2>
          {application.status === "CANCELLED" ? (
            <JourneyCancelled>
              <p>
                Bu başvuru iptal edilmiştir. Sorularınız için CS Global ile iletişime
                geçebilirsiniz.
              </p>
            </JourneyCancelled>
          ) : (
            <>
              <JourneyTrack status={application.status} layout="portal" />
              <p className="text-xs leading-5 text-subtle-foreground">
                {messages.portal.progressDisclaimer}
              </p>
            </>
          )}
        </div>
      </div>
      {/* D-221: AWAITING_DOCUMENTS'ta ayrıca açıklama gerekmiyor — "Şimdi ne yapmalıyım?" ve Evraklarım
          bölümü zaten hemen altta aynı bilgiyi verir. */}
      {application.status === "AWAITING_DOCUMENTS" ? null : (
        <p
          role="note"
          className={cn(
            "flex items-start gap-3 rounded-2xl p-4 text-base ring-1 ring-inset",
            TONE[tone].soft,
          )}
          data-testid="portal-status-message"
        >
          <StatusIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <span>
            {CUSTOMER_STATUS_MESSAGE[application.status]}
            {application.status === "COMPLETED" ? ` (${messages.portal.completedNote})` : null}
          </span>
        </p>
      )}
    </section>
  );
}
