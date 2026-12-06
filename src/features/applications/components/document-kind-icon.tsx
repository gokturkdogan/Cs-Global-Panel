import {
  BadgeCheck,
  BedDouble,
  ClipboardPen,
  FileSignature,
  Briefcase,
  Camera,
  FileText,
  GraduationCap,
  HandCoins,
  House,
  IdCard,
  KeyRound,
  Landmark,
  PawPrint,
  Plane,
  ShieldPlus,
  Stamp,
  Users,
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";

import { PassportIcon } from "@/components/icons/passport-icon";
import { cn } from "@/lib/utils";

import { documentKindOf, type DocumentKind } from "../domain/document-kind";

const ICONS = {
  passport: PassportIcon,
  visa: Stamp,
  identity: IdCard,
  residence: House,
  family: Users,
  employment: Briefcase,
  pension: HandCoins,
  property: KeyRound,
  pet: PawPrint,
  education: GraduationCap,
  bank: Landmark,
  insurance: ShieldPlus,
  travel: Plane,
  photo: Camera,
  confirmation: BadgeCheck,
  form: ClipboardPen,
  petition: FileSignature,
  hotel: BedDouble,
  generic: FileText,
} as const satisfies Record<DocumentKind, ComponentType<SVGProps<SVGSVGElement>>>;

/**
 * Evrak türü karosu (dekoratif). Statü ikonundan AYRIDIR: tür = "bu hangi belge", statü rozeti = "durumu ne".
 * Karo tonu statüyü değil yalnızca yüzeyi taşır (nötr mavi).
 */
export function DocumentKindIcon({
  title,
  className,
}: {
  readonly title: string;
  readonly className?: string;
}) {
  const Icon = ICONS[documentKindOf(title)];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary ring-1 ring-primary/10 ring-inset",
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}
