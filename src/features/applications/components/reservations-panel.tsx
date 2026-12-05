"use client";

import {
  BedDouble,
  Check,
  FileSignature,
  HeartPulse,
  PlaneTakeoff,
  type LucideIcon,
} from "lucide-react";

import type { StaffDocumentKind } from "@/config/statuses";
import { CustomerNotifyDialog } from "@/features/applications/components/customer-notify-dialog";
import { Ds160ConfirmationUpload } from "@/features/applications/components/ds160-confirmation-upload";
import { PromptDialog } from "@/features/applications/components/prompt-dialog";
import { StepVideoDialog } from "@/features/applications/components/step-video-dialog";
import { buildReservationsMessage } from "@/features/applications/domain/whatsapp";
import { UploadQueueProvider } from "@/features/documents/components/upload-queue";
import type { ReservationDocumentKind } from "@/features/documents/domain/reservations";
import { setReservationsNotifiedAction } from "@/features/workflow/actions";
import { cn } from "@/lib/utils";

/** Dilekçe için örnek ChatGPT komutu — yer tutuculu; gerçek veri otomatik eklenmez. */
const PETITION_PROMPT = `ABD turist/iş vizesi (B1/B2) başvurusunda konsolosluğa sunulmak üzere kısa ve resmî bir dilekçe yaz.

Bilgiler:
- Ad Soyad: [AD SOYAD]
- Pasaport No: [PASAPORT NO]
- Seyahat tarihleri: [GİDİŞ TARİHİ] – [DÖNÜŞ TARİHİ]
- Seyahat amacı: [AMAÇ]
- Konaklama: [OTEL ADI VE ADRESİ]
- Meslek ve işyeri: [MESLEK / İŞYERİ]
- Masrafları karşılayan: [KENDİSİ / SPONSOR]

Kurallar:
- Önce Türkçe, ardından İngilizce olmak üzere iki dilde yaz; her biri en fazla yarım sayfa olsun.
- Saygılı, net ve abartısız bir dil kullan.
- Seyahat sonrası Türkiye'ye dönüş bağlarını (iş, aile, mülk) kısaca vurgula.
- Sonunda tarih ve imza için boş alan bırak.`;

type Step = {
  readonly kind: ReservationDocumentKind;
  readonly title: string;
  readonly description: string;
  readonly icon: LucideIcon;
  readonly help: { readonly video: string } | { readonly prompt: string };
};

/** D-195: dört adım — sırayla yapılması önerilir; her biri kendi PDF belgesiyle tamamlanır. */
const STEPS: readonly Step[] = [
  {
    kind: "HOTEL_RESERVATION",
    title: "Otel rezervasyonu",
    description: "Seyahat tarihlerini kapsayan, iptal edilebilir bir otel rezervasyonu yapın.",
    icon: BedDouble,
    help: { video: "/videos/staff/otel-rezervasyonu.mp4" },
  },
  {
    kind: "FLIGHT_RESERVATION",
    title: "Uçak bileti rezervasyonu",
    description: "Gidiş-dönüş uçuş rezervasyonu; tarihler otel rezervasyonuyla uyumlu olsun.",
    icon: PlaneTakeoff,
    help: { video: "/videos/staff/ucak-bileti-rezervasyonu.mp4" },
  },
  {
    kind: "TRAVEL_INSURANCE",
    title: "Seyahat sağlık sigortası",
    description: "Tüm seyahat süresini kapsayan seyahat sağlık sigortası poliçesi düzenleyin.",
    icon: HeartPulse,
    help: { video: "/videos/staff/seyahat-saglik-sigortasi.mp4" },
  },
  {
    kind: "PETITION",
    title: "Dilekçe",
    description: "Seyahat amacını ve dönüş bağlarını anlatan dilekçeyi hazırlayın.",
    icon: FileSignature,
    help: { prompt: PETITION_PROMPT },
  },
];

export type ReservationDocument = {
  readonly kind: StaffDocumentKind;
  readonly id: string;
  readonly version: number;
  readonly file: { readonly id: string; readonly filename: string } | null;
};

/**
 * Rezervasyonlar aşaması (D-195): dört adım (otel, uçak bileti, seyahat sağlık sigortası, dilekçe); her
 * adımda kısa açıklama, eğitim videosu (dilekçede salt okunur örnek ChatGPT komutu) ve PDF yükleme.
 * Belgesi eklenen adım işaretlenir. Dördü de eklenince WhatsApp bilgilendirme modalı açılır
 * ("Müşteri bilgilendirildi" Randevu Günü'ne geçişin şartıdır). Tüm bildirimler toast.
 */
