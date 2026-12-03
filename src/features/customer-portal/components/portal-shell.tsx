import type { ReactNode } from "react";

import { Logo } from "@/components/shared/logo";
import { ToastProvider } from "@/components/shared/toast";
import { messages } from "@/lib/messages";

/**
 * Müşteri paneli iskeleti: yalnızca logo; personel menüsü, giriş/çıkış öğesi yok (DESIGN_SYSTEM §7).
 * PHASE 13.2: dar, okunaklı içerik sütunu (ara sayfa ve erişim hatası ekranları da aynı kabuğu kullanır).
 */
export function PortalShell({ children }: { readonly children: ReactNode }) {
  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col">
        <header className="border-b bg-card/95">
          <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
            <Logo withTagline />
          </div>
        </header>
        <main
          id="main-content"
          className="mx-auto w-full max-w-3xl flex-1 px-4 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-8"
        >
          {children}
        </main>
        <footer className="border-t">
          <p className="mx-auto flex w-full max-w-3xl items-center justify-center gap-1.5 px-4 py-5 text-center text-sm text-muted-foreground sm:px-6">
            {messages.portal.privateLink}
          </p>
        </footer>
      </div>
    </ToastProvider>
  );
}
