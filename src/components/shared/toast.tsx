"use client";

import { CheckCircle2, OctagonAlert, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type ToastTone = "success" | "danger";
type ToastItem = { readonly id: number; readonly tone: ToastTone; readonly text: string };

const DURATION_MS: Record<ToastTone, number> = { success: 3500, danger: 6000 };
const MAX_VISIBLE = 4;

const ToastContext = createContext<((tone: ToastTone, text: string) => void) | null>(null);

/** Geçici bildirim (sağ üst, zaman aşımıyla kaybolur). Düzeni kaydırmaz: sabit konumlu, `aria-live`. */
export function useToast(): (tone: ToastTone, text: string) => void {
  const push = useContext(ToastContext);
  if (push === null) throw new Error("useToast ToastProvider dışında kullanılamaz.");
  return push;
}

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [items, setItems] = useState<readonly ToastItem[]>([]);
  const [nextId, setNextId] = useState(1);

  const push = useCallback(
    (tone: ToastTone, text: string) => {
      setItems((current) => [...current, { id: nextId, tone, text }].slice(-MAX_VISIBLE));
      setNextId((id) => id + 1);
    },
    [nextId],
  );
  const dismiss = useCallback(
    (id: number) => setItems((current) => current.filter((item) => item.id !== id)),
    [],
  );
  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="region"
        aria-label="Bildirimler"
        className="pointer-events-none fixed top-4 right-4 z-[60] grid w-[calc(100vw-2rem)] max-w-sm gap-2 sm:top-5 sm:right-5"
      >
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({
  item,
  onDismiss,
}: {
  readonly item: ToastItem;
  readonly onDismiss: (id: number) => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(item.id), DURATION_MS[item.tone]);
    return () => window.clearTimeout(timer);
  }, [item.id, item.tone, onDismiss]);

  const danger = item.tone === "danger";
  const Icon = danger ? OctagonAlert : CheckCircle2;
  return (
    <div
      role={danger ? "alert" : "status"}
      className={cn(
        "cs-toast-in pointer-events-auto flex items-start gap-3 rounded-xl border-2 bg-card p-3 pr-2 shadow-lg",
        danger ? "border-destructive" : "border-success",
      )}
      data-testid="toast"
      data-tone={item.tone}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex size-7 shrink-0 items-center justify-center rounded-full",
          danger
            ? "bg-destructive-soft text-destructive-strong"
            : "bg-success-soft text-success-strong",
        )}
      >
        <Icon className="size-4" />
      </span>
      <p
        className={cn(
          "min-w-0 flex-1 pt-0.5 text-sm font-medium wrap-anywhere",
          danger ? "text-destructive-strong" : "text-foreground",
        )}
      >
        {item.text}
      </p>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Bildirimi kapat"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
