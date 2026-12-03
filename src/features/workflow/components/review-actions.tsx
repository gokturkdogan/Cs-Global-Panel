"use client";

import { CheckCircle2, MessageSquareWarning, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/shared/toast";
import { Textarea } from "@/components/ui/textarea";
import { messages } from "@/lib/messages";

import { removeFileAction, reviewDocumentAction } from "../actions";

/**
 * Evrak kararı (D4–D6, BR-57): karar, ekranda gösterilen aktif dosyaya (`fileId`) bağlıdır; dosya bu
 * sırada değiştiyse sunucu reddeder. Düzeltme açıklaması müşteriye görünür (10–1000). Her evrak ayrı karar alır.
 */
export function ReviewActions({
  requirementId,
  fileId,
  expectedVersion,
  canApprove,
  canRequestRevision,
  canRemove,
}: {
  readonly requirementId: string;
  readonly fileId: string;
  readonly expectedVersion: number;
  readonly canApprove: boolean;
  readonly canRequestRevision: boolean;
  readonly canRemove: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  if (!canApprove && !canRequestRevision && !canRemove) return null;
  const finish = (result: { ok: true } | { ok: false; error: { message: string } }) => {
    if (!result.ok) toast("danger", result.error.message);
    router.refresh();
  };

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="review-actions">
      <div className="flex flex-wrap gap-2">
        {canApprove ? (
          <ConfirmDialog
            trigger={
              <Button
                type="button"
                className="group h-9 gap-2 bg-success-strong px-4 font-semibold text-white shadow-sm hover:-translate-y-0.5 hover:bg-success-strong hover:shadow-md hover:brightness-110 active:translate-y-0"
              >
                <CheckCircle2
                  aria-hidden="true"
                  className="size-4 transition-transform duration-(--duration-fast) group-hover:scale-110"
                />
                {messages.workflow.approve}
              </Button>
            }
            title={messages.workflow.approveConfirmTitle}
            description={<p>Evrak onaylandı olarak işaretlenir.</p>}
            confirmLabel={messages.workflow.approve}
            onConfirm={async () => {
              const result = await reviewDocumentAction({
                decision: "APPROVED",
                requirementId,
                fileId,
                expectedVersion,
              });
              finish(result);
              return true;
            }}
          />
        ) : null}
        {canRequestRevision ? (
          <ConfirmDialog
            trigger={
              <Button
                type="button"
                variant="outline"
                className="group h-9 gap-2 border-warning bg-warning-soft px-4 font-semibold text-warning-strong shadow-sm hover:-translate-y-0.5 hover:border-warning-strong hover:bg-warning-soft hover:shadow-md hover:brightness-95 active:translate-y-0"
              >
                <MessageSquareWarning
                  aria-hidden="true"
                  className="size-4 transition-transform duration-(--duration-fast) group-hover:-rotate-6 group-hover:scale-110"
                />
                {messages.workflow.requestRevision}
              </Button>
            }
            title={messages.workflow.revisionDialogTitle}
            description={
              <div className="grid gap-1.5">
                <label htmlFor={`${id}-msg`} className="text-sm font-medium text-foreground">
                  {messages.workflow.revisionMessageLabel}
                </label>
                <Textarea
                  id={`${id}-msg`}
                  value={message}
                  maxLength={1000}
                  aria-invalid={error !== null}
                  aria-describedby={`${id}-hint`}
                  onChange={(event) => setMessage(event.target.value)}
                />
                <p id={`${id}-hint`} className="text-xs text-muted-foreground">
                  {messages.workflow.revisionMessageHint}
                </p>
                {error ? (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                ) : null}
              </div>
            }
            confirmLabel={messages.workflow.requestRevision}
            onConfirm={async () => {
              if (message.trim().length < 10) {
                setError(messages.workflow.revisionMessageLength);
                return false;
              }
              const result = await reviewDocumentAction({
                decision: "REVISION_REQUIRED",
                requirementId,
                fileId,
                expectedVersion,
                customerMessage: message,
              });
              if (!result.ok && result.error.code === "VALIDATION") {
                setError(result.error.message);
                return false;
              }
              setError(null);
              setMessage("");
              finish(result);
              return true;
            }}
          />
        ) : null}
        {canRemove ? (
          <ConfirmDialog
            trigger={
              <Button
                type="button"
                variant="ghost"
                className="h-9 gap-2 px-3 text-destructive hover:bg-destructive-soft"
              >
                <Trash2 aria-hidden="true" />
                {messages.workflow.removeButton}
              </Button>
            }
            title={messages.workflow.removeConfirmTitle}
            description={<p>{messages.workflow.removeConfirmStaffDescription}</p>}
            confirmLabel={messages.workflow.removeButton}
            destructive
            onConfirm={async () => {
              const result = await removeFileAction({ fileId, expectedVersion });
              finish(result);
              return true;
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
