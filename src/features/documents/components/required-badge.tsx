import { CircleDashed, CircleDot } from "lucide-react";

import { Badge } from "@/components/ui/badge";

/** Zorunlu / İsteğe bağlı rozeti (metin + ikon + renk). */
export function RequiredBadge({ isRequired }: { readonly isRequired: boolean }) {
  return isRequired ? (
    <Badge variant="info">
      <CircleDot aria-hidden="true" />
      Zorunlu
    </Badge>
  ) : (
    <Badge variant="outline">
      <CircleDashed aria-hidden="true" />
      İsteğe bağlı
    </Badge>
  );
}
