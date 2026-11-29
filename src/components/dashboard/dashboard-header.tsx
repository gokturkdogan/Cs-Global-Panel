import { Logo } from "@/components/shared/logo";

import { AccountMenu } from "./account-menu";
import { MobileNavigation } from "./mobile-navigation";

/** Üst bar: mobilde menü butonu + logo; her genişlikte sağda hesap menüsü. */
export function DashboardHeader({ username }: { readonly username: string }) {
  return (
    <header className="sticky top-0 z-(--z-header) flex h-14 items-center gap-2 border-b bg-card px-3 sm:px-6 lg:border-transparent lg:bg-background lg:px-8">
      <MobileNavigation username={username} />
      <Logo className="lg:hidden" />
      <div className="ml-auto">
        <AccountMenu username={username} />
      </div>
    </header>
  );
}
