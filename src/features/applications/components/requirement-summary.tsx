import type { DocumentStatus } from "@/config/statuses";
import { SegmentedBar } from "@/components/shared/segmented-bar";
import { documentBreakdown, documentCompletion } from "@/features/customer-portal/domain/progress";

/**
 * Personel evrak ilerlemesi — sade özet: zorunlu evrak yükleme sayısı (BR-111/113) ve onay sayısı (BR-112)
 * tek satırda, düzeltme bekleyen varsa ayrıca; altında açıklamasız ince döküm çubuğu (renkler evrak
 * rozetleriyle aynı). Evrak başına statü her satırda zaten gösterildiği için burada tekrarlanmaz.
 * Zorunlu evrak yoksa yüzde/çubuk çizilmez (BR-114).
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
  if (completion.percent === null) {
    return <p className="text-sm text-muted-foreground">Zorunlu evrak bulunmuyor.</p>;
  }
  const breakdown = documentBreakdown(requirements);
  return (
    <div className="grid gap-2.5" data-testid="staff-document-progress">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm tabular-nums">
        <p>
          <span className="font-semibold text-foreground">
            {completion.requiredUploaded} / {completion.requiredTotal}
          </span>{" "}
          <span className="text-muted-foreground">zorunlu evrak yüklendi</span>
        </p>
        <p className="text-muted-foreground">
          <span className="font-semibold text-success-strong">{completion.requiredApproved}</span>{" "}
          onaylandı
          {breakdown.revision > 0 ? (
            <>
              {" · "}
              <span className="font-semibold text-warning-strong">{breakdown.revision}</span>{" "}
              düzeltmede
            </>
          ) : null}
        </p>
      </div>
      <SegmentedBar
        label="Zorunlu evrak durumları"
        total={completion.requiredTotal}
        legend={false}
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
  );
}
