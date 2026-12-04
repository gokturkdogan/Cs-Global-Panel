import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * CS Global SVG illüstrasyon seti (PHASE 13.2 — DESIGN_SYSTEM §0.5). Tek görsel dil: 160×120 ızgara, yumuşak
 * zemin şekli, beyaz nesne gövdesi, 2px yuvarlak uçlu lacivert/mavi çizgi, tek vurgu rengi. Tamamı yerel ve
 * statik (harici kaynak, script, olay niteliği, satır içi stil yok — CSP değişmez); renkler token sınıflarıyla.
 * Hepsi dekoratiftir (`aria-hidden`): anlam her zaman yanındaki metindedir.
 */
function Frame({
  children,
  className,
  viewBox = "0 0 160 120",
  preserveAspectRatio,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly viewBox?: string;
  /** Yalnızca kapsayıcı kutuyu boşluksuz doldurması gereken kullanımlarda (`"none"`) verilir. */
  readonly preserveAspectRatio?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      preserveAspectRatio={preserveAspectRatio}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={cn("h-auto w-30 shrink-0", className)}
    >
      {children}
    </svg>
  );
}

type Props = { readonly className?: string };

const line = "stroke-primary-dark";
const body = "fill-card stroke-primary-dark";

/** Küçük dört köşeli parıltı (vurgu). */
function Spark({ x, y, className }: { x: number; y: number; className?: string }) {
  return (
    <path
      d={`M${x} ${y - 5}v10M${x - 5} ${y}h10`}
      strokeWidth="2"
      className={cn("stroke-teal", className)}
    />
  );
}

/** Boş başvuru listesi: açık klasör ve dosyalar. */
export function EmptyFolderIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="64" rx="62" ry="48" className="fill-primary-light" />
      <path
        d="M38 40a6 6 0 0 1 6-6h22l8 8h42a6 6 0 0 1 6 6v46H38z"
        strokeWidth="2"
        className="fill-primary/15 stroke-primary-dark"
      />
      <rect x="52" y="30" width="46" height="40" rx="4" strokeWidth="2" className={body} />
      <path d="M60 41h30M60 49h22M60 57h26" strokeWidth="2" className="stroke-primary/50" />
      <path
        d="M34 58a5 5 0 0 1 5-5h82a5 5 0 0 1 4.9 6l-6 34a5 5 0 0 1-4.9 4H43a5 5 0 0 1-4.9-4z"
        strokeWidth="2"
        className={body}
      />
      <path d="M70 76h20" strokeWidth="2.5" className="stroke-primary" />
      <Spark x={130} y={30} />
      <circle cx="28" cy="34" r="3" className="fill-primary/40" />
    </Frame>
  );
}

/** Arama sonucu yok: belge ve büyüteç. */
export function SearchEmptyIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="62" rx="60" ry="48" className="fill-primary-light" />
      <rect x="44" y="22" width="52" height="68" rx="6" strokeWidth="2" className={body} />
      <path
        d="M54 36h32M54 45h24M54 54h28M54 63h16"
        strokeWidth="2"
        className="stroke-primary/40"
      />
      <circle cx="98" cy="72" r="17" strokeWidth="2.5" className="fill-card stroke-primary" />
      <path d="M110.5 84.5 124 98" strokeWidth="5" className={line} />
      <path d="m92 66 12 12m0-12-12 12" strokeWidth="2.5" className="stroke-primary" />
      <Spark x={34} y={30} />
    </Frame>
  );
}

/** Boş evrak listesi: üst üste belgeler. */
export function DocumentsIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="62" rx="60" ry="48" className="fill-primary-light" />
      <rect
        x="62"
        y="18"
        width="50"
        height="64"
        rx="6"
        strokeWidth="2"
        transform="rotate(8 87 50)"
        className="fill-primary/10 stroke-primary/60"
      />
      <rect x="46" y="26" width="52" height="68" rx="6" strokeWidth="2" className={body} />
      <path d="M56 42h32M56 51h24M56 60h28" strokeWidth="2" className="stroke-primary/40" />
      <rect
        x="56"
        y="70"
        width="18"
        height="12"
        rx="2"
        strokeWidth="2"
        className="stroke-primary"
      />
      <Spark x={128} y={86} />
    </Frame>
  );
}

/** Yükleme alanı: belge + yukarı ok. */
export function UploadIllustration({ className }: Props) {
  return (
    <Frame className={className} viewBox="0 0 96 72">
      <ellipse cx="48" cy="38" rx="40" ry="31" className="fill-primary-light" />
      <path
        d="M30 12h24l10 10v34a4 4 0 0 1-4 4H30a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4z"
        strokeWidth="1.75"
        className={body}
      />
      <path d="M54 12v10h10" strokeWidth="1.75" className={line} />
      <rect x="31" y="46" width="16" height="8" rx="2" className="fill-destructive" />
      <path
        d="M34 50h10"
        strokeWidth="1.5"
        strokeDasharray="2 2"
        className="stroke-destructive-foreground"
      />
      <circle cx="66" cy="50" r="11" className="fill-primary" />
      <path d="M66 55.5v-11m-4.5 4.5 4.5-4.5 4.5 4.5" strokeWidth="2" className="stroke-white" />
    </Frame>
  );
}

