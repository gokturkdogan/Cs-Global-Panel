"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { useToast } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { messages } from "@/lib/messages";

import { removeOwnFileAction } from "../actions";

/** Müşteri aktif dosyasını kaldırır (BR-44, D2/D8). Fiziksel silme değildir; onay gerekir. */
export function RemoveFileButton({
  contextId,
  fileId,
  expectedVersion,
}: {
  readonly contextId: string;
  readonly fileId: string;
  readonly expectedVersion: number;
}) {
  const router = useRouter();
  const toast = useToast();
  return (
    <div className="grid gap-1.5">
      <ConfirmDialog
        trigger={
          <Button
            type="button"
            size="lg"
            variant="ghost"
            className="w-fit text-destructive-strong hover:bg-destructive-soft"
          >
            <Trash2 aria-hidden="true" />
            {messages.workflow.removeButton}
          </Button>
        }
        title={messages.workflow.removeConfirmTitle}
        description={<p>{messages.workflow.removeConfirmDescription}</p>}
        confirmLabel={messages.workflow.removeButton}
        destructive
        onConfirm={async () => {
          const result = await removeOwnFileAction({ contextId, fileId, expectedVersion });
          if (!result.ok) toast("danger", result.error.message);
          router.refresh();
          return true;
        }}
      />
    </div>
  );
}
