import { ArrowUpRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { TONE, type Tone } from "@/components/ui/tone";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

type StatCardProps = {
  readonly label: string;
  readonly value: number;
  readonly description: string;
  readonly icon: LucideIcon;
  readonly tone: Tone;
  /** İlgili filtreli listeye bağlantı (isteğe bağlı; değer 0 ise gösterilmez) — tüm hücre tıklanabilir olur. */
  readonly href?: string;
};

/**
 * Sayaç hücresi (PHASE 13.2): statü tonunda ikon karosu + etiket, büyük tabular sayı, açıklama. Etiket `h2`
 * ve sayı hücrenin ilk paragrafıdır (yapı testlerle sabit). İkon dekoratif.
 */
export function StatCard({ label, value, description, icon: Icon, tone, href }: StatCardProps) {
  // D-213: boş sayaçta (0) liste bağlantısı gösterilmez — açılacak bir şey yok.
  const link = value > 0 ? href : undefined;
  return (
    <div className="group/stat relative grid content-start gap-3 bg-card p-5 transition-colors duration-(--duration-fast) has-[a:hover]:bg-[color-mix(in_oklch,var(--card),var(--primary)_3%)] sm:p-6">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex size-9 shrink-0 items-center justify-center rounded-xl",
            TONE[tone].tile,
          )}
        >
          <Icon className="size-[1.125rem]" />
        </span>
        <h2 className="text-sm font-medium text-muted-foreground">{label}</h2>
        {link ? (
          <ArrowUpRight
            aria-hidden="true"
            className="ml-auto size-4 text-subtle-foreground opacity-0 transition-[opacity,transform] duration-(--duration-base) group-hover/stat:translate-x-0.5 group-hover/stat:-translate-y-0.5 group-hover/stat:opacity-100"
          />
        ) : null}
      </div>
      <p className="text-[2rem] leading-none font-semibold tracking-tight text-foreground tabular-nums">
        {formatCount(value)}
      </p>
      <p className="text-xs text-subtle-foreground">{description}</p>
      {link ? (
        <Link
          prefetch={false}
          href={link}
          className="w-fit rounded-sm text-xs font-medium text-primary after:absolute after:inset-0 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label={`${label}: başvuruları listele`}
        >
          Listele
        </Link>
      ) : null}
    </div>
  );
}
