import { Skeleton } from "@/components/dashboard/loading-skeleton";

/** Portal iskeleti — gerçek kompozisyonla aynı düzende (D-222: üst bilgi kartında süreç, evrak ızgarası). */
export default function PortalLoading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="grid gap-5 sm:gap-6"
      data-portal-state="loading"
    >
      <span className="sr-only">Başvurunuz yükleniyor…</span>
      <div className="overflow-hidden rounded-3xl border bg-card">
        <div className="grid gap-4 bg-ink p-6">
          <Skeleton className="h-3 w-28 opacity-30" />
          <Skeleton className="h-8 w-64 max-w-full opacity-30" />
          <Skeleton className="h-20 w-full rounded-2xl opacity-20" />
        </div>
        <div className="grid gap-3 p-6">
          <Skeleton className="h-5 w-32" />
          <div className="flex gap-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="size-9 shrink-0 rounded-full" />
            ))}
          </div>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-40 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
