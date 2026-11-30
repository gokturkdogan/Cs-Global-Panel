import { BadgeCheck, FileSearch, FolderKanban, Hourglass } from "lucide-react";

import { StatCard } from "@/components/dashboard/stat-card";
import { SegmentedBar } from "@/components/shared/segmented-bar";
import { formatCount } from "@/lib/format";

import type { DashboardStats as Stats } from "../domain";

/**
 * Dört sayaç (D-070 tanımları) + statü dağılımı. Dağılım YALNIZCA mevcut sayaçlardan türetilir (yeni sorgu
 * yok): "Diğer" = toplam − (evrak bekleyen + incelemede + tamamlanan), yani evrakları onaylanan, işlemdeki ve
 * iptal edilen başvurular. Toplam 0 ise çubuk çizilmez (sıfıra bölme / anlamsız yüzde yok).
 */
export function DashboardStats({ stats }: { readonly stats: Stats }) {
  const other = Math.max(
    0,
    stats.total - stats.awaitingDocuments - stats.underReview - stats.completed,
  );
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
      {stats.total > 0 ? (
        <div className="grid gap-3 border-t bg-muted/30 px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-foreground">Başvuruların durum dağılımı</p>
            <p className="text-xs text-subtle-foreground tabular-nums">
              {formatCount(stats.total)} başvuru
            </p>
          </div>
          <SegmentedBar
            label="Başvuruların durum dağılımı"
            total={stats.total}
            segments={[
              {
                key: "awaiting",
                label: "Evrak bekleyen",
                value: stats.awaitingDocuments,
                tone: "warning",
              },
              { key: "review", label: "İncelemede", value: stats.underReview, tone: "info" },
              { key: "completed", label: "Tamamlanan", value: stats.completed, tone: "success" },
              {
                key: "other",
                label: "Diğer (onaylanan, işlemde, iptal)",
                value: other,
                tone: "neutral",
              },
            ]}
          />
        </div>
      ) : null}
    </section>
  );
}
