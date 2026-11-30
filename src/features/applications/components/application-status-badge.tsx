import { Badge } from "@/components/ui/badge";
import type { ApplicationStatus } from "@/config/statuses";

import { presentApplicationStatus } from "../domain/status-labels";
import { APPLICATION_STATUS_ICON } from "./status-visuals";

/** Statü rozeti: metin + ikon + renk (renk tek başına anlam taşımaz — WCAG 1.4.1). */
export function ApplicationStatusBadge({ status }: { readonly status: ApplicationStatus }) {
  const { label, tone } = presentApplicationStatus(status);
  const Icon = APPLICATION_STATUS_ICON[status];
  return (
    <Badge variant={tone} data-status={status}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  );
}
