/**
 * Veri tablosu ortak görünümü (DESIGN_SYSTEM §6): sade başlık satırı, ince satır ayırıcı, hover,
 * tutarlı hücre boşluğu. Semantik `table`/`th scope`/`caption` çağıran bileşende kalır.
 */
export const table = {
  root: "w-full text-left text-sm",
  head: "border-b bg-muted/50 text-xs text-subtle-foreground",
  th: "px-4 py-2.5 font-medium whitespace-nowrap first:pl-5 last:pr-5",
  body: "divide-y",
  row: "transition-colors duration-(--duration-fast) hover:bg-muted/40",
  td: "px-4 py-3 align-middle first:pl-5 last:pr-5",
  /** İkincil satır metni (hizmet, e-posta vb.). */
  secondary: "text-xs text-subtle-foreground",
} as const;
