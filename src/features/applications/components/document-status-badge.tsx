import { Badge } from "@/components/ui/badge";
import type { DocumentStatus } from "@/config/statuses";

import { DOCUMENT_STATUS_PRESENTATION } from "../domain/document-status-labels";
import { DOCUMENT_STATUS_ICON } from "./status-visuals";

export function DocumentStatusBadge({ status }: { readonly status: DocumentStatus }) {
  const { label, tone } = DOCUMENT_STATUS_PRESENTATION[status];
  const Icon = DOCUMENT_STATUS_ICON[status];
  return (
    <Badge variant={tone} data-document-status={status}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  );
}