/** Tamamlanan süreç: onay mühürlü belge. */
export function CompletedIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="62" rx="60" ry="48" className="fill-success-soft" />
      <rect x="46" y="20" width="56" height="72" rx="6" strokeWidth="2" className={body} />
      <path d="M57 36h34M57 45h26M57 54h30" strokeWidth="2" className="stroke-primary/35" />
      <circle cx="100" cy="78" r="18" className="fill-success" />
      <path d="m91.5 78 6 6 11-12" strokeWidth="3" className="stroke-white" />
      <path
        d="m90 94-4 12 8-4 6 5 1-11"
        strokeWidth="2"
        className="fill-success/30 stroke-success-strong"
      />
      <Spark x={36} y={36} className="stroke-success" />
      <Spark x={130} y={42} />
    </Frame>
  );
}

/** Güvenli bağlantı (ara sayfa): kalkan + bağlantı halkası. */
export function SecureLinkIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="62" rx="60" ry="48" className="fill-primary-light" />
      <path
        d="M80 18 110 30v22c0 20-13 34-30 40-17-6-30-20-30-40V30z"
        strokeWidth="2"
        className="fill-card stroke-primary-dark"
      />
      <path d="M80 28 101 36v16c0 14-9 24-21 29-12-5-21-15-21-29V36z" className="fill-primary/10" />
      <path d="m69 54 8 8 15-16" strokeWidth="3.5" className="stroke-primary" />
      <rect x="104" y="72" width="26" height="14" rx="7" strokeWidth="2" className={body} />
      <rect
        x="120"
        y="80"
        width="26"
        height="14"
        rx="7"
        strokeWidth="2"
        className="fill-teal-soft stroke-teal"
      />
      <Spark x={34} y={40} />
    </Frame>
  );
}

/** Kullanılamayan bağlantı: ayrılmış bağlantı halkaları. */
export function BrokenLinkIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="62" rx="60" ry="48" className="fill-warning-soft" />
      <rect
        x="30"
        y="50"
        width="48"
        height="24"
        rx="12"
        strokeWidth="2.5"
        transform="rotate(-20 54 62)"
        className="fill-card stroke-primary-dark"
      />
      <rect
        x="84"
        y="48"
        width="48"
        height="24"
        rx="12"
        strokeWidth="2.5"
        transform="rotate(-20 108 60)"
        className="fill-card stroke-primary-dark"
      />
      <path d="M78 36v8M90 34l-4 8M66 38l4 7" strokeWidth="2.5" className="stroke-warning" />
      <path d="M72 88v8M84 90l-3 7" strokeWidth="2.5" className="stroke-warning" />
    </Frame>
  );
}

/** Sayfa bulunamadı: pusula. */
export function CompassIllustration({ className }: Props) {
  return (
    <Frame className={className}>
      <ellipse cx="80" cy="62" rx="60" ry="48" className="fill-primary-light" />
      <circle cx="80" cy="60" r="34" strokeWidth="2.5" className={body} />
      <circle
        cx="80"
        cy="60"
        r="26"
        strokeWidth="1.5"
        strokeDasharray="2 5"
        className="stroke-primary/50"
      />
      <path d="m80 38 8 22-8 22-8-22z" className="fill-primary/15" />
      <path d="m80 38 8 22H72z" className="fill-primary" />
      <circle cx="80" cy="60" r="3.5" className="fill-primary-dark" />
      <Spark x={128} y={32} />
    </Frame>
  );
}

/**
 * Müşteri karşılama: pasaporttan hedefe uzanan rota ve uçak — "başvuru yolculuğu". Lacivert kahraman
 * yüzeyinde kullanılır (açık çizgiler).
 */
export function JourneyIllustration({ className }: Props) {
  return (
    <Frame className={className} viewBox="0 0 200 120">
      <circle cx="150" cy="56" r="44" strokeWidth="1.5" className="stroke-white/15" />
      <ellipse cx="150" cy="56" rx="18" ry="44" strokeWidth="1.5" className="stroke-white/15" />
      <path d="M106 56h88M112 34h76M112 78h76" strokeWidth="1.5" className="stroke-white/15" />
      <path
        d="M52 92C78 96 96 70 118 54s40-24 58-14"
        strokeWidth="2"
        strokeDasharray="1 7"
        className="stroke-ink-accent"
      />
      <rect x="18" y="56" width="40" height="54" rx="6" className="fill-primary" />
      <rect
        x="18"
        y="56"
        width="40"
        height="54"
        rx="6"
        strokeWidth="1.5"
        className="stroke-white/30"
      />
      <circle cx="38" cy="78" r="9" strokeWidth="1.75" className="stroke-white" />
      <path
        d="M29 78h18M38 69c-3 2.5-4 5.5-4 9s1 6.5 4 9M38 69c3 2.5 4 5.5 4 9s-1 6.5-4 9"
        strokeWidth="1.5"
        className="stroke-white"
      />
      <path d="M30 99h16" strokeWidth="1.75" className="stroke-white/70" />
      <path
        d="m176 40 8-10c1.5-2 4-2 5.2-.8s1 3.7-.9 5.2l-10 8 3 14-3 2-6.5-10.5-7 5.5.5 5-2 1.6-3-6.4-6.4-3 1.6-2 5 .5 5.5-7L156 34l2-3z"
        strokeWidth="1.5"
        className="fill-white stroke-white"
      />
      <circle cx="118" cy="54" r="4" className="fill-teal" />
    </Frame>
  );
}

