"use client";

import { ChevronRight, Link2, Link2Off } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import Link from "next/link";

import { InitialsAvatar } from "@/components/shared/initials-avatar";
import { Button } from "@/components/ui/button";
import { table } from "@/components/ui/table-styles";
import { formatDate, formatDateTime, formatTime } from "@/lib/format";

import type { ApplicationListItem } from "../queries";
import { ApplicationStatusBadge } from "./application-status-badge";
import { CopyLinkButton } from "./copy-link-button";
import { LinkStatusBadge } from "./link-status-badge";
import { WhatsAppShareDialog } from "./whatsapp-share-dialog";

function WhatsAppAction({
  item,
  compact,
}: {
  readonly item: ApplicationListItem;
  readonly compact: boolean;
}) {
  return (
    <WhatsAppShareDialog
      applicationId={item.id}
      applicationNumber={item.applicationNumber}
      tooltip={compact ? "WhatsApp ile paylaş" : undefined}
      trigger={
        compact ? (
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-foreground"
            aria-label={`${item.applicationNumber} için WhatsApp ile paylaş`}
          >
            <WhatsAppIcon />
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="h-11 sm:h-9"
            aria-label={`${item.applicationNumber} için WhatsApp ile paylaş`}
          >
            <WhatsAppIcon />
            WhatsApp
          </Button>
        )
      }
    />
  );
}

/** Mobil/tablet kart eylemleri: görünür etiketli, ≥ 44px dokunma hedefi. */
function CardActions({ item }: { readonly item: ApplicationListItem }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
      <Button asChild variant="outline" size="sm" className="h-11 sm:h-9">
        <Link
          prefetch={false}
          href={`/dashboard/applications/${item.id}`}
          aria-label={`${item.applicationNumber} başvuru detayı`}
        >
          Detay
        </Link>
      </Button>
      {item.activeTokenId !== null ? (
        <>
          <CopyLinkButton
            shortLabel
            applicationId={item.id}
            applicationNumber={item.applicationNumber}
          />
          <WhatsAppAction item={item} compact={false} />
        </>
      ) : null}
    </div>
  );
}

/**
 * Bağlantı durumu sütunu yalnızca çok geniş ekranda; 1280–1535px'de tablo yatay kaymadan sığar ve
 * bağlantı durumu satırdaki kopyala/WhatsApp eylemlerinin varlığıyla anlaşılır (kart görünümünde rozet).
 */
const LINK_COLUMN = "hidden 2xl:table-cell";

/**
 * Başvuru listesi (DESIGN_SYSTEM §6): ≥1280px tablo, altında kart. Telefon/e-posta listede gösterilmez
 * (veri minimizasyonu). Tablo satırında sık kullanılan eylemler (bağlantıyı kopyala, WhatsApp) ipuçlu ikon
 * düğmeleridir; erişilebilir adları değişmez. Uzun ad/hizmet kısaltılır, tam metin `title` ile görünür.
 */
