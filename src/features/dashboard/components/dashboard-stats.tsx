import { BadgeCheck, FileSearch, FolderKanban, Hourglass } from "lucide-react";

import { StatCard } from "@/components/dashboard/stat-card";

import type { DashboardStats as Stats } from "../domain";

/**
 * Dört ana sayaç (D-070 tanımları). D-209: alttaki statü dağılım çubuğu kaldırıldı — evrak onayından
 * sonraki aşamalar Genel Bakış'taki akış şemasında (`StatusFlow`) gösterilir.
 */
export function DashboardStats({ stats }: { readonly stats: Stats }) {
  return (
    <section
      aria-label="Başvuru özetleri"
      className="overflow-hidden rounded-2xl border bg-card shadow-sm"
    >
      <div
        className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-4"
        data-testid="dashboard-stats"
      >
        <StatCard
          label="Toplam Başvuru"
          value={stats.total}
          description="Tüm başvurular"
          icon={FolderKanban}
          tone="info"
          href="/dashboard/applications"
        />
        <StatCard
          label="Evrak Bekleyen"
          value={stats.awaitingDocuments}
          description="Evrak veya düzeltme bekleniyor"
          icon={Hourglass}
          tone="warning"
          href="/dashboard/applications?status=AWAITING_DOCUMENTS,REVISION_REQUIRED"
        />
        <StatCard
          label="İncelemede"
          value={stats.underReview}
          description="Ekip incelemesinde"
          icon={FileSearch}
          tone="info"
          href="/dashboard/applications?status=UNDER_REVIEW"
        />
        <StatCard
          label="Tamamlanan"
          value={stats.completed}
          description="Süreci tamamlanan"
          icon={BadgeCheck}
          tone="success"
          href="/dashboard/applications?status=COMPLETED"
        />
      </div>
    </section>
  );
}
