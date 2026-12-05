import { Phone } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Danışanı arama bloğu (D-177, D-184): büyük telefon simgesi, `tel:` bağlantılı numara ve talimat.
 * Vize Harcı ve Randevu Tarihi aşamaları ortak kullanır.
 */
export function CallPrompt({
  phoneE164,
  phoneDisplay,
  testId,
  aside,
  children,
}: {
  readonly phoneE164: string;
  readonly phoneDisplay: string;
  readonly testId: string;
  /** D-191: bloğun solunda gösterilecek ilgili bilgi (ör. randevu); dar ekranda üstte. */
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}) {
  const prompt = (
    <div className="grid justify-items-center gap-2 px-4 py-6 text-center">
      <span
        aria-hidden="true"
        className="inline-flex size-16 items-center justify-center rounded-full bg-primary-light text-primary"
      >
        <Phone className="size-8" />
      </span>
      <a
        href={`tel:${phoneE164}`}
        className="text-2xl font-semibold tracking-tight tabular-nums hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        data-testid={testId}
      >
        {phoneDisplay}
      </a>
      <p className="max-w-md text-sm text-muted-foreground">{children}</p>
    </div>
  );
  if (aside === undefined) return <div className="rounded-xl bg-muted/50">{prompt}</div>;
  return (
    <div className="grid gap-2 rounded-xl bg-muted/50 p-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-center sm:p-5">
      <div className="grid content-start gap-2 sm:border-r sm:pr-5">{aside}</div>
      {prompt}
    </div>
  );
}
