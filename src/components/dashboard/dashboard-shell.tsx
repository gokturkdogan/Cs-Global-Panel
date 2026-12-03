import type { ReactNode } from "react";

import { DashboardHeader } from "./dashboard-header";
import { Sidebar } from "./sidebar";
import { ToastProvider } from "@/components/shared/toast";

/** Şirket paneli iskeleti — iki hesap için birebir aynı (OD-24). */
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
        <div className="flex min-h-dvh flex-col lg:pl-62">
          <DashboardHeader username={username} />
          <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
            <div className="mx-auto w-full max-w-[90rem] px-4 pt-5 pb-12 sm:px-6 lg:px-10 lg:pt-6">
              {children}
            </div>
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
