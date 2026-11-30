import Link from "next/link";

import { EmptyState } from "@/components/dashboard/empty-state";
import { EmptyFolderIllustration } from "@/components/illustrations/illustrations";
import { InitialsAvatar } from "@/components/shared/initials-avatar";
import { ApplicationStatusBadge } from "@/features/applications/components/application-status-badge";
import { table } from "@/components/ui/table-styles";
import { formatDateTime } from "@/lib/format";

import type { DashboardApplicationRow } from "../domain";
import { SectionCard } from "./section-card";

/**
 * PHASE 11: yan panelle birlikte (xl) tablo sığmıyor ve Durum sütunu kesiliyordu → Hizmet sütunu yalnızca
 * geniş ekranda (2xl); hizmet adı başvuru detayında ve mobil kart listesinde görünür.
 */
const SERVICE_COLUMN = "hidden 2xl:table-cell";

/**
 * Son 5 başvuru; başvuru numarası detaya bağlantıdır (PHASE 06). ≥768px tablo, altında kart listesi.
 * PHASE 13.2: müşteri baş harfi avatarı (yerel, dekoratif).
 */
export function RecentApplications({
  rows,
}: {
  readonly rows: readonly DashboardApplicationRow[];
}) {
  return (
    <SectionCard
      id="recent-applications-title"
      title="Son Başvurular"
      className="xl:col-span-2"
      link={{ href: "/dashboard/applications", label: "Tümünü Gör" }}
    >
      {rows.length === 0 ? (
        <EmptyState
          illustration={<EmptyFolderIllustration />}
          title="Henüz başvuru bulunmuyor."
          description="Oluşturulan başvurular burada görüntülenecektir."
        />
      ) : (
        <>
          <div className="relative hidden overflow-x-auto md:block">
            <table className={table.root} data-testid="recent-applications-table">
              <caption className="sr-only">Son oluşturulan 5 başvuru</caption>
              <thead className={table.head}>
                <tr>
                  {["Müşteri", "Başvuru No", "Hizmet", "Durum", "Oluşturulma Tarihi"].map(
                    (heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className={`${table.th} ${heading === "Hizmet" ? SERVICE_COLUMN : ""}`}
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className={table.body}>
                {rows.map((row) => (
                  <tr key={row.id} className={table.row}>
                    <td className={table.td}>
                      <div className="flex max-w-56 min-w-0 items-center gap-3">
                        <InitialsAvatar name={row.customerName} className="size-8 text-xs" />
                        <span
                          className="truncate font-medium text-foreground"
                          title={row.customerName}
                        >
                          {row.customerName}
                        </span>
                      </div>
                    </td>
                    <td className={`${table.td} whitespace-nowrap tabular-nums`}>
                      <Link
                        prefetch={false}
                        href={`/dashboard/applications/${row.id}`}
                        className="font-medium text-primary-dark hover:text-primary hover:underline"
                      >
                        {row.applicationNumber}
                      </Link>
                    </td>
                    <td className={`${table.td} text-muted-foreground ${SERVICE_COLUMN}`}>
                      <div className="max-w-48 truncate" title={row.serviceName}>
                        {row.serviceName}
                      </div>
                    </td>
                    <td className={`${table.td} whitespace-nowrap`}>
                      <ApplicationStatusBadge status={row.status} />
                    </td>
                    <td className={`${table.td} whitespace-nowrap ${table.secondary} tabular-nums`}>
                      <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y border-t md:hidden" data-testid="recent-applications-list">
            {rows.map((row) => (
              <li key={row.id} className="flex min-w-0 gap-3 px-5 py-4">
                <InitialsAvatar name={row.customerName} />
                <div className="grid min-w-0 flex-1 gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-semibold text-foreground">
                      {row.customerName}
                    </p>
                    <ApplicationStatusBadge status={row.status} />
                  </div>
                  <p className="truncate text-xs text-subtle-foreground">{row.serviceName}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <Link
                      prefetch={false}
                      href={`/dashboard/applications/${row.id}`}
                      className="inline-flex min-h-6 items-center font-medium text-primary-dark tabular-nums hover:underline"
                    >
                      {row.applicationNumber}
                    </Link>
                    <span className="text-subtle-foreground tabular-nums">
                      Oluşturulma:{" "}
                      <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time>
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </SectionCard>
  );
}
