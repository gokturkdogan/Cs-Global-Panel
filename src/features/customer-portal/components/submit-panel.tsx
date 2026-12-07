"use client";

import { CheckCircle2, Send, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { messages } from "@/lib/messages";

import { submitForReviewAction } from "../actions";

/**
 * İncelemeye gönder / yeniden gönder (T1/T4, PHASE 09). D-221: personelin "Başvuru Oluştur" ekranındaki
 * alt aksiyon barıyla aynı desen — ekranın altında sabit (`fixed`), kaydırmadan bağımsız her zaman erişilir.
 * Butonun durumu sunucuda aynı domain kuralıyla (BR-50) hesaplanan engellerden gelir; asıl kontrol sunucuda
 * kilit altında yapılır. "Gönderildi" yalnızca başarılı yanıttan sonra; ardından sayfa sunucudan yenilenir.
 */
export function SubmitPanel({
  contextId,
  expectedVersion,
  kind,
  blockers,
}: {
  readonly contextId: string;
  readonly expectedVersion: number;
  readonly kind: "SUBMIT" | "RESUBMIT";
  readonly blockers: readonly string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const label =
    kind === "SUBMIT" ? messages.workflow.submitButton : messages.workflow.resubmitButton;
  const disabled = blockers.length > 0;

  return (
    <>
      {/* Sabit barın kapladığı alan için akışta yer tutucu (altındaki içerik/dipnot gizlenmesin). */}
      <div aria-hidden="true" className="h-32 sm:h-20" />
      <div
        className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/75"
        data-testid="submit-panel"
      >
        {/* D-222: uyarı ve buton tek satırda (dar ekranda alt alta); bar içeriğe göre büyümez — engellerden
            yalnızca ilki görünür, tamamı ekran okuyucuya ve `title` ile verilir. */}
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-6 lg:px-8">
          {disabled ? (
            <p
              id="submit-blockers"
              className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground"
              title={blockers.join(" ")}
              data-testid="submit-blockers"
            >
              <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-warning-strong" />
              <span className="min-w-0 sm:truncate">{blockers[0]}</span>
              {blockers.length > 1 ? (
                <span className="sr-only">{blockers.slice(1).join(" ")}</span>
              ) : null}
            </p>
          ) : (
            <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-success-strong" />
              <span className="min-w-0 sm:truncate">
                Zorunlu evraklarınız tamam. Gönderdiğinizde danışmanlarımız inceleyecektir.
              </span>
            </p>
          )}
          <div className="shrink-0">
            <ConfirmDialog
              trigger={
                <Button
                  size="lg"
                  className="w-full sm:w-auto"
                  disabled={disabled}
                  aria-describedby={disabled ? "submit-blockers" : undefined}
                >
                  <Send aria-hidden="true" />
                  {label}
                </Button>
              }
              title={messages.workflow.submitConfirmTitle}
              description={<p>{messages.workflow.submitConfirmDescription}</p>}
              confirmLabel={label}
              onConfirm={async () => {
                const result = await submitForReviewAction({ contextId, expectedVersion });
                if (result.ok) toast("success", messages.workflow.submitted);
                else toast("danger", result.error.message);
                router.refresh();
                return true;
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}
