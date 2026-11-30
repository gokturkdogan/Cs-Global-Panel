import { Logo } from "@/components/shared/logo";
import { company } from "@/config/company";

import { AccountMenu } from "./account-menu";
import { MobileNavigation } from "./mobile-navigation";

/** Üst bar: mobilde menü butonu + logo; her genişlikte sağda hesap menüsü. */
export function DashboardHeader({ username }: { readonly username: string }) {
  return (
    <header className="sticky top-0 z-(--z-header) flex h-16 items-center gap-2 border-b bg-card/95 px-3 sm:px-6 lg:bg-background/90 lg:px-10 lg:backdrop-blur-sm">
      <MobileNavigation username={username} />
      <Logo className="lg:hidden" />
      <p className="hidden text-sm text-muted-foreground lg:block">
        <span className="font-medium text-foreground">{company.productName}</span>
      </p>
      <div className="ml-auto">
        <AccountMenu username={username} />
      </div>
    </header>
  );
}
