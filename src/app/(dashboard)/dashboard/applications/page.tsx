import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ErrorState } from "@/components/dashboard/error-state";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { ApplicationsBrowser } from "@/features/applications/components/applications-browser";
import { DeletionQueueCard } from "@/features/deletion/components/deletion-queue-card";
import { listDeletionQueue } from "@/features/deletion/queries";
import { FlashToast } from "@/components/shared/flash-toast";
import { messages } from "@/lib/messages";
import { listApplications } from "@/features/applications/queries";
import { applicationListFiltersSchema } from "@/features/applications/schemas";
import { requireStaff } from "@/server/auth/staff";
import { getDb } from "@/server/db/client";
import { pgErrorCode } from "@/server/db/errors";

export const metadata: Metadata = { title: "Başvurular | CS Global" };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const single = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;

/**
 * Başvuru listesi — iki hesap için aynı (OD-24). URL'de yalnızca kişisel veri içermeyen filtreler (durum,
 * hizmet, oluşturulma tarihi aralığı, sayfa); arama metni URL'de değil (bkz. ApplicationsBrowser).
 */
export default async function ApplicationsPage({ searchParams }: PageProps) {
  await requireStaff();
  const raw = await searchParams;
  const filters = applicationListFiltersSchema.parse({
    status: single(raw.status),
    serviceKey: single(raw.serviceKey),
    createdFrom: single(raw.from),
    createdTo: single(raw.to),
    page: single(raw.page),
    pageSize: single(raw.pageSize),
  });

  let data: Awaited<ReturnType<typeof listApplications>> | null = null;
  let deletionQueue: Awaited<ReturnType<typeof listDeletionQueue>> = { items: [], total: 0 };
  try {
    const db = getDb();
    [data, deletionQueue] = [
      await listApplications(db, { ...filters, q: "" }),
      await listDeletionQueue(db),
    ];
  } catch (error) {
    console.error("[applications] Liste okunamadı", { code: pgErrorCode(error) ?? "unknown" });
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Başvurular"
        description="Tüm müşteri başvurularınızı yönetin."
        breadcrumb={[{ label: "Panel", href: "/dashboard" }, { label: "Başvurular" }]}
        actions={
          <Button asChild>
            <Link prefetch={false} href="/dashboard/applications/new">
              <Plus aria-hidden="true" />
              Yeni Başvuru
            </Link>
          </Button>
        }
      />
      {single(raw.deleted) === "1" ? (
        <FlashToast tone="success" text={messages.deletion.deleted} param="deleted" />
      ) : null}
      <DeletionQueueCard items={deletionQueue.items} total={deletionQueue.total} />
      {data === null ? (
        <ErrorState />
      ) : (
        <ApplicationsBrowser key={JSON.stringify(filters)} initial={data} filters={filters} />
      )}
    </div>
  );
}
