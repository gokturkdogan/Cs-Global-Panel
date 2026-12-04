import type { ReactNode } from "react";

import { MobileNavigation } from "./mobile-navigation";
import { Sidebar } from "./sidebar";
import { ToastProvider } from "@/components/shared/toast";

/**
 * Şirket paneli iskeleti — iki hesap için birebir aynı (OD-24). Üst bar/konum yolu yok (D-173): içerik
 * doğrudan başlar; mobilde (<1024px) menü düğmesi sayfa içeriğinin en üstünde normal akışta durur.
 */
export function DashboardShell({
  username,
  children,
}: {
  readonly username: string;
  readonly children: ReactNode;
}) {
  return (
    <ToastProvider>
      <div className="min-h-dvh">
        <a
          href="#main-content"
          className="sr-only z-50 rounded-lg bg-card text-sm font-medium focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:px-4 focus:py-2 focus:ring-2 focus:ring-ring"
        >
          İçeriğe geç
        </a>
        <Sidebar username={username} />
        <main id="main-content" tabIndex={-1} className="min-h-dvh focus:outline-none lg:pl-62">
          <div className="mx-auto w-full max-w-[90rem] px-4 pt-5 pb-12 sm:px-6 lg:px-10 lg:pt-6">
            <MobileNavigation username={username} />
            {children}
          </div>
        </main>
      </div>
    </ToastProvider>
  );
}
