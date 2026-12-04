"use client";

import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { Dialog } from "radix-ui";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import { SidebarContent } from "./sidebar";

/**
 * Mobil/tablet (<1024px) menü drawer'ı: tetikleyici düğme artık ayrı bir header bar'da değil, sayfa
 * içeriğinin en üstünde normal akışta (D-173: header yok — içerik doğrudan başlar, yalnızca bu küçük
 * düğme önünde). Radix Dialog: odak kapanı, Escape ile kapanma, overlay tıklaması, arka plan kaydırma
 * kilidi ve kapanınca odağın menü butonuna dönmesi. Drawer hangi sayfada açıldıysa yalnızca o sayfada
 * açık kalır → sayfa değişince kendiliğinden kapanır.
 */
export function MobileNavigation({ username }: { readonly username: string }) {
  const pathname = usePathname();
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const close = () => setOpenedOn(null);

  return (
    <Dialog.Root open={open} onOpenChange={(next) => setOpenedOn(next ? pathname : null)}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon-lg" className="mb-3 lg:hidden" aria-label="Menüyü aç">
          <Menu aria-hidden="true" className="size-6" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-40 bg-ink/50 lg:hidden" />
        <Dialog.Content
          className="drawer-panel fixed inset-y-0 left-0 z-50 w-[min(18rem,85vw)] bg-ink shadow-lg focus:outline-none lg:hidden"
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">Menü</Dialog.Title>
          <SidebarContent username={username} onNavigate={close} />
          <Dialog.Close asChild>
            <Button
              variant="ghost"
              size="icon-lg"
              className="absolute top-3.5 right-2 text-ink-foreground hover:bg-white/10"
              aria-label="Menüyü kapat"
            >
              <X aria-hidden="true" className="size-5" />
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
