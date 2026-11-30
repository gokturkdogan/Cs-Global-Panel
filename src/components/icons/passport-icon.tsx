import type { SVGProps } from "react";

/**
 * Pasaport kitapçığı — ikon kütüphanesinde karşılığı olmayan alan ikonu (PHASE 13.2). Lucide ile aynı ızgara
 * (24), çizgi (1.75 — `svg.lucide` kuralıyla eşleşir), yuvarlak uç/köşe. Dekoratif: varsayılan `aria-hidden`.
 */
export function PassportIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <rect x="5" y="2.5" width="14" height="19" rx="2" />
      <circle cx="12" cy="10" r="3.25" />
      <path d="M8.75 10h6.5M12 6.75c-1 .9-1.5 2-1.5 3.25s.5 2.35 1.5 3.25M12 6.75c1 .9 1.5 2 1.5 3.25s-.5 2.35-1.5 3.25" />
      <path d="M9 17.5h6" />
    </svg>
  );
}
