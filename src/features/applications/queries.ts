import "server-only";

import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";

import type {
  ApplicationStatus,
  DocumentStatus,
  StaffDocumentKind,
  VisaFeeStatus,
} from "@/config/statuses";
import { escapeLikePattern, normalizeSearchText } from "@/lib/search";
import type { Database } from "@/server/db/client";
import {
  applicationAccessTokens as tokens,
  applicationDocumentRequirements as snapshots,
  applications,
} from "@/server/db/schema";

import { formatPhoneForDisplay } from "./domain/phone";
import { asApplicationNumber, phoneDigitsQuery } from "./domain/search-text";
import type { ApplicationListFilters } from "./schemas";

/**
 * Başvuru okuma sorguları (PHASE 06). Yalnızca runtime rolü; çağıran sayfa/action `requireStaff()`
 * yapar. Silme talepli başvurular hiçbir sorguda görünmez (BR-153). DTO'larda token hash'i,
 * şifreli kopya, oluşturan kimliği veya arama metni yoktur; düz bağlantı burada hiç üretilmez
 * (yalnızca kullanıcı aksiyonuyla `service.ts`'te).
 */

type Reader = Pick<Database, "select">;

const visible = isNull(applications.deletionRequestedAt);
// Dış tablo açıkça nitelenir: Drizzle tek tablolu sorguda kolonları niteliksiz yazar ve alt sorguda
// "id" iç tabloya bağlanırdı (PHASE 06'da E2E ile yakalanan hata; integration testi ile korunur).
const activeTokenId = sql<
  string | null
>`(SELECT t.id FROM application_access_tokens t WHERE t.application_id = "applications"."id" AND t.revoked_at IS NULL)`;

// ---------------------------------------------------------------- Liste

export type ApplicationListItem = {
  readonly id: string;
  readonly applicationNumber: string;
  readonly customerName: string;
  readonly serviceName: string;
  readonly status: ApplicationStatus;
  /** D-183: Vize Harcı alt statüsü (yalnızca personel listesi). */
  readonly visaFeeStatus: VisaFeeStatus | null;
  readonly createdAt: string;
  /** Aktif bağlantının kimliği (gizli değildir; iptal/yenilemede eski onay kontrolü için). */
  readonly activeTokenId: string | null;
};

export type ApplicationList = {
  readonly items: readonly ApplicationListItem[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly pageCount: number;
};

export type ApplicationQuery = ApplicationListFilters & { readonly q: string };

function searchCondition(q: string): SQL | undefined {
  const query = q.trim();
  if (query === "") return undefined;
  const conditions: SQL[] = [];
  const number = asApplicationNumber(query);
  if (number !== null) conditions.push(eq(applications.applicationNumber, number));
  const normalized = normalizeSearchText(query);
  if (normalized !== "") {
    conditions.push(
      sql`${applications.searchText} LIKE ${`%${escapeLikePattern(normalized)}%`} ESCAPE '\\'`,
    );
  }
  const digits = phoneDigitsQuery(query);
  if (digits !== null) conditions.push(sql`${applications.searchText} LIKE ${`%${digits}%`}`);
  return or(...conditions);
}

/** Sunucu tarafı sayfalama; sıra `created_at DESC, application_number DESC` (belirleyici). */
export async function listApplications(
  db: Reader,
  query: ApplicationQuery,
): Promise<ApplicationList> {
  const conditions: (SQL | undefined)[] = [visible, searchCondition(query.q)];
  // D-214: birden çok statü (boş = tümü).
  if (query.status.length > 0) conditions.push(inArray(applications.status, [...query.status]));
  if (query.serviceKey !== "") conditions.push(eq(applications.serviceKey, query.serviceKey));
  // Oluşturulma aralığı: Europe/Istanbul takvim günleri, uçlar dahil (parametreli; `created_at` indeksli).
  if (query.createdFrom) {
    conditions.push(
      sql`${applications.createdAt} >= (${query.createdFrom}::date)::timestamp AT TIME ZONE 'Europe/Istanbul'`,
    );
  }
  if (query.createdTo) {
    conditions.push(
      sql`${applications.createdAt} < (${query.createdTo}::date + 1)::timestamp AT TIME ZONE 'Europe/Istanbul'`,
    );
  }
  const where = and(...conditions);

  const [counted] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(applications)
    .where(where);
  const total = counted?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / query.pageSize));
  const page = Math.min(query.page, pageCount);

  const rows = await db
    .select({
      id: applications.id,
      applicationNumber: applications.applicationNumber,
      firstName: applications.customerFirstName,
      lastName: applications.customerLastName,
      serviceName: applications.serviceNameSnapshot,
      status: applications.status,
      visaFeeStatus: applications.visaFeeStatus,
      createdAt: applications.createdAt,
      activeTokenId,
    })
    .from(applications)
    .where(where)
    .orderBy(desc(applications.createdAt), desc(applications.applicationNumber))
    .limit(query.pageSize)
    .offset((page - 1) * query.pageSize);

  return {
    items: rows.map((row) => ({
      id: row.id,
      applicationNumber: row.applicationNumber,
      customerName: `${row.firstName} ${row.lastName}`,
      serviceName: row.serviceName,
      status: row.status,
      visaFeeStatus: row.status === "VISA_FEE" ? row.visaFeeStatus : null,
      createdAt: row.createdAt.toISOString(),
      activeTokenId: row.activeTokenId,
    })),
    total,
    page,
    pageSize: query.pageSize,
    pageCount,
  };
}

// ---------------------------------------------------------------- Detay

