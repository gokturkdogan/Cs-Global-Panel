"use client";

import { FileText, History, LayoutDashboard, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { DASHBOARD_NAV_ITEMS, isNavItemActive, type DashboardNavKey } from "@/config/navigation";
import { cn } from "@/lib/utils";

const ICONS = {
  overview: LayoutDashboard,
  applications: FileText,
  auditLogs: History,
} as const satisfies Record<DashboardNavKey, LucideIcon>;

type NavLinksProps = { readonly onNavigate?: () => void };

/** Ana menü bağlantıları; aktif sayfa açık mavi zemin + `aria-current="page"`. */
export function NavLinks({ onNavigate }: NavLinksProps) {
  const pathname = usePathname();
  return (
    <ul className="grid gap-0.5">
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
                "group/nav flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none lg:min-h-10",
                active
                  ? "bg-primary-light text-primary-dark"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  "size-[1.125rem] shrink-0",
                  active
                    ? "text-primary"
                    : "text-subtle-foreground group-hover/nav:text-foreground",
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
