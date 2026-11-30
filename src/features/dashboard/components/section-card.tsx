import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Başlıklı panel bölümü (`section` + `h2`). PHASE 13.2: 16px köşe, yükseltilmiş kart, ok'lu bölüm bağlantısı. */
export function SectionCard({
  id,
  title,
  description,
  children,
  className,
  link,
  icon,
}: {
  readonly link?: { readonly href: string; readonly label: string };
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly className?: string;
  /** Başlık yanında dekoratif ikon karosu. */
  readonly icon?: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn("min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {icon}
          <div className="grid min-w-0 gap-0.5">
            <h2
              id={id}
              className="text-base leading-6 font-semibold tracking-tight text-foreground"
            >
              {title}
            </h2>
            {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
          </div>
        </div>
        {link ? (
          <Link
            prefetch={false}
            href={link.href}
            className="group/link inline-flex items-center gap-1 rounded-md text-sm font-medium text-primary hover:text-primary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            data-variant="section-link"
          >
            {link.label}
            <ArrowRight
              aria-hidden="true"
              className="size-4 transition-transform duration-(--duration-fast) group-hover/link:translate-x-0.5"
            />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}
