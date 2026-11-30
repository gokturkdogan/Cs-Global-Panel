import { cn } from "@/lib/utils";

/** Yerel, deterministik avatar tonları (harici avatar servisi yok). Metin kontrastı ≥ 4.5:1. */
const PALETTE = [
  "bg-primary-light text-primary-dark",
  "bg-processing-soft text-processing-strong",
  "bg-teal-soft text-[#0f6b62]",
  "bg-warning-soft text-warning-strong",
  "bg-success-soft text-success-strong",
  "bg-info-soft text-info-strong",
] as const;

/** Ad soyaddan en fazla iki baş harf (Türkçe büyük harf kuralı). */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = [parts[0], parts.length > 1 ? parts[parts.length - 1] : undefined]
    .filter((part): part is string => part !== undefined)
    .map((part) => part.charAt(0).toLocaleUpperCase("tr-TR"))
    .join("");
  return letters || "?";
}

function hueIndex(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % PALETTE.length;
}

/** Müşteri baş harfleri avatarı — dekoratif (ad her zaman yanında metin olarak gösterilir). */
export function InitialsAvatar({
  name,
  className,
}: {
  readonly name: string;
  readonly className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-[0.8125rem] font-semibold tracking-wide",
        PALETTE[hueIndex(name)],
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
