import { FolderCheck } from "lucide-react";

import { SegmentedBar } from "@/components/shared/segmented-bar";
import { CompletionRing } from "@/features/applications/components/completion-ring";

import type { CustomerDocument } from "../queries";
import { documentBreakdown, documentCompletion } from "../domain/progress";

/**
 * Evrak ilerlemesi (BR-110…BR-114): süreç ilerlemesinden AYRI. Yükleme yüzdesi (halka + `progressbar`) ile
 * onay sayısı ayrı gösterilir — tek bir yanıltıcı yüzdede birleştirilmez. İsteğe bağlı evrak eksiklik
 * sayılmaz; zorunlu evrak yoksa yüzde gösterilmez (BR-114).
 */
export function DocumentProgress({
  documents,
}: {
  readonly documents: readonly CustomerDocument[];
}) {
  const completion = documentCompletion(documents);
  const breakdown = documentBreakdown(documents);
  return (
    <section
      aria-labelledby="documents-progress-title"
      className="grid gap-5 rounded-3xl border bg-card p-5 shadow-sm sm:p-6"
      data-testid="document-progress"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-10 items-center justify-center rounded-xl bg-success-soft text-success-strong"
        >
          <FolderCheck className="size-5" />
        </span>
        <h2
          id="documents-progress-title"
          className="text-lg leading-7 font-semibold tracking-tight"
        >
          Evrak İlerlemem
        </h2>
      </div>
      {completion.percent === null ? (
        <p className="text-base text-foreground">Zorunlu evrak bulunmuyor.</p>
      ) : (
        <>
          <div className="flex items-center gap-5">
            <CompletionRing percent={completion.percent} caption="yüklendi" />
            <div className="grid min-w-0 gap-1.5">
              <p
                className="text-base font-semibold text-foreground tabular-nums"
                data-testid="document-progress-text"
              >
                {completion.requiredUploaded} / {completion.requiredTotal} zorunlu evrak yüklendi ·
                %{completion.percent}
              </p>
              <p className="text-sm text-muted-foreground tabular-nums">
                Onaylanan zorunlu evrak: {completion.requiredApproved} / {completion.requiredTotal}
              </p>
            </div>
          </div>
          <SegmentedBar
            label="Zorunlu evrak durumları"
            total={completion.requiredTotal}
            barProps={{
              role: "progressbar",
              "aria-label": "Zorunlu evrak yükleme ilerlemesi",
              "aria-valuemin": 0,
              "aria-valuemax": 100,
              "aria-valuenow": completion.percent,
              "aria-valuetext": `${completion.requiredUploaded} / ${completion.requiredTotal} zorunlu evrak yüklendi`,
            }}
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
        </>
      )}
      <ul className="grid gap-1 border-t pt-4 text-sm text-muted-foreground">
        <li>
          Toplam evrak: {completion.total} ({completion.requiredTotal} zorunlu,{" "}
          {completion.total - completion.requiredTotal} isteğe bağlı)
        </li>
        {completion.requiredTotal > 0 ? (
          <li>Eksik zorunlu evrak: {completion.requiredMissing}</li>
        ) : null}
        {completion.revisionCount > 0 ? (
          <li className="font-medium text-warning-strong">
            Düzeltme bekleyen evrak: {completion.revisionCount}
          </li>
        ) : null}
      </ul>
    </section>
  );
}
