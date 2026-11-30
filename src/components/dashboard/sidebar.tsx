import { Logo } from "@/components/shared/logo";

import { NavLinks } from "./nav-links";
import { SignOutButton } from "./sign-out-button";
import { UserAvatar } from "./user-avatar";

type SidebarProps = { readonly username: string; readonly onNavigate?: () => void };

/**
 * Sidebar içeriği (PHASE 13.2): lacivert kabuk — marka işareti, gruplu menü, hesap alanı. Masaüstünde sabit
 * kolon, mobilde drawer içinde aynı içerik.
 */
export function SidebarContent({ username, onNavigate }: SidebarProps) {
  return (
    <div className="cs-ink-surface flex h-full flex-col">
      <div className="flex h-18 shrink-0 items-center px-5">
        <Logo withTagline variant="inverse" />
      </div>
      <nav aria-label="Ana menü" className="flex-1 overflow-y-auto px-3 pt-4 pb-3">
        <p className="mb-2 px-3 text-[0.6875rem] font-semibold tracking-[0.08em] text-ink-muted/80 uppercase">
          Çalışma alanı
        </p>
        <NavLinks onNavigate={onNavigate} />
      </nav>
      <div className="m-3 grid gap-3 rounded-2xl border border-ink-line bg-white/[0.04] p-3">
        <div className="flex min-w-0 items-center gap-3">
          <UserAvatar username={username} className="bg-ink-accent/20 text-ink-foreground" />
          <div className="min-w-0">
            <p className="text-xs text-ink-muted">Oturum açık</p>
            <p
              className="truncate text-sm font-medium text-ink-foreground"
              data-testid="sidebar-username"
            >
              {username}
            </p>
          </div>
        </div>
        <SignOutButton variant="inverse" />
      </div>
    </div>
  );
}

/** Masaüstü (≥1024px) sabit sidebar, 248px. */
export function Sidebar({ username }: { readonly username: string }) {
  return (
    <aside aria-label="Panel menüsü" className="fixed inset-y-0 left-0 z-30 hidden w-62 lg:block">
      <SidebarContent username={username} />
    </aside>
  );
}
