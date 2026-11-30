import { cn } from "@/lib/utils";

/** Yer tutucu blok (ışıltılı); reduced-motion'da animasyon global kuralla kapanır. */
export function Skeleton({ className }: { readonly className?: string }) {
  return <div aria-hidden="true" className={cn("cs-skeleton rounded-md", className)} />;
}

/**
 * Sayfa yüklenirken iskelet — Genel Bakış kompozisyonunun aynısı (başlık, sayaç şeridi, tablo + kuyruk) →
 * içerik gelince yerleşim kaymaz. Ekran okuyucuya "yükleniyor" bildirilir.
 */
export function LoadingSkeleton({ label = "Yükleniyor…" }: { readonly label?: string }) {
  return (
    <div aria-busy="true" aria-live="polite" className="grid gap-6" data-state="loading">
      <span className="sr-only">{label}</span>
      <div className="grid gap-3">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="grid gap-4 bg-card p-6">
              <div className="flex items-center gap-3">
                <Skeleton className="size-9 rounded-xl" />
                <Skeleton className="h-4 w-24" />
              </div>
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))}
        </div>
        <div className="grid gap-3 border-t px-6 py-4">
          <Skeleton className="h-2.5 w-full rounded-full" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="grid gap-4 rounded-2xl border bg-card p-6 shadow-sm xl:col-span-2">
          <Skeleton className="h-5 w-40" />
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-center gap-3">
              <Skeleton className="size-8 rounded-full" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-6 w-28 rounded-full" />
            </div>
          ))}
        </div>
        <div className="grid content-start gap-4 rounded-2xl border bg-card p-6 shadow-sm">
          <Skeleton className="h-5 w-44" />
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex items-center gap-3">
              <Skeleton className="size-8 rounded-full" />
              <div className="grid flex-1 gap-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
