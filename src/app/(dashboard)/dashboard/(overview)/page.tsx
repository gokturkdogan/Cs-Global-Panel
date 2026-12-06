import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ErrorState } from "@/components/dashboard/error-state";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { DashboardStats } from "@/features/dashboard/components/dashboard-stats";
import { RecentApplications } from "@/features/dashboard/components/recent-applications";
import { ReviewQueue } from "@/features/dashboard/components/review-queue";
import { StatusDonut } from "@/features/dashboard/components/status-donut";
import { StorageCapacityCard } from "@/features/documents/components/storage-capacity-card";
import { getStorageCapacity } from "@/features/documents/queries";
import { getDashboardOverview } from "@/features/dashboard/queries";
import { requireStaff } from "@/server/auth/staff";
import { getDb } from "@/server/db/client";

export const metadata: Metadata = { title: "Genel Bakış | CS Global" };

/** Genel Bakış — iki hesap için aynı içerik (OD-24). Veri yalnızca runtime rolüyle okunur. */
export default async function DashboardOverviewPage() {
  await requireStaff();
  const result = await getDashboardOverview(getDb());
  // Kapasite yalnızca DB'den; hesaplanamazsa kart "hesaplanamıyor" gösterir (panel bozulmaz).
  const capacity = await getStorageCapacity(getDb()).catch((error: unknown) => {
    console.error("[dashboard] Depolama kullanımı okunamadı", {
      code: error instanceof Error ? error.name : "unknown",
    });
    return null;
  });

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Genel Bakış"
        description="Başvuru süreçlerinizi tek bir yerden takip edin."
        actions={
          <Button asChild>
            <Link prefetch={false} href="/dashboard/applications/new">
              <Plus aria-hidden="true" />
              Yeni Başvuru
            </Link>
          </Button>
        }
      />
      {result.ok ? (
        <>
          <DashboardStats stats={result.data.stats} />
          {/* D-211: statü dağılımı ve inceleme bekleyenler yarı yarıya; son başvurular altta. */}
          <div className="grid gap-6 xl:grid-cols-2">
            <StatusDonut counts={result.data.statusCounts} />
            <ReviewQueue rows={result.data.reviewQueue} />
          </div>
          <RecentApplications rows={result.data.recentApplications} />
          <StorageCapacityCard capacity={capacity} />
        </>
      ) : (
        <ErrorState />
      )}
    </div>
  );
}
