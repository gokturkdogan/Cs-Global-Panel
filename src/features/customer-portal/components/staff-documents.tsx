import { UploadedFile } from "@/features/documents/components/uploaded-file";

import type { CustomerStaffDocument } from "../queries";

/**
 * CS Global'in müşteriye ilettiği belgeler (D-168; ör. DS-160 onay belgesi). Yalnızca dosyası olanlar;
 * salt indirme — müşteri yükleyemez/kaldıramaz. Dosya oturum bağlamının dosya uç noktasından okunur.
 */
export function StaffDocuments({
  context,
  documents,
}: {
  readonly context: string;
  readonly documents: readonly CustomerStaffDocument[];
}) {
  if (documents.length === 0) return null;
  return (
    <section
      aria-labelledby="staff-documents-title"
      className="grid gap-3 rounded-3xl border bg-card p-4 shadow-sm sm:p-5"
      data-testid="portal-staff-documents"
    >
      <h2 id="staff-documents-title" className="text-lg leading-7 font-semibold tracking-tight">
        CS Global&apos;in ilettiği belgeler
      </h2>
      <ul className="grid gap-2">
        {documents.map((document) => (
          <li key={document.requirementId} className="grid gap-1.5">
            <p className="text-sm font-medium text-muted-foreground">{document.title}</p>
            <UploadedFile
              filename={document.file.name}
              downloadHref={`/api/portal/${context}/files/${document.file.id}?disposition=attachment`}
              size="large"
              testId="portal-staff-file"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
