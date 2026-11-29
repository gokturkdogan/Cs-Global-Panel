/**
 * Form alanlarının ortak görünümü (DESIGN_SYSTEM §4). Input, Textarea, Select tetikleyicisi ve tarih seçici
 * aynı yükseklik, kenar, odak ve hata durumunu paylaşır. Kenar `--input` (≥ 3:1, WCAG 1.4.11); odakta kenar
 * birincil renge döner ve yumuşak hale eklenir; hata `aria-invalid` ile.
 */
export const fieldBase =
  "w-full min-w-0 rounded-lg border border-input bg-card text-base text-foreground shadow-xs outline-none transition-[border-color,box-shadow,background-color] duration-(--duration-fast) placeholder:text-subtle-foreground hover:border-[color-mix(in_oklch,var(--input),var(--foreground)_30%)] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:border-border-strong disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive aria-invalid:hover:border-destructive aria-invalid:focus-visible:ring-destructive/20 md:text-sm";

/** Tek satırlı alan yüksekliği ve iç boşluğu (input, select, tarih). */
export const fieldControl = "h-10 px-3";
