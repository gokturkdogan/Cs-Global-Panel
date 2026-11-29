import type { Metadata } from "next";

import { PageHeader } from "@/components/dashboard/page-header";
import { ApplicationCreateForm } from "@/features/applications/components/application-create-form";
import { requireStaff } from "@/server/auth/staff";

export const metadata: Metadata = { title: "Yeni Başvuru | CS Global" };

/** Yeni başvuru: hizmet kod içi katalogdan seçilir (OD-31); sunucu ayrıca doğrular. */
export default async function NewApplicationPage() {
  await requireStaff();
  return (
    <div className="grid gap-6">
      <PageHeader
        title="Yeni Başvuru"
        description="Müşteri bilgilerini girin ve hizmeti seçin. Başvuru numarası ve müşteri bağlantısı otomatik oluşturulur."
        breadcrumb={[
          { label: "Panel", href: "/dashboard" },
          { label: "Başvurular", href: "/dashboard/applications" },
          { label: "Yeni Başvuru" },
        ]}
      />
      <ApplicationCreateForm />
    </div>
  );
}
