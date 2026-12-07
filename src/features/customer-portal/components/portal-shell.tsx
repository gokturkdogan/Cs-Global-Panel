import type { ReactNode } from "react";

import { Logo } from "@/components/shared/logo";
import { ToastProvider } from "@/components/shared/toast";
import { messages } from "@/lib/messages";

/**
 * Müşteri paneli iskeleti: yalnızca logo; personel menüsü, giriş/çıkış öğesi yok (DESIGN_SYSTEM §7).
 * D-220: masaüstünde geniş (iki sütunlu portal: içerik + sağda sabit süreç paneli); ara sayfa ve erişim
 * hatası ekranları kendi dar sütunlarını kendileri sınırlar.
 */
const CONTAINER = "mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8";

export function PortalShell({ children }: { readonly children: ReactNode }) {
  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col">
        <header className="border-b bg-card/95">
          <div className={`${CONTAINER} flex h-16 items-center justify-between gap-3`}>
            <Logo withTagline />
          </div>
        </header>
        <main
          id="main-content"
          className={`${CONTAINER} flex-1 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:py-8`}
        >
          {children}
        </main>
        <footer className="border-t">
          <p
            className={`${CONTAINER} flex items-center justify-center gap-1.5 py-5 text-center text-sm text-muted-foreground`}
          >
            {messages.portal.privateLink}
          </p>
        </footer>
      </div>
    </ToastProvider>
  );
}
