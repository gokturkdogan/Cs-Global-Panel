import {
  PhoneCall,
  CalendarHeart,
  TicketsPlane,
  Presentation,
  CalendarCog,
  CalendarCheck,
  CalendarClock,
  Receipt,
  UserRoundPlus,
  ClipboardPen,
  Ban,
  BadgeCheck,
  CircleCheck,
  FileCheck2,
  FileClock,
  FilePen,
  FileSearch,
  FileUp,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import { TONE, type Tone } from "@/components/ui/tone";
import type { ApplicationStatus, DocumentStatus } from "@/config/statuses";
import { cn } from "@/lib/utils";

/**
 * Ortak görsel statü sistemi (PHASE 13.2 — DESIGN_SYSTEM §0.4). Her başvuru ve evrak statüsü tek bir
 * ikon + ton ile eşlenir; rozet, karo, liste, süreç göstergesi ve portal bu eşlemeyi paylaşır.
 * `satisfies Record<…>` her statünün eşlendiğini derleme zamanında zorunlu kılar.
 */
export const APPLICATION_STATUS_ICON = {
  AWAITING_DOCUMENTS: FileClock,
  UNDER_REVIEW: FileSearch,
  REVISION_REQUIRED: FilePen,
  DOCUMENTS_APPROVED: ShieldCheck,
  DS160: ClipboardPen,
  APPOINTMENT_ACCOUNT: UserRoundPlus,
  VISA_FEE: Receipt,
  APPOINTMENT_DATE: CalendarClock,
  APPOINTMENT_BOOKING: CalendarCheck,
  PREPARATION_PLANNING: CalendarCog,
  MOCK_INTERVIEW: Presentation,
  RESERVATIONS: TicketsPlane,
  APPOINTMENT_DAY: CalendarHeart,
  FOLLOW_UP: PhoneCall,
  COMPLETED: BadgeCheck,
  CANCELLED: Ban,
} as const satisfies Record<ApplicationStatus, LucideIcon>;

export const DOCUMENT_STATUS_ICON = {
  NOT_UPLOADED: FileUp,
  UPLOADED: FileCheck2,
  PENDING_REVIEW: FileSearch,
  APPROVED: CircleCheck,
  REVISION_REQUIRED: FilePen,
} as const satisfies Record<DocumentStatus, LucideIcon>;

/** Yuvarlak ikon karosu (dekoratif; yanında her zaman metin etiketi bulunur). */
export function StatusTile({
  icon: Icon,
  tone,
  className,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-full",
        TONE[tone].tile,
        className,
      )}
    >
      <Icon className="size-[1.125rem]" />
    </span>
  );
}
