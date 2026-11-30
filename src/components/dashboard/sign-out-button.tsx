import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { signOutAction } from "@/features/auth/actions";
import { cn } from "@/lib/utils";

/** Çıkış formu (Server Action; oturum sunucuda silinir). `inverse`: lacivert sidebar üzerinde. */
export function SignOutButton({
  className,
  variant = "default",
}: {
  className?: string;
  variant?: "default" | "inverse";
}) {
  return (
    <form action={signOutAction} className={className}>
      <Button
        type="submit"
        variant="outline"
        className={cn(
          "w-full justify-center",
          variant === "inverse" &&
            "border-ink-line bg-white/[0.06] text-ink-foreground shadow-none hover:bg-white/[0.12] focus-visible:ring-offset-ink",
        )}
      >
        <LogOut aria-hidden="true" />
        Çıkış Yap
      </Button>
    </form>
  );
}
