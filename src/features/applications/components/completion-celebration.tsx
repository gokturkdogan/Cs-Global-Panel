/**
 * Tamamlandı ekranı (D-203): kısa, motive edici kutlama kartı — rozet + defne + konfeti çizimi (yerel
 * satır içi SVG, marka renkleri), tek başlık ve tek satır. Salt görsel; aksiyon yok.
 */
export function CompletionCelebration({ customerName }: { readonly customerName: string }) {
  return (
    <section
      aria-labelledby="completion-title"
      className="cs-enter relative grid justify-items-center gap-3 overflow-hidden rounded-2xl border bg-card px-5 py-10 text-center shadow-sm sm:py-12"
      data-testid="completion-celebration"
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-40 bg-linear-to-b from-success-soft/80 to-transparent"
      />
      <CelebrationArt className="relative w-56 sm:w-64" />
      <h2
        id="completion-title"
        className="relative text-2xl leading-8 font-semibold tracking-tight text-success-strong"
      >
        Başarıyla tamamlandı!
      </h2>
      <p className="relative max-w-md text-sm text-muted-foreground">
        Tebrikler — <span className="font-medium text-foreground">{customerName}</span> için tüm
        adımlar eksiksiz tamamlandı. Emeğiniz için teşekkürler.
      </p>
    </section>
  );
}

function CelebrationArt({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 240 150" fill="none" aria-hidden="true" className={className}>
      {/* Konfeti */}
      <rect
        x="22"
        y="30"
        width="9"
        height="4"
        rx="2"
        transform="rotate(-25 22 30)"
        className="fill-primary"
      />
      <rect
        x="46"
        y="96"
        width="8"
        height="4"
        rx="2"
        transform="rotate(30 46 96)"
        className="fill-warning"
      />
      <rect
        x="196"
        y="26"
        width="9"
        height="4"
        rx="2"
        transform="rotate(20 196 26)"
        className="fill-processing"
      />
      <rect
        x="204"
        y="100"
        width="8"
        height="4"
        rx="2"
        transform="rotate(-35 204 100)"
        className="fill-primary"
      />
      <rect
        x="170"
        y="10"
        width="7"
        height="3.5"
        rx="1.75"
        transform="rotate(-15 170 10)"
        className="fill-success"
      />
      <rect
        x="62"
        y="12"
        width="7"
        height="3.5"
        rx="1.75"
        transform="rotate(40 62 12)"
        className="fill-info"
      />
      <circle cx="36" cy="64" r="3" className="fill-processing/70" />
      <circle cx="208" cy="66" r="3" className="fill-warning/80" />
      <circle cx="80" cy="128" r="2.5" className="fill-info/70" />
      <circle cx="164" cy="130" r="2.5" className="fill-success/70" />
      <path d="M186 52l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5-4.5-2 4.5-2z" className="fill-warning" />
      <path
        d="M52 44l1.6 3.6 3.6 1.6-3.6 1.6-1.6 3.6-1.6-3.6-3.6-1.6 3.6-1.6z"
        className="fill-primary/80"
      />
      {/* Defne dalları */}
      <g className="stroke-success" strokeWidth="2.5" strokeLinecap="round">
        <path d="M84 118c-14-12-20-30-16-50" />
        <path d="M156 118c14-12 20-30 16-50" />
      </g>
      <g className="fill-success/70">
        <ellipse cx="70" cy="104" rx="7" ry="3.5" transform="rotate(-50 70 104)" />
        <ellipse cx="65" cy="88" rx="7" ry="3.5" transform="rotate(-70 65 88)" />
        <ellipse cx="66" cy="72" rx="7" ry="3.5" transform="rotate(-95 66 72)" />
        <ellipse cx="170" cy="104" rx="7" ry="3.5" transform="rotate(50 170 104)" />
        <ellipse cx="175" cy="88" rx="7" ry="3.5" transform="rotate(70 175 88)" />
        <ellipse cx="174" cy="72" rx="7" ry="3.5" transform="rotate(95 174 72)" />
      </g>
      {/* Rozet + kurdeleler */}
      <path d="M104 104l-10 38 14-8 8 12 6-36z" className="fill-primary" />
      <path d="M136 104l10 38-14-8-8 12-6-36z" className="fill-primary/80" />
      <circle
        cx="120"
        cy="76"
        r="40"
        className="fill-success-soft stroke-success"
        strokeWidth="3"
      />
      <circle cx="120" cy="76" r="30" className="fill-success" />
      <path
        d="M106 76l10 10 19-20"
        className="stroke-white"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
