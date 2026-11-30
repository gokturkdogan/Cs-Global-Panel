import { ChevronRight, FileSearch } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/dashboard/empty-state";
import { DocumentsIllustration } from "@/components/illustrations/illustrations";
import { InitialsAvatar } from "@/components/shared/initials-avatar";
import { StatusTile } from "@/features/applications/components/status-visuals";
import { formatDateTime } from "@/lib/format";

import { DASHBOARD_REVIEW_QUEUE_LIMIT, type DashboardReviewRow } from "../domain";
import { SectionCard } from "./section-card";

/** İncelemedeki başvurular (en uzun bekleyen önce, en fazla 5). Satırın tamamı detaya gider. */
export function ReviewQueue({ rows }: { readonly rows: readonly DashboardReviewRow[] }) {
  return (
    <SectionCard
      id="review-queue-title"
      title="İnceleme Bekleyenler"
      description={`En uzun süredir bekleyen ${DASHBOARD_REVIEW_QUEUE_LIMIT} başvuru`}
      icon={<StatusTile icon={FileSearch} tone="info" className="rounded-xl" />}
      link={{ href: "/dashboard/applications?status=UNDER_REVIEW", label: "Tümünü Gör" }}
    >
      {rows.length === 0 ? (
        <EmptyState
          illustration={<DocumentsIllustration className="w-24" />}
          title="İnceleme bekleyen başvuru bulunmuyor."
        />
      ) : (
        <ol className="divide-y border-t" data-testid="review-queue-list">
          {rows.map((row, index) => (
            <li
              key={row.id}
              className="group/row relative flex items-center gap-3 px-5 py-3.5 transition-colors duration-(--duration-fast) hover:bg-muted/50 sm:px-6"
            >
              <InitialsAvatar name={row.customerName} className="size-8 text-xs" />
              <div className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate text-sm font-medium text-foreground">
                  {row.customerName}
                </span>
                <Link
                  prefetch={false}
                  href={`/dashboard/applications/${row.id}`}
                  className="w-fit text-xs font-medium whitespace-nowrap text-primary-dark tabular-nums after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                >
                  {row.applicationNumber}
                </Link>
                <span className="truncate text-xs text-subtle-foreground">{row.serviceName}</span>
                <span className="text-xs text-subtle-foreground tabular-nums">
                  İncelemede:{" "}
                  <time dateTime={row.waitingSince}>{formatDateTime(row.waitingSince)}</time>
                </span>
              </div>
              <span
                aria-hidden="true"
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[0.6875rem] font-semibold text-muted-foreground tabular-nums"
              >
                {index + 1}
              </span>
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0 text-subtle-foreground transition-transform group-hover/row:translate-x-0.5"
              />
            </li>
          ))}
        </ol>
      )}
    </SectionCard>
  );
}
