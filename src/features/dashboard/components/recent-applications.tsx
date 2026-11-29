import { Inbox } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/dashboard/empty-state";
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
          icon={Inbox}
          title="Henüz başvuru bulunmuyor."
          description="Oluşturulan başvurular burada görüntülenecektir."
        />
      ) : (
        <>
          <div className="relative hidden overflow-x-auto md:block">
            <table className={table.root} data-testid="recent-applications-table">
              <caption className="sr-only">Son oluşturulan 5 başvuru</caption>
              <thead className={`${table.head} border-t`}>
                <tr>
                  {["Başvuru No", "Müşteri", "Hizmet", "Durum", "Oluşturulma Tarihi"].map(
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
                    <td className={`${table.td} font-medium whitespace-nowrap tabular-nums`}>
                      <Link
                        prefetch={false}
                        href={`/dashboard/applications/${row.id}`}
                        className="text-primary-dark hover:underline"
                      >
                        {row.applicationNumber}
                      </Link>
                    </td>
                    <td className={table.td}>
                      <div className="max-w-48 truncate" title={row.customerName}>
                        {row.customerName}
                      </div>
                    </td>
                    <td className={`${table.td} text-muted-foreground ${SERVICE_COLUMN}`}>
                      <div className="max-w-48 truncate" title={row.serviceName}>
                        {row.serviceName}
                      </div>
                    </td>
                    <td className={`${table.td} whitespace-nowrap`}>
                      <ApplicationStatusBadge status={row.status} />
                    </td>
                    <td
                      className={`${table.td} whitespace-nowrap text-muted-foreground tabular-nums`}
                    >
                      <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y border-t md:hidden" data-testid="recent-applications-list">
            {rows.map((row) => (
              <li key={row.id} className="grid gap-1.5 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    prefetch={false}
                    href={`/dashboard/applications/${row.id}`}
                    className="text-sm font-medium text-primary-dark tabular-nums hover:underline"
                  >
                    {row.applicationNumber}
                  </Link>
                  <ApplicationStatusBadge status={row.status} />
                </div>
                <p className="truncate text-sm text-foreground">{row.customerName}</p>
                <p className="truncate text-sm text-muted-foreground">{row.serviceName}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Oluşturulma: <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time>
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </SectionCard>
  );
}
