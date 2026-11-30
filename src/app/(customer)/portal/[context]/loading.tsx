import { Skeleton } from "@/components/dashboard/loading-skeleton";

/** Portal iskeleti — gerçek kompozisyonla aynı sırada (karşılama, süreç, evrak ilerlemesi, evraklar). */
export default function PortalLoading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="grid gap-5 sm:gap-6"
      data-portal-state="loading"
    >
      <span className="sr-only">Başvurunuz yükleniyor…</span>
      <div className="grid gap-4 rounded-3xl bg-ink p-6">
        <Skeleton className="h-3 w-28 opacity-30" />
        <Skeleton className="h-8 w-64 max-w-full opacity-30" />
        <Skeleton className="h-28 w-full rounded-2xl opacity-20" />
      </div>
      <div className="grid gap-4 rounded-3xl border bg-card p-6">
        <Skeleton className="h-6 w-40" />
        <div className="grid grid-cols-5 gap-3">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="mx-auto size-11 rounded-full" />
          ))}
        </div>
      </div>
      <Skeleton className="h-40 rounded-3xl" />
      <Skeleton className="h-36 rounded-3xl" />
    </div>
  );
}