export function ApplicationTable({ items }: { readonly items: readonly ApplicationListItem[] }) {
  return (
    <>
      {/* `relative`: hücrelerdeki `sr-only` (mutlak konumlu) metinler kaydırma kutusunda kalır. */}
      <div className="relative hidden overflow-x-auto xl:block">
        <table className={table.root} data-testid="applications-table">
          <caption className="sr-only">Başvurular</caption>
          <thead className={table.head}>
            <tr>
              {["Müşteri", "Başvuru No", "Durum", "Oluşturulma", "Bağlantı"].map((heading) => (
                <th
                  key={heading}
                  scope="col"
                  className={`${table.th} ${heading === "Bağlantı" ? LINK_COLUMN : ""}`}
                >
                  {heading}
                </th>
              ))}
              <th scope="col" className={`${table.th} text-right`}>
                <span className="sr-only">İşlemler</span>
              </th>
            </tr>
          </thead>
          <tbody className={table.body}>
            {items.map((item) => (
              <tr key={item.id} className={table.row}>
                <td className={table.td}>
                  {/* Otomatik tablo düzeninde hücre max-width'i uygulanmaz → sınır iç blokta. */}
                  <div className="flex max-w-64 min-w-0 items-center gap-3">
                    <InitialsAvatar name={item.customerName} />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground" title={item.customerName}>
                        {item.customerName}
                      </p>
                      <p className={`truncate ${table.secondary}`} title={item.serviceName}>
                        {item.serviceName}
                      </p>
                    </div>
                  </div>
                </td>
                <td className={`${table.td} whitespace-nowrap tabular-nums`}>
                  <Link
                    prefetch={false}
                    href={`/dashboard/applications/${item.id}`}
                    className="rounded-sm font-medium text-primary-dark hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {item.applicationNumber}
                  </Link>
                </td>
                <td className={`${table.td} whitespace-nowrap`}>
                  <ApplicationStatusBadge status={item.status} visaFeeStatus={item.visaFeeStatus} />
                </td>
                <td className={`${table.td} whitespace-nowrap tabular-nums`}>
                  <time dateTime={item.createdAt} title={formatDateTime(item.createdAt)}>
                    <span className="text-foreground">{formatDate(item.createdAt)}</span>
                    <span className={`ml-1.5 ${table.secondary}`}>
                      {formatTime(item.createdAt)}
                    </span>
                  </time>
                </td>
                <td className={`${table.td} whitespace-nowrap ${LINK_COLUMN}`}>
                  {item.activeTokenId !== null ? (
                    <span
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-success-strong"
                      data-link-status="active"
                    >
                      <Link2 aria-hidden="true" className="size-3.5" />
                      Aktif
                      <span className="sr-only"> bağlantı</span>
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1.5 text-xs text-subtle-foreground"
                      data-link-status="none"
                    >
                      <Link2Off aria-hidden="true" className="size-3.5" />
                      Yok
                      <span className="sr-only"> bağlantı</span>
                    </span>
                  )}
                </td>
                <td className={`${table.td} whitespace-nowrap`}>
                  <div className="flex items-center justify-end gap-0.5">
                    {item.activeTokenId !== null ? (
                      <>
                        <CopyLinkButton
                          compact
                          applicationId={item.id}
                          applicationNumber={item.applicationNumber}
                        />
                        <WhatsAppAction item={item} compact />
                      </>
                    ) : null}
                    <Button asChild variant="ghost" size="sm" className="ml-1">
                      <Link
                        prefetch={false}
                        href={`/dashboard/applications/${item.id}`}
                        aria-label={`${item.applicationNumber} başvuru detayı`}
                      >
                        Detay
                        <ChevronRight aria-hidden="true" data-icon="inline-end" />
                      </Link>
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y xl:hidden" data-testid="applications-list">
        {items.map((item) => (
          <li key={item.id} className="grid gap-3 px-4 py-4 sm:px-5">
            <div className="flex min-w-0 items-start gap-3">
              <InitialsAvatar name={item.customerName} className="size-10" />
              <div className="grid min-w-0 flex-1 gap-0.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 text-sm font-semibold wrap-anywhere text-foreground">
                    {item.customerName}
                  </p>
                  <ApplicationStatusBadge status={item.status} visaFeeStatus={item.visaFeeStatus} />
                </div>
                <p className="text-xs wrap-anywhere text-subtle-foreground">{item.serviceName}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <Link
                    prefetch={false}
                    href={`/dashboard/applications/${item.id}`}
                    className="inline-flex min-h-6 items-center font-medium text-primary-dark tabular-nums hover:underline"
                  >
                    {item.applicationNumber}
                  </Link>
                  <span className="text-subtle-foreground tabular-nums">
                    <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                  </span>
                  <LinkStatusBadge active={item.activeTokenId !== null} />
                </div>
              </div>
            </div>
            <CardActions item={item} />
          </li>
        ))}
      </ul>
    </>
  );
}
