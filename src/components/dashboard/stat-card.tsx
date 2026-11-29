import { ArrowRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

type StatCardProps = {
  readonly label: string;
  readonly value: number;
  readonly description: string;
  readonly icon: LucideIcon;
  readonly iconClassName?: string;
  /** İlgili filtreli listeye bağlantı (isteğe bağlı). */
  readonly href?: string;
};

/** Sayaç kartı: etiket + sayı + açıklama metin olarak; ikon dekoratif. */
export function StatCard({
  label,
  value,
  description,
  icon: Icon,
  iconClassName,
  href,
}: StatCardProps) {
  return (
    <div className="relative rounded-xl border bg-card p-4 shadow-xs transition-colors duration-(--duration-fast) has-[a:hover]:border-border-strong sm:p-5">
      <div className="flex items-center gap-2">
        <Icon aria-hidden="true" className={cn("size-4 text-subtle-foreground", iconClassName)} />
        <h2 className="text-sm font-medium text-muted-foreground">{label}</h2>
      </div>
      <p className="mt-3 text-3xl leading-9 font-semibold tracking-tight text-foreground tabular-nums">
        {formatCount(value)}
      </p>
      <p className="mt-1 text-xs text-subtle-foreground">{description}</p>
      {href ? (
        <Link
          prefetch={false}
          href={href}
          className="mt-3 inline-flex items-center gap-1 rounded-sm text-xs font-medium text-primary after:absolute after:inset-0 after:rounded-xl hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label={`${label}: başvuruları listele`}
        >
          Listele
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      ) : null}
    </div>
  );
}
