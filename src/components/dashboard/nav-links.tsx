"use client";

import { FolderKanban, History, LayoutDashboard, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { DASHBOARD_NAV_ITEMS, isNavItemActive, type DashboardNavKey } from "@/config/navigation";
import { cn } from "@/lib/utils";

const ICONS = {
  overview: LayoutDashboard,
  applications: FolderKanban,
  auditLogs: History,
} as const satisfies Record<DashboardNavKey, LucideIcon>;

type NavLinksProps = { readonly onNavigate?: () => void };

/**
 * Ana menü bağlantıları (lacivert yüzey). Aktif sayfa: açık zemin + sol vurgu çubuğu + `aria-current="page"`
 * (yalnızca renge dayanmaz — çubuk ve ağırlık da değişir).
 */
export function NavLinks({ onNavigate }: NavLinksProps) {
  const pathname = usePathname();
  return (
    <ul className="grid gap-1">
      {DASHBOARD_NAV_ITEMS.map((item) => {
        const Icon = ICONS[item.key];
        const active = isNavItemActive(item.href, pathname);
        return (
          <li key={item.key}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={cn(
                "group/nav relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-[background-color,color] duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-ink-accent focus-visible:outline-none lg:min-h-10",
                active
                  ? "bg-white/[0.1] text-ink-foreground"
                  : "text-ink-muted hover:bg-white/[0.06] hover:text-ink-foreground",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-1/2 left-0 h-5 w-1 -translate-y-1/2 rounded-r-full bg-ink-accent transition-opacity duration-(--duration-base)",
                  active ? "opacity-100" : "opacity-0",
                )}
              />
              <Icon
                aria-hidden="true"
                className={cn(
                  "size-[1.125rem] shrink-0 transition-colors",
                  active ? "text-ink-accent" : "text-ink-muted group-hover/nav:text-ink-foreground",
                )}
              />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
