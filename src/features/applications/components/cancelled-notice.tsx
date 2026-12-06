/**
 * İptal edilen başvuru (D-208): ana alanda kısa, görselli bilgilendirme — çapraz işaretli belge çizimi
 * (yerel satır içi SVG, yumuşak tonlar). Aksiyon yok; yeniden açma üstteki süreç panelindedir.
 */
export function CancelledNotice() {
  return (
    <section
      aria-labelledby="cancelled-title"
      className="cs-enter relative grid justify-items-center gap-3 overflow-hidden rounded-2xl border bg-card px-5 py-10 text-center shadow-sm sm:py-12"
      data-testid="cancelled-notice"
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-40 bg-linear-to-b from-destructive-soft/60 to-transparent"
      />
      <CancelledArt className="relative w-48 sm:w-56" />
      <h2
        id="cancelled-title"
        className="relative text-2xl leading-8 font-semibold tracking-tight text-destructive-strong"
      >
        Başvuru iptal edildi
      </h2>
      <p className="relative max-w-md text-sm text-muted-foreground">
        Bu başvuru ekip tarafından iptal edilmiştir. Gerekirse üstteki &quot;Başvuruyu Yeniden
        Aç&quot; ile iptal öncesi aşamaya döndürebilirsiniz.
      </p>
    </section>
  );
}

function CancelledArt({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 200 140" fill="none" aria-hidden="true" className={className}>
      {/* Arka plan lekeleri */}
      <circle cx="40" cy="40" r="5" className="fill-destructive/20" />
      <circle cx="166" cy="34" r="4" className="fill-warning/40" />
      <circle cx="30" cy="104" r="3.5" className="fill-muted-foreground/25" />
      <circle cx="172" cy="104" r="5" className="fill-destructive/15" />
      <path
        d="M152 62l1.6 3.6 3.6 1.6-3.6 1.6-1.6 3.6-1.6-3.6-3.6-1.6 3.6-1.6z"
        className="fill-destructive/40"
      />
      {/* Arkadaki belge */}
      <rect
        x="62"
        y="22"
        width="62"
        height="80"
        rx="8"
        transform="rotate(-8 62 22)"
        className="fill-muted stroke-border-strong"
        strokeWidth="2"
      />
      {/* Öndeki belge */}
      <rect
        x="74"
        y="20"
        width="64"
        height="84"
        rx="8"
        className="fill-card stroke-border-strong"
        strokeWidth="2"
      />
      <rect x="86" y="36" width="34" height="5" rx="2.5" className="fill-muted-foreground/30" />
      <rect x="86" y="48" width="40" height="4" rx="2" className="fill-muted-foreground/20" />
      <rect x="86" y="58" width="30" height="4" rx="2" className="fill-muted-foreground/20" />
      <rect x="86" y="68" width="36" height="4" rx="2" className="fill-muted-foreground/20" />
      {/* Çarpı rozeti */}
      <circle
        cx="132"
        cy="96"
        r="22"
        className="fill-destructive-soft stroke-destructive"
        strokeWidth="3"
      />
      <path
        d="M124 88l16 16M140 88l-16 16"
        className="stroke-destructive"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}