/** Giriş ekranı kahraman görseli (lacivert yüzey): küre, yörünge, pasaport ve onay mührü. */
export function LoginIllustration({ className }: Props) {
  return (
    <Frame className={className} viewBox="0 0 320 240">
      <circle
        cx="160"
        cy="120"
        r="92"
        strokeWidth="1.5"
        className="fill-white/[0.03] stroke-white/15"
      />
      <ellipse cx="160" cy="120" rx="40" ry="92" strokeWidth="1.5" className="stroke-white/12" />
      <path d="M68 120h184M80 74h160M80 166h160" strokeWidth="1.5" className="stroke-white/12" />
      <ellipse
        cx="160"
        cy="120"
        rx="140"
        ry="44"
        strokeWidth="1.5"
        strokeDasharray="2 8"
        transform="rotate(-16 160 120)"
        className="stroke-ink-accent/70"
      />
      <g transform="rotate(-8 132 132)">
        <rect x="104" y="84" width="64" height="88" rx="8" className="fill-primary" />
        <rect
          x="104"
          y="84"
          width="64"
          height="88"
          rx="8"
          strokeWidth="1.5"
          className="stroke-white/30"
        />
        <circle cx="136" cy="118" r="15" strokeWidth="2" className="stroke-white" />
        <path
          d="M121 118h30M136 103c-5 4-7 9-7 15s2 11 7 15M136 103c5 4 7 9 7 15s-2 11-7 15"
          strokeWidth="1.75"
          className="stroke-white"
        />
        <path d="M120 152h32M126 160h20" strokeWidth="2" className="stroke-white/70" />
      </g>
      <circle cx="204" cy="150" r="22" className="fill-teal" />
      <path d="m194 150 7 7 13-14" strokeWidth="3.5" className="stroke-white" />
      <path
        d="m262 64 10-12c2-2.5 5-2.5 6.5-1s1.2 4.5-1.2 6.5l-12 10 3.6 17-3.6 2.4-8-12.7-8.5 6.6.6 6-2.4 2-3.6-7.8-7.8-3.6 2.4-2 6 .6 6.6-8.5-12.7-8 2.4-3.6z"
        className="fill-white"
      />
      <circle cx="58" cy="70" r="3" className="fill-ink-accent" />
      <circle cx="270" cy="182" r="4" className="fill-white/40" />
      <path d="M52 176v12M46 182h12" strokeWidth="2" className="stroke-teal" />
    </Frame>
  );
}

/** Eğitim videosu kapağı: ekran + oynatma düğmesi (içerik yer tutucu; gerçek video sonra eklenecek). */
export function TrainingVideoIllustration({
  className,
  preserveAspectRatio,
}: Props & { readonly preserveAspectRatio?: string }) {
  return (
    <Frame className={className} preserveAspectRatio={preserveAspectRatio}>
      <ellipse cx="80" cy="62" rx="60" ry="48" className="fill-processing-soft" />
      <rect x="26" y="28" width="108" height="66" rx="8" strokeWidth="2" className={body} />
      <rect x="36" y="38" width="88" height="46" rx="4" className="fill-primary/10" />
      <circle cx="80" cy="61" r="19" className="fill-processing" />
      <path d="M74 50v22l19-11z" className="fill-card" />
      <path d="M60 104h40M80 94v10" strokeWidth="2.5" className="stroke-primary-dark" />
      <Spark x={34} y={34} className="stroke-processing" />
      <Spark x={128} y={40} />
    </Frame>
  );
}

/**
 * Eğitim videosu kapağı — geniş/kısa şerit (ör. liste öğesi önizlemesi). `TrainingVideoIllustration` ile
 * aynı 4:3 ızgara kırpıldığında şekiller yarım kaldığı için ayrı, bu orana (≈4.5:1) özel çizildi; oynatma
 * simgesi doğrudan çizimin içindedir (ayrıca bir ikon/rozet gerekmez).
 */
export function TrainingVideoBannerIllustration({ className }: Props) {
  return (
    <Frame className={className} viewBox="0 0 360 80">
      <rect x="0" y="0" width="360" height="80" rx="10" className="fill-processing-soft" />
      <rect x="10" y="10" width="340" height="60" rx="6" strokeWidth="2" className={body} />
      <rect x="18" y="18" width="324" height="44" rx="3" className="fill-primary/10" />
      <circle cx="180" cy="40" r="17" className="fill-processing" />
      <path d="M174 30v20l17-10z" className="fill-card" />
      <Spark x={34} y={28} className="stroke-processing" />
      <Spark x={326} y={30} />
    </Frame>
  );
}
