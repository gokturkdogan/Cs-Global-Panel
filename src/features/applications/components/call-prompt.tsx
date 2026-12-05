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
  children,
}: {
  readonly phoneE164: string;
  readonly phoneDisplay: string;
  readonly testId: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid justify-items-center gap-2 rounded-xl bg-muted/50 px-4 py-6 text-center">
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
}
