"use client";

import {
  CalendarHeart,
  TicketsPlane,
  Presentation,
  CalendarCog,
  CalendarCheck,
  CalendarClock,
  Receipt,
  UserRoundPlus,
  Ban,
  BadgeCheck,
  FilePen,
  RotateCcw,
  Send,
  ShieldCheck,
  Stamp,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { AvailableAction } from "@/features/applications/domain/application-status";
import {
  TRANSITION_ACTION_LABELS,
  TRANSITION_CONFIRM,
} from "@/features/applications/domain/transition-labels";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

import {
  revertForRevisionAction,
  submitOnBehalfAction,
  transitionApplicationAction,
} from "../actions";
import type { STAFF_TRANSITION_CODES } from "../schemas";

/**
 * Görsel hiyerarşi (PHASE 13.2; davranış aynı): süreci ileri taşıyan geçiş birincil, geri alma / düzeltme
 * isteme ikincil, iptal ikincil + yıkıcı vurgu. Onay penceresi, gerekçe ve sunucu kontrolleri değişmez.
 */
const ACTION_VISUAL = {
  SUBMIT: { icon: Send, variant: "default" },
  RESUBMIT: { icon: Send, variant: "default" },
  APPROVE_DOCUMENTS: { icon: ShieldCheck, variant: "default" },
  START_PROCESSING: { icon: Stamp, variant: "default" },
  COMPLETE: { icon: BadgeCheck, variant: "default" },
  REOPEN_CANCELLED: { icon: RotateCcw, variant: "default" },
  REOPEN_COMPLETED: { icon: RotateCcw, variant: "outline" },
  REQUEST_REVISION: { icon: FilePen, variant: "outline" },
  REVERT_TO_DOCUMENTS_APPROVED: { icon: Undo2, variant: "outline" },
  REVERT_TO_REVIEW: { icon: Undo2, variant: "outline" },
  REVERT_FOR_REVISION: { icon: FilePen, variant: "outline" },
  CANCEL: { icon: Ban, variant: "outline" },
  COMPLETE_DS160: { icon: UserRoundPlus, variant: "default" },
  COMPLETE_APPOINTMENT_ACCOUNT: { icon: Receipt, variant: "default" },
  REVERT_TO_DS160: { icon: Undo2, variant: "outline" },
  COMPLETE_VISA_FEE: { icon: CalendarClock, variant: "default" },
  REVERT_TO_APPOINTMENT_ACCOUNT: { icon: Undo2, variant: "outline" },
  COMPLETE_APPOINTMENT_DATE: { icon: CalendarCheck, variant: "default" },
  REVERT_TO_VISA_FEE: { icon: Undo2, variant: "outline" },
  REVERT_TO_APPOINTMENT_DATE: { icon: Undo2, variant: "outline" },
  COMPLETE_APPOINTMENT_BOOKING: { icon: CalendarCog, variant: "default" },
  REVERT_TO_APPOINTMENT_BOOKING: { icon: Undo2, variant: "outline" },
  COMPLETE_PREPARATION_PLANNING: { icon: Presentation, variant: "default" },
  REVERT_TO_PREPARATION_PLANNING: { icon: Undo2, variant: "outline" },
  COMPLETE_MOCK_INTERVIEW: { icon: TicketsPlane, variant: "default" },
  REVERT_TO_MOCK_INTERVIEW: { icon: Undo2, variant: "outline" },
  COMPLETE_RESERVATIONS: { icon: CalendarHeart, variant: "default" },
  REVERT_TO_RESERVATIONS: { icon: Undo2, variant: "outline" },
} as const satisfies Record<
  AvailableAction["code"],
  { icon: LucideIcon; variant: "default" | "outline" }
>;

/**
 * OD-38 (Product Owner, 2026-12-04): panel en fazla "önceki statü" + "sonraki statü" birincil butonunu
 * gösterir; İptal her zaman ayrı, en sağda. `REVERT_TO_REVIEW`/`REVERT_TO_DOCUMENTS_APPROVED` matriste
 * her zaman `REVERT_FOR_REVISION` ile birlikte sunulduğundan (DOCUMENTS_APPROVED, DS160, IN_PROCESS)
 * artık panelde gösterilmez — geri alma tek buton: "Evrak Düzeltmesi İste" (evrak bazlı, kendi dialogunda
 * seçilir). Yalnızca UI; action'lar ve sunucu guard'ları değişmedi. D-176: `APPOINTMENT_ACCOUNT`'ta
 * `REVERT_TO_DS160` (D-179: `VISA_FEE`'de `REVERT_TO_APPOINTMENT_ACCOUNT`) tek geri alma aksiyonu olduğundan (eşlik eden bir `REVERT_FOR_REVISION` yok) burada
 * gizlenmez — o statüde görünen tek "geri" butonu olarak kalır.
 */
const HIDDEN_ACTIONS = new Set<AvailableAction["code"]>([
  "REVERT_TO_REVIEW",
  "REVERT_TO_DOCUMENTS_APPROVED",
]);
const BACKWARD_ACTIONS = new Set<AvailableAction["code"]>([
  "REQUEST_REVISION",
  "REVERT_FOR_REVISION",
  "REVERT_TO_DS160",
  "REVERT_TO_APPOINTMENT_ACCOUNT",
  "REVERT_TO_VISA_FEE",
  "REVERT_TO_APPOINTMENT_DATE",
  "REVERT_TO_APPOINTMENT_BOOKING",
  "REVERT_TO_PREPARATION_PLANNING",
  "REVERT_TO_MOCK_INTERVIEW",
  "REVERT_TO_RESERVATIONS",
]);

/** Dar ekranda uzun etiketler (ör. "… (müşteri adına)") sarılır; düğme yatay taşma yaratmaz. Compact. */
const ACTION_BUTTON = "h-auto min-h-9 max-w-full py-1.5 text-left text-sm whitespace-normal";

type ApprovedDocument = {
  readonly requirementId: string;
  readonly title: string;
  readonly fileId: string;
};

/**
 * Başvuru iş akışı aksiyonları (PHASE 09). Yalnızca sunucunun matristen hesapladığı aksiyonlar
 * gösterilir (keyfî statü seçimi yok); pasif olanlar nedenleriyle. Her aksiyon onay penceresi ister
 * (OD-33: geçiş gerekçesi toplanmaz — statü geçmişi yok). Asıl kontrol sunucuda kilit altında yapılır.
 */
export function WorkflowPanel({
  applicationId,
  version,
  actions,
  approvedDocuments,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly actions: readonly AvailableAction[];
  readonly approvedDocuments: readonly ApprovedDocument[];
}) {
  const router = useRouter();
  const toast = useToast();
  const setNotice = (result: { ok: boolean; text: string }) =>
    toast(result.ok ? "success" : "danger", result.text);
  const onDone = (result: { ok: boolean; text: string }) => {
    setNotice(result);
    router.refresh();
  };
  const renderAction = (action: AvailableAction) =>
    action.code === "REVERT_FOR_REVISION" ? (
      <RevertForRevisionButton
        key={action.code}
        applicationId={applicationId}
        version={version}
        enabled={action.enabled}
        documents={approvedDocuments}
        onDone={onDone}
      />
    ) : (
      <TransitionButton
        key={action.code}
        applicationId={applicationId}
        version={version}
        action={action}
        onDone={onDone}
      />
    );

  const visible = actions.filter((action) => !HIDDEN_ACTIONS.has(action.code));
  const cancel = visible.find((action) => action.code === "CANCEL");
  // Önce "önceki statüye dön", sonra "sonraki statüye gönder" (en fazla biri her biri — OD-38).
  const primary = visible.filter((action) => action.code !== "CANCEL");
  const ordered = [
    ...primary.filter((action) => BACKWARD_ACTIONS.has(action.code)),
    ...primary.filter((action) => !BACKWARD_ACTIONS.has(action.code)),
  ];

  if (visible.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="workflow-panel">
      <div className="flex flex-wrap items-center gap-2">{ordered.map(renderAction)}</div>
      {cancel ? <div className="ml-auto">{renderAction(cancel)}</div> : null}
    </div>
  );
}

type Done = (result: { ok: boolean; text: string }) => void;

function TransitionButton({
  applicationId,
  version,
  action,
  onDone,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly action: AvailableAction;
  readonly onDone: Done;
}) {
  const [error, setError] = useState<string | null>(null);
  const label = TRANSITION_ACTION_LABELS[action.code];
  const destructive = action.code === "CANCEL";
  const visual = ACTION_VISUAL[action.code];
  const Icon = visual.icon;

  return (
    <ConfirmDialog
      trigger={
        <Button
          type="button"
          variant={visual.variant}
          disabled={!action.enabled}
          data-action={action.code}
          className={cn(
            ACTION_BUTTON,
            destructive && "text-destructive-strong hover:bg-destructive-soft",
          )}
        >
          <Icon aria-hidden="true" />
          {label}
        </Button>
      }
      title={`${label}?`}
      description={
        <>
          <p>{TRANSITION_CONFIRM[action.code]}</p>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </>
      }
      confirmLabel={label}
      destructive={destructive}
      onConfirm={async () => {
        const result =
          action.code === "SUBMIT" || action.code === "RESUBMIT"
            ? await submitOnBehalfAction({ applicationId, expectedVersion: version })
            : await transitionApplicationAction({
                applicationId,
                expectedVersion: version,
                code: action.code as (typeof STAFF_TRANSITION_CODES)[number],
              });
        if (!result.ok && result.error.code === "VALIDATION") {
          setError(result.error.message);
          return false;
        }
        setError(null);
        onDone(
          result.ok
            ? { ok: true, text: messages.workflow.transitionDone }
            : { ok: false, text: result.error.message },
        );
        return true;
      }}
    />
  );
}

function RevertForRevisionButton({
  applicationId,
  version,
  enabled,
  documents,
  onDone,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly enabled: boolean;
  readonly documents: readonly ApprovedDocument[];
  readonly onDone: Done;
}) {
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const label = TRANSITION_ACTION_LABELS.REVERT_FOR_REVISION;

  return (
    <ConfirmDialog
      trigger={
        <Button
          type="button"
          variant="outline"
          disabled={!enabled}
          data-action="REVERT_FOR_REVISION"
          className={ACTION_BUTTON}
        >
          <FilePen aria-hidden="true" />
          {label}
        </Button>
      }
      title={`${label}?`}
      description={
        <>
          <p>{TRANSITION_CONFIRM.REVERT_FOR_REVISION}</p>
          <fieldset className="grid gap-3">
            <legend className="mb-1 text-sm font-medium text-foreground">Evraklar</legend>
            {documents.map((doc) => {
              const checked = doc.requirementId in selected;
              return (
                <div key={doc.requirementId} className="grid gap-1.5 rounded-lg border p-2">
                  <label className="flex min-h-9 items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      className="cs-checkbox"
                      checked={checked}
                      onChange={(event) =>
                        setSelected((current) => {
                          const next = { ...current };
                          if (event.target.checked) next[doc.requirementId] = "";
                          else delete next[doc.requirementId];
                          return next;
                        })
                      }
                    />
                    {doc.title}
                  </label>
                  {checked ? (
                    <Textarea
                      aria-label={`${doc.title} — ${messages.workflow.revisionMessageLabel}`}
                      value={selected[doc.requirementId]}
                      maxLength={1000}
                      onChange={(event) =>
                        setSelected((current) => ({
                          ...current,
                          [doc.requirementId]: event.target.value,
                        }))
                      }
                    />
                  ) : null}
                </div>
              );
            })}
          </fieldset>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </>
      }
      confirmLabel={label}
      onConfirm={async () => {
        const chosen = documents.filter((doc) => doc.requirementId in selected);
        if (chosen.length === 0) {
          setError("En az bir evrak seçiniz.");
          return false;
        }
        const result = await revertForRevisionAction({
          applicationId,
          expectedVersion: version,
          documents: chosen.map((doc) => ({
            requirementId: doc.requirementId,
            fileId: doc.fileId,
            customerMessage: selected[doc.requirementId] ?? "",
          })),
        });
        if (!result.ok && result.error.code === "VALIDATION") {
          setError(result.error.message);
          return false;
        }
        setError(null);
        onDone(
          result.ok
            ? { ok: true, text: messages.workflow.transitionDone }
            : { ok: false, text: result.error.message },
        );
        return true;
      }}
    />
  );
}
