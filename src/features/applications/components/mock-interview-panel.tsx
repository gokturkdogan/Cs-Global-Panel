"use client";

import {
  ArrowRight,
  BookUser,
  CircleCheck,
  ClipboardCheck,
  House,
  Lock,
  MessageSquareText,
  MessagesSquare,
  Phone,
  Plane,
  ThumbsUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { useToast } from "@/components/shared/toast";
import { formatAppointmentAt } from "@/features/applications/components/appointment-booking-panel";
import { setMockInterviewDoneAction } from "@/features/workflow/actions";
import { cn } from "@/lib/utils";

/** Prova akışı — personelin izleyeceği adımlar (şematik). */
const STEPS: readonly { readonly icon: LucideIcon; readonly label: string }[] = [
  { icon: Phone, label: "Danışanı ara" },
  { icon: MessagesSquare, label: "Mülakat sorularını sor" },
  { icon: ThumbsUp, label: "Geri bildirim ver" },
  { icon: CircleCheck, label: "“Prova yapıldı” işaretle" },
];

/** Danışana aktarılacak kısa ipuçları — az yazı, ikonla. */
const TIPS: readonly {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly text: string;
}[] = [
  {
    icon: BookUser,
    title: "Belgeler hazır",
    text: "Pasaport, DS-160 ve randevu onay belgesi yanında olsun.",
  },
  {
    icon: MessageSquareText,
    title: "Kısa ve net",
    text: "Soruyu dinlesin; kısa, doğru ve net cevap versin.",
  },
  {
    icon: Plane,
    title: "Seyahat amacı",
    text: "Amaç, süre ve plan tutarlı anlatılsın.",
  },
  {
    icon: House,
    title: "Dönüş bağları",
    text: "İş, aile, mülk gibi Türkiye'deki bağlar vurgulansın.",
  },
  {
    icon: Wallet,
    title: "Finansal durum",
    text: "Masrafların nasıl karşılanacağı açık olsun.",
  },
  {
    icon: ClipboardCheck,
    title: "Tutarlılık",
    text: "Cevaplar DS-160 bilgileriyle birebir uyumlu olsun.",
  },
];

/**
 * Prova aşaması (D-192). Bilgi şeridi (randevu, prova, provaya kalan gün), şematik prova akışı ve
 * danışana aktarılacak kısa ipuçları. "Prova yapıldı" işareti yalnızca prova günü (Europe/Istanbul)
 * geldiğinde açılır — sunucu aynı kuralı kilit altında yeniden uygular; işaret kaldırılabilir.
 */
export function MockInterviewPanel({
  applicationId,
  version,
  appointmentAt,
  mockInterviewAt,
  daysUntil,
  done,
  phoneE164,
  phoneDisplay,
}: {
  readonly applicationId: string;
  readonly version: number;
  readonly appointmentAt: string;
  readonly mockInterviewAt: string;
  /** Prova gününe kalan gün (bugün = 0, geçtiyse negatif) — sunucuda hesaplanır. */
  readonly daysUntil: number;
  readonly done: boolean;
  readonly phoneE164: string;
  readonly phoneDisplay: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [checked, setChecked] = useState(done);
  const [currentVersion, setCurrentVersion] = useState(version);
  const [pending, startTransition] = useTransition();
  const due = daysUntil <= 0;

  const mark = (next: boolean) => {
    const previous = checked;
    setChecked(next);
    startTransition(async () => {
      const result = await setMockInterviewDoneAction({
        applicationId,
        expectedVersion: currentVersion,
        done: next,
      });
      if (!result.ok) {
        setChecked(previous);
        toast("danger", result.error.message);
        return;
      }
      setCurrentVersion(result.data.version);
      router.refresh();
    });
  };

  const countdown =
    daysUntil > 0 ? `${daysUntil} gün` : daysUntil === 0 ? "Bugün" : "Prova günü geçti";

  return (
    <div className="grid gap-5" data-testid="mock-interview">
      <dl className="grid gap-3 rounded-xl bg-muted/50 p-4 sm:grid-cols-3 sm:divide-x sm:p-5">
        <div className="grid gap-1 sm:pr-4">
          <dt className="text-xs font-medium text-subtle-foreground">Müşterinin randevusu</dt>
          <dd className="text-sm font-medium">{formatAppointmentAt(appointmentAt)}</dd>
        </div>
        <div className="grid gap-1 sm:px-4">
          <dt className="text-xs font-medium text-subtle-foreground">Mülakat provası</dt>
          <dd className="text-sm font-medium" data-testid="mock-interview-at">
            {formatAppointmentAt(mockInterviewAt)}
          </dd>
        </div>
        <div className="grid gap-1 sm:pl-4">
          <dt className="text-xs font-medium text-subtle-foreground">Provaya kalan</dt>
          <dd
            className={cn(
              "text-2xl leading-8 font-semibold tracking-tight tabular-nums",
              due ? "text-success-strong" : "text-info-strong",
            )}
            data-testid="mock-interview-countdown"
          >
            {countdown}
          </dd>
        </div>
      </dl>

      <section aria-labelledby="mock-steps-title" className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="mock-steps-title" className="text-sm font-semibold">
            Prova günü
          </h3>
          <a
            href={`tel:${phoneE164}`}
            className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary-dark tabular-nums hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            data-testid="mock-interview-phone"
          >
            <Phone aria-hidden="true" className="size-4" />
            {phoneDisplay}
          </a>
        </div>
        <ol className="grid gap-2 sm:grid-cols-4">
          {STEPS.map(({ icon: Icon, label }, index) => (
            <li
              key={label}
              className="relative flex items-center gap-2.5 sm:flex-col sm:text-center"
            >
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-processing-soft text-processing-strong">
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span className="text-xs font-medium">
                <span className="sr-only">{index + 1}. </span>
                {label}
              </span>
              {index < STEPS.length - 1 ? (
                <ArrowRight
                  aria-hidden="true"
                  className="absolute top-3 -right-2.5 hidden size-4 text-subtle-foreground sm:block"
                />
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="mock-tips-title" className="grid gap-3">
        <h3 id="mock-tips-title" className="text-sm font-semibold">
          Danışana aktarılacaklar
        </h3>
        <ul className="grid gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {TIPS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-start gap-2.5">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-info-soft text-info-strong">
                <Icon aria-hidden="true" className="size-4" />
              </span>
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">{title}</span>
                <span className="text-xs text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {due ? (
        <label
          className={cn(
            "flex min-h-12 items-center gap-3 rounded-xl border p-3 text-sm font-medium transition-colors duration-(--duration-fast)",
            checked ? "border-success-strong/30 bg-success-soft" : "hover:bg-muted/40",
          )}
        >
          <input
            type="checkbox"
            className="cs-checkbox"
            checked={checked}
            disabled={pending}
            onChange={(event) => mark(event.target.checked)}
            data-testid="mock-interview-done"
          />
          Prova yapıldı
        </label>
      ) : (
        <p
          className="flex items-center gap-2 rounded-xl border border-dashed px-3 py-3 text-sm text-muted-foreground"
          data-testid="mock-interview-locked"
        >
          <Lock aria-hidden="true" className="size-4 shrink-0" />
          &quot;Prova yapıldı&quot; işareti prova günü açılır.
        </p>
      )}
    </div>
  );
}
