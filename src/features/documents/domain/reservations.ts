import type { StaffDocumentKind } from "@/config/statuses";

/** D-195: Rezervasyonlar aşamasının belgeleri, adım sırasıyla (hepsi yüklenmeden ileri geçilmez). */
export const RESERVATION_DOCUMENT_KINDS = [
  "HOTEL_RESERVATION",
  "FLIGHT_RESERVATION",
  "TRAVEL_INSURANCE",
  "PETITION",
] as const satisfies readonly StaffDocumentKind[];

export type ReservationDocumentKind = (typeof RESERVATION_DOCUMENT_KINDS)[number];
