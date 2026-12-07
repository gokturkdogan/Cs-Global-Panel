import { FileDown } from "lucide-react";

import { findDocumentTemplate } from "@/config/service-catalog";
import { cn } from "@/lib/utils";

/**
 * Evrak için doldurulacak boş form varsa indirme bağlantısı (D-167). Statik dosya; kişisel veri içermez.
 * Düz `<a download>` (ön-getirme yok).
 */
export function TemplateLink({
  title,
  size,
  className,
}: {
  readonly title: string;
  readonly size: "compact" | "large";
  readonly className?: string;
}) {
  const template = findDocumentTemplate(title);
  if (template === null) return null;
  const large = size === "large";
  return (
    <a
      href={template.href}
      download=""
      className={cn(
        "inline-flex w-fit max-w-full items-center gap-2 rounded-lg border border-primary/30 bg-primary-light/60 font-medium text-primary-dark transition-colors duration-(--duration-fast) hover:border-primary/60 hover:bg-primary-light focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        large ? "min-h-11 px-4 text-base" : "min-h-8 px-2.5 text-[0.8125rem]",
        className,
      )}
      data-testid="document-template-link"
    >
      <FileDown aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 wrap-anywhere">{template.label}</span>
    </a>
  );
}
