import { company } from "@/config/company";
import { cn } from "@/lib/utils";

type LogoProps = {
  /** Logonun altında "Vize Danışmanlık" açıklamasını gösterir. */
  withTagline?: boolean;
  /** `inverse`: lacivert yüzey üzerinde (sidebar). Metin logo kalır — yalnızca renk değişir. */
  variant?: "default" | "inverse";
  className?: string;
};

/**
 * Geçici metin logo (OD-15, BR-172): yalnızca "CS Global" metni, işaret/amblem YOK (gerçek logo gibi
 * sunulmaz). Gerçek kurumsal logo sağlandığında yalnızca bu bileşen değişir. Büyük harf görünümü CSS ile
 * verilir, böylece ekran okuyucular adı doğru okur.
 */
export function Logo({ withTagline = false, variant = "default", className }: LogoProps) {
  const inverse = variant === "inverse";
  return (
    <div className={cn("inline-flex flex-col leading-none", className)}>
      <span
        className={cn(
          "text-lg font-bold tracking-[0.04em] uppercase",
          inverse ? "text-ink-foreground" : "text-primary-dark",
        )}
      >
        {company.name}
      </span>
      {withTagline ? (
        <span
          className={cn(
            "mt-1 text-xs font-medium",
            inverse ? "text-ink-muted" : "text-subtle-foreground",
          )}
        >
          {company.tagline}
        </span>
      ) : null}
    </div>
  );
}