export type ApplicationDetail = {
  readonly id: string;
  readonly applicationNumber: string;
  readonly status: ApplicationStatus;
  readonly serviceName: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly phoneE164: string;
  readonly phoneDisplay: string;
  readonly email: string;
  /** D-177: Vize Harcı alt statüsü (yalnızca personel arayüzü). */
  readonly visaFeeStatus: VisaFeeStatus | null;
  /** D-184: danışandan alınan 3 uygun randevu tarihi (`yyyy-mm-dd`). */
  readonly preferredAppointmentDates: readonly string[] | null;
  /** D-185: alınan randevu (ISO UTC) ve konsolosluk. */
  readonly appointmentAt: string | null;
  readonly appointmentConsulate: string | null;
  /** D-187: müşteri randevu hakkında bilgilendirildi mi. */
  readonly appointmentNotified: boolean;
  /** D-189: mülakat provası zamanı (ISO UTC). */
  readonly mockInterviewAt: string | null;
  /** D-192: prova yapıldı mı. */
  readonly mockInterviewDone: boolean;
  /** D-195: müşteri rezervasyon belgeleri hakkında bilgilendirildi mi. */
  readonly reservationsNotified: boolean;
  /** D-199: müşteri randevu günü belge listesi hakkında bilgilendirildi mi. */
  readonly appointmentDayNotified: boolean;
  /** D-201: randevu sonrası danışanla görüşüldü mü. */
  readonly followUpDone: boolean;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly activeLink: { readonly tokenId: string; readonly createdAt: string } | null;
  readonly lastRevokedAt: string | null;
  readonly requirements: readonly {
    readonly id: string;
    readonly title: string;
    readonly description: string | null;
    readonly instructions: string | null;
    readonly isRequired: boolean;
    readonly status: DocumentStatus;
    /** Optimistic lock — dosya yüklemesinde `expectedVersion` (BR-90). */
    readonly version: number;
  }[];
  /** D-168: personelin yüklediği belgeler (ör. DS-160 onay belgesi); `requirements`'a girmez. */
  readonly staffDocuments: readonly {
    readonly id: string;
    readonly kind: StaffDocumentKind;
    readonly title: string;
    readonly status: DocumentStatus;
    readonly version: number;
  }[];
};

export async function getApplicationDetail(
  db: Reader,
  applicationId: string,
): Promise<ApplicationDetail | null> {
  const [row] = await db
    .select({
      id: applications.id,
      applicationNumber: applications.applicationNumber,
      status: applications.status,
      serviceName: applications.serviceNameSnapshot,
      firstName: applications.customerFirstName,
      lastName: applications.customerLastName,
      phoneE164: applications.customerPhoneE164,
      email: applications.customerEmail,
      visaFeeStatus: applications.visaFeeStatus,
      preferredAppointmentDates: applications.preferredAppointmentDates,
      appointmentAt: applications.appointmentAt,
      appointmentConsulate: applications.appointmentConsulate,
      appointmentNotifiedAt: applications.appointmentNotifiedAt,
      mockInterviewAt: applications.mockInterviewAt,
      mockInterviewDoneAt: applications.mockInterviewDoneAt,
      reservationsNotifiedAt: applications.reservationsNotifiedAt,
      appointmentDayNotifiedAt: applications.appointmentDayNotifiedAt,
      followUpDoneAt: applications.followUpDoneAt,
      version: applications.version,
      createdAt: applications.createdAt,
      updatedAt: applications.updatedAt,
    })
    .from(applications)
    .where(and(eq(applications.id, applicationId), visible))
    .limit(1);
  if (row === undefined) return null;

  const [tokenRows, requirementRows] = [
    await db
      .select({ id: tokens.id, createdAt: tokens.createdAt, revokedAt: tokens.revokedAt })
      .from(tokens)
      .where(eq(tokens.applicationId, applicationId))
      .orderBy(desc(tokens.createdAt)),
    await db
      .select({
        id: snapshots.id,
        title: snapshots.title,
        description: snapshots.description,
        instructions: snapshots.instructions,
        isRequired: snapshots.isRequired,
        status: snapshots.status,
        version: snapshots.version,
        providedBy: snapshots.providedBy,
        staffKind: snapshots.staffKind,
      })
      .from(snapshots)
      .where(eq(snapshots.applicationId, applicationId))
      .orderBy(asc(snapshots.sortOrder), asc(snapshots.createdAt), asc(snapshots.id)),
  ];

  const active = tokenRows.find((token) => token.revokedAt === null);
  const lastRevoked = tokenRows.find((token) => token.revokedAt !== null);
  return {
    ...row,
    phoneDisplay: formatPhoneForDisplay(row.phoneE164),
    appointmentAt: row.appointmentAt?.toISOString() ?? null,
    appointmentNotified: row.appointmentNotifiedAt !== null,
    mockInterviewAt: row.mockInterviewAt?.toISOString() ?? null,
    mockInterviewDone: row.mockInterviewDoneAt !== null,
    reservationsNotified: row.reservationsNotifiedAt !== null,
    appointmentDayNotified: row.appointmentDayNotifiedAt !== null,
    followUpDone: row.followUpDoneAt !== null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    activeLink: active ? { tokenId: active.id, createdAt: active.createdAt.toISOString() } : null,
    lastRevokedAt: lastRevoked?.revokedAt?.toISOString() ?? null,
    requirements: requirementRows
      .filter((item) => item.providedBy === "CUSTOMER")
      .map((item) => ({
        id: item.id,
        title: item.title,
        description: item.description,
        instructions: item.instructions,
        isRequired: item.isRequired,
        status: item.status,
        version: item.version,
      })),
    staffDocuments: requirementRows
      .flatMap((item) =>
        item.providedBy === "STAFF" && item.staffKind !== null
          ? [{ ...item, kind: item.staffKind }]
          : [],
      )
      .map((item) => ({
        id: item.id,
        kind: item.kind,
        title: item.title,
        status: item.status,
        version: item.version,
      })),
  };
}