export function ReservationsPanel({
  applicationId,
  version,
  notified,
  customer,
  documents,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly notified: boolean;
  readonly customer: {
    readonly firstName: string;
    readonly lastName: string;
    readonly phoneE164: string;
    readonly phoneDisplay: string;
  };
  readonly documents: readonly ReservationDocument[];
}) {
  const byKind = new Map(documents.map((document) => [document.kind, document]));
  const doneCount = STEPS.filter((step) => byKind.get(step.kind)?.file).length;
  const complete = doneCount === STEPS.length;

  return (
    <div className="grid gap-4" data-testid="reservations">
      <div className="grid gap-1.5">
        <p className="flex items-baseline justify-between gap-2 text-sm">
          <span className="font-medium">Rezervasyon belgeleri</span>
          <span
            className="text-xs text-muted-foreground tabular-nums"
            data-testid="reservations-progress"
          >
            {doneCount}/{STEPS.length} belge eklendi
          </span>
        </p>
        {/* CSP satır içi stil yasakladığından genişlik SVG özniteliğiyle (journey çubuğu gibi). */}
        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
          <svg className="block h-full w-full">
            <rect
              width={`${(doneCount / STEPS.length) * 100}%`}
              height="100%"
              rx="3"
              className="fill-success"
            />
          </svg>
        </div>
      </div>

      <UploadQueueProvider>
        {/* D-196: satırda iki adım (dar ekranda tek); yardım (video/komut) kartın altında. */}
        <ol className="grid gap-3 md:grid-cols-2">
          {STEPS.map((step) => {
            const document = byKind.get(step.kind) ?? null;
            const done = document?.file != null;
            const Icon = step.icon;
            return (
              <li
                key={step.kind}
                className={cn(
                  "grid grid-rows-[1fr_auto] gap-2.5 rounded-xl border p-2.5 transition-colors duration-(--duration-fast) sm:p-3",
                  done && "border-success-strong/30 bg-success-soft/30",
                )}
                data-testid={`reservation-step-${step.kind}`}
                data-done={done ? "true" : "false"}
              >
                <div className="grid min-w-0 content-start gap-2">
                  <h4 className="flex items-center gap-2 text-[0.8125rem] font-semibold">
                    <span
                      aria-hidden="true"
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-info-soft text-info-strong"
                    >
                      <Icon className="size-4" />
                    </span>
                    {step.title}
                    {done ? (
                      <span className="ml-auto inline-flex size-4 items-center justify-center rounded-full bg-success text-white">
                        <Check aria-hidden="true" className="size-2.5" strokeWidth={3} />
                        <span className="sr-only">(tamamlandı)</span>
                      </span>
                    ) : null}
                  </h4>
                  <p className="text-[0.6875rem] leading-4 text-muted-foreground">
                    {step.description}
                  </p>
                  {document ? (
                    <Ds160ConfirmationUpload
                      documentEndpoint={`/api/documents/${document.id}`}
                      expectedVersion={document.version}
                      file={document.file}
                      testIdPrefix={`reservation-${step.kind.toLowerCase()}`}
                    />
                  ) : null}
                </div>
                <div>
                  {"video" in step.help ? (
                    <StepVideoDialog
                      title={`${step.title} — eğitim videosu`}
                      src={step.help.video}
                    />
                  ) : (
                    <PromptDialog
                      title="Dilekçe için örnek ChatGPT komutu"
                      prompt={step.help.prompt}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </UploadQueueProvider>

      {complete ? (
        <CustomerNotifyDialog
          applicationId={applicationId}
          version={version}
          notified={notified}
          customer={customer}
          suggestedMessage={buildReservationsMessage(customer)}
          subtitle="Rezervasyon belgeleri hazır — danışanı WhatsApp ile bilgilendirin."
          markAction={setReservationsNotifiedAction}
          testIdPrefix="reservations-notify"
        />
      ) : (
        <p className="rounded-xl border border-dashed px-3 py-3 text-sm text-muted-foreground">
          Dört belgenin hepsi eklendiğinde danışanı WhatsApp ile bilgilendirebilirsiniz.
        </p>
      )}
    </div>
  );
}
