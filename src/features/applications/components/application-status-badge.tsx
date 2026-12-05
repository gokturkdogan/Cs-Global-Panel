import { Badge } from "@/components/ui/badge";
import { TONE } from "@/components/ui/tone";
import type { ApplicationStatus, VisaFeeStatus } from "@/config/statuses";
import { cn } from "@/lib/utils";

import { presentApplicationStatus, VISA_FEE_STATUS_PRESENTATION } from "../domain/status-labels";
import { APPLICATION_STATUS_ICON } from "./status-visuals";

/**
 * Statü rozeti: metin + ikon + renk (renk tek başına anlam taşımaz — WCAG 1.4.1). D-183: Vize Harcı alt
 * statüsü verilmişse yanında küçük, tek satırlık kısa metinli ikinci rozet (yalnızca personel listesi).
 */
export function ApplicationStatusBadge({
  status,
  visaFeeStatus,
}: {
  readonly status: ApplicationStatus;
  readonly visaFeeStatus?: VisaFeeStatus | null;
}) {
  const { label, tone } = presentApplicationStatus(status);
  const Icon = APPLICATION_STATUS_ICON[status];
  const sub =
    status === "VISA_FEE" && visaFeeStatus ? VISA_FEE_STATUS_PRESENTATION[visaFeeStatus] : null;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Badge variant={tone} data-status={status}>
        <Icon aria-hidden="true" />
        {label}
      </Badge>
      {sub ? (
        <span
          className={cn(
            "rounded-full px-1.5 text-[0.625rem] leading-4 font-medium whitespace-nowrap ring-1 ring-inset",
            TONE[sub.tone].soft,
          )}
          title={sub.label}
          data-testid="visa-fee-sub-status"
        >
          {sub.short}
        </span>
      ) : null}
    </span>
  );
}
