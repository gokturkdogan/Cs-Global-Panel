import { DOCUMENT_STATUSES, type DocumentStatus } from "@/config/statuses";
import { SegmentedBar } from "@/components/shared/segmented-bar";
import { documentBreakdown, documentCompletion } from "@/features/customer-portal/domain/progress";

import { DOCUMENT_STATUS_PRESENTATION } from "../domain/document-status-labels";
import { CompletionRing } from "./completion-ring";
import { DocumentStatusBadge } from "./document-status-badge";

/**
 * Evrak statü özeti (PHASE 11.1 — inceleme ergonomisi): personel kartları tek tek gezmeden kaç evrakın
 * onaylandığını, incelemede olduğunu, düzeltme beklediğini veya eksik olduğunu görür. Yalnızca sayfadaki
 * mevcut veriden (ek sorgu yok); sıfır olan statüler gösterilmez.
 */
export function RequirementSummary({ statuses }: { readonly statuses: readonly DocumentStatus[] }) {
  const counts = DOCUMENT_STATUSES.map((status) => ({
    status,
    count: statuses.filter((value) => value === status).length,
  })).filter((item) => item.count > 0);
  if (statuses.length === 0) return null;
  const summary = counts
    .map((item) => `${item.count} ${DOCUMENT_STATUS_PRESENTATION[item.status].label}`)
    .join(", ");
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="requirement-summary"
      aria-label={`${statuses.length} evrak: ${summary}`}
    >
      <span className="mr-1 text-sm font-semibold tabular-nums">{statuses.length} evrak</span>
      {counts.map((item) => (
        <span
          key={item.status}
          className="inline-flex items-center gap-1.5 rounded-full bg-muted/60 py-0.5 pr-2.5 pl-0.5"
          aria-hidden="true"
        >
          <DocumentStatusBadge status={item.status} />
          <span className="text-sm font-semibold tabular-nums">{item.count}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * Personel evrak ilerlemesi (PHASE 13.2): zorunlu evrak yükleme yüzdesi (BR-111/113) ile onay sayısı
 * (BR-112) AYRI; döküm çubuğu onaylı / incelemede / düzeltme / yüklenmedi. Başvuru süreç ilerlemesinden
 * bağımsızdır. Zorunlu evrak yoksa yüzde gösterilmez (BR-114).
 */
export function StaffDocumentProgress({
  requirements,
}: {
  readonly requirements: readonly {
    readonly isRequired: boolean;
    readonly status: DocumentStatus;
  }[];
}) {
  if (requirements.length === 0) return null;
  const completion = documentCompletion(requirements);
  const breakdown = documentBreakdown(requirements);
  return (
    <div className="grid gap-4 rounded-2xl bg-muted/40 p-4 ring-1 ring-border ring-inset sm:p-5">
      {completion.percent === null ? (
        <p className="text-sm text-muted-foreground">Zorunlu evrak bulunmuyor.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <CompletionRing percent={completion.percent} caption="yüklendi" className="size-20" />
          <div className="grid min-w-0 flex-1 gap-3">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm tabular-nums">
              <p>
                <span className="font-semibold text-foreground">
                  {completion.requiredUploaded} / {completion.requiredTotal}
                </span>{" "}
                <span className="text-muted-foreground">zorunlu evrak yüklendi</span>
              </p>
              <p>
                <span className="font-semibold text-success-strong">
                  {completion.requiredApproved} / {completion.requiredTotal}
                </span>{" "}
                <span className="text-muted-foreground">onaylandı</span>
              </p>
              {breakdown.optionalTotal > 0 ? (
                <p>
                  <span className="font-semibold text-foreground">
                    {breakdown.optionalUploaded} / {breakdown.optionalTotal}
                  </span>{" "}
                  <span className="text-muted-foreground">isteğe bağlı yüklendi</span>
                </p>
              ) : null}
            </div>
            <SegmentedBar
              label="Zorunlu evrak durumları"
              total={completion.requiredTotal}
              segments={[
                { key: "approved", label: "Onaylandı", value: breakdown.approved, tone: "success" },
                {
                  key: "review",
                  label: "Yüklendi / incelemede",
                  value: breakdown.inReview,
                  tone: "info",
                },
                {
                  key: "revision",
                  label: "Düzeltme gerekli",
                  value: breakdown.revision,
                  tone: "warning",
                },
                { key: "missing", label: "Yüklenmedi", value: breakdown.missing, tone: "neutral" },
              ]}
            />
          </div>
        </div>
      )}
      <RequirementSummary statuses={requirements.map((requirement) => requirement.status)} />
    </div>
  );
}
