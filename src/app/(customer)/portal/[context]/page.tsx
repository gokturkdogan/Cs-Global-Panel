import { Star } from "lucide-react";

import { EmptyState } from "@/components/dashboard/empty-state";
import { DocumentsIllustration } from "@/components/illustrations/illustrations";
import { AccessMessage } from "@/features/customer-portal/components/access-message";
import { ContactCard } from "@/features/customer-portal/components/contact-card";
import { DocumentCard } from "@/features/customer-portal/components/document-card";
import { UploadQueueProvider } from "@/features/documents/components/upload-queue";
import { RevalidateOnReturn } from "@/features/customer-portal/components/revalidate-on-return";
import { CustomerComments } from "@/features/customer-portal/components/customer-comments";
import { SubmitPanel } from "@/features/customer-portal/components/submit-panel";
import { StaffDocuments } from "@/features/customer-portal/components/staff-documents";
import { WelcomeCard } from "@/features/customer-portal/components/welcome-card";
import { NextStepCard } from "@/features/customer-portal/components/next-step-card";
import { documentCompletion } from "@/features/customer-portal/domain/progress";
import {
  submissionBlockers,
  submissionTransition,
} from "@/features/applications/domain/application-status";
import { canRemoveFile } from "@/features/documents/domain/document-status";
import { canUploadDocument } from "@/features/documents/domain/upload-rules";
import { messages } from "@/lib/messages";
import { getCustomerPortalView, type CustomerPortalView } from "@/features/customer-portal/queries";
import { requireCustomerAccess } from "@/server/customer-session/access";
import { getDb } from "@/server/db/client";
import { pgErrorCode } from "@/server/db/errors";

type PageProps = { params: Promise<{ context: string }> };

/**
 * Müşteri paneli `/portal/<bağlam>` (D-087…D-092). Her istekte: imzalı cookie → süre → URL bağlamı =
 * cookie bağlamı → token aktif + başvuru silinmemiş (veritabanı). Erişim yoksa yalnızca genel ekran.
 * Personel oturumu kullanılmaz. Sayfa dinamik ve `no-store`; sekmeye dönüşte yeniden doğrulanır.
 */

export default async function PortalPage({ params }: PageProps) {
  const { context } = await params;
  const access = await requireCustomerAccess(context);
  if (!access.ok) {
    return (
      <>
        <RevalidateOnReturn />
        <AccessMessage kind={access.reason === "missing" ? "invalid" : access.reason} />
      </>
    );
  }

  let view: CustomerPortalView | null;
  try {
    view = await getCustomerPortalView(getDb(), access.access);
  } catch (error) {
    console.error("[portal] Başvuru okunamadı", { code: pgErrorCode(error) ?? "unknown" });
    return <AccessMessage kind="unavailable" />;
  }
  if (view === null) return <AccessMessage kind="invalid" />;

  const status = view.application.status;
  const submitKind = submissionTransition(status);
  const pending = new Set(view.pendingUploadRequirementIds);
  // BR-50 guard'ları sunucu verisinden (istemci ilerleme değeri değil); asıl kontrol aksiyonda kilit altında.
  const blockers = submissionBlockers(
    status,
    view.documents.map((document) => ({
      isRequired: document.isRequired,
      status: document.status,
      hasActiveFile: document.activeFile !== null,
      hasPendingUpload: pending.has(document.requirementId),
    })),
  )
    .filter((blocker) => blocker !== "WRONG_STATUS")
    .map((blocker) => messages.workflow.blockers[blocker]);
  // D-222: tek sütun, tam genişlik — süreç üst bilgi kartında (personel detayındaki gibi); sağ panel ileride
  // gerekecek içerik için ayrılmıştı, şimdilik yok. Sıra: karşılama + süreç → sıradaki adım → belgeler/evraklar
  // → mesajlar → iletişim; gönderim ekran altında sabit bar.
  return (
    <div className="grid gap-5 sm:gap-6">
      <RevalidateOnReturn />
      <WelcomeCard view={view} />
      <NextStepCard
        status={status}
        completion={documentCompletion(view.documents)}
        canSubmit={submitKind !== null && blockers.length === 0}
      />
      <div className="grid min-w-0 content-start gap-5 sm:gap-6">
        <StaffDocuments context={context} documents={view.staffDocuments} />
        {/* D-221: personel evrak ızgarasıyla aynı desen (@container + satır başına 3/2/1, yıldız = zorunlu). */}
        <section aria-labelledby="documents-title" className="@container grid scroll-mt-4 gap-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h2 id="documents-title" className="text-xl leading-7 font-semibold tracking-tight">
              Evraklarım
            </h2>
            {/* D-224: personeldeki gibi yalnızca Evrak Bekleniyor'da ve zorunlu evrak varken. */}
            {status === "AWAITING_DOCUMENTS" && view.documents.some((d) => d.isRequired) ? (
              <p
                className="flex items-center gap-1.5 text-sm text-muted-foreground"
                data-testid="portal-required-legend"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex size-5 items-center justify-center rounded-full bg-primary/10"
                >
                  <Star className="size-3 fill-primary text-primary" />
                </span>
                Yıldızlı olanlar zorunludur
              </p>
            ) : null}
          </div>
          {view.documents.length === 0 ? (
            <div className="rounded-3xl border bg-card shadow-sm">
              <EmptyState
                illustration={<DocumentsIllustration />}
                title="Bu başvuru için evrak listesi bulunmuyor."
              />
            </div>
          ) : (
            <UploadQueueProvider>
              <ol
                className="grid gap-4 @lg:grid-cols-2 @2xl:grid-cols-3"
                data-testid="portal-documents"
              >
                {view.documents.map((document) => (
                  <DocumentCard
                    key={document.requirementId}
                    document={document}
                    context={context}
                    canUpload={canUploadDocument("CUSTOMER", status, document.status, "CUSTOMER")}
                    canRemove={canRemoveFile("CUSTOMER", status, document.status, "CUSTOMER")}
                  />
                ))}
              </ol>
            </UploadQueueProvider>
          )}
        </section>
        {submitKind !== null ? (
          <SubmitPanel
            contextId={context}
            expectedVersion={view.application.version}
            kind={submitKind}
            blockers={blockers}
          />
        ) : null}
        {status === "UNDER_REVIEW" ? (
          <p
            role="status"
            className="rounded-2xl bg-info-soft p-4 text-base text-info-strong ring-1 ring-info-strong/20 ring-inset"
            data-testid="submitted-notice"
          >
            {messages.workflow.submitted} İnceleme süresince evraklarınızı değiştiremezsiniz;
            gerekli görülürse danışmanlarımız sizden düzeltme isteyecektir.
          </p>
        ) : null}
        <CustomerComments comments={view.comments} />
        <ContactCard />
      </div>
    </div>
  );
}
