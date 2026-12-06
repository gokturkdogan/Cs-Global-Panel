import "server-only";

import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";

import type {
  DocumentFacts,
  WorkflowContext,
} from "@/features/applications/domain/application-status";
import type { Database } from "@/server/db/client";
import { RESERVATION_DOCUMENT_KINDS } from "@/features/documents/domain/reservations";
import {
  applicationDocumentFiles as files,
  applicationAppointmentAccounts as appointmentAccounts,
  applicationDocumentRequirements as requirements,
  applications,
  documentComments as comments,
  users,
} from "@/server/db/schema";

/**
 * Personel iş akışı okumaları (PHASE 09). Yalnızca veritabanı — PDF/storage çağrısı yok.
 * İki hesap aynı veriyi görür (OD-24).
 */

type Reader = Pick<Database, "select">;

export type StaffComment = {
  readonly id: string;
  readonly body: string;
  readonly author: string;
  readonly documentTitle: string | null;
  readonly createdAt: string;
};

export type WorkflowDetail = {
  readonly comments: readonly StaffComment[];
  readonly facts: readonly (DocumentFacts & {
    readonly requirementId: string;
    readonly title: string;
    readonly activeFileId: string | null;
  })[];
  /** Personel belgelerinden türeyen guard girdisi (D-168). */
  readonly context: WorkflowContext;
};

export async function getWorkflowDetail(
  db: Reader,
  applicationId: string,
): Promise<WorkflowDetail> {
  const reqRows = await db
    .select({
      id: requirements.id,
      title: requirements.title,
      isRequired: requirements.isRequired,
      status: requirements.status,
      providedBy: requirements.providedBy,
      staffKind: requirements.staffKind,
    })
    .from(requirements)
    .where(eq(requirements.applicationId, applicationId))
    .orderBy(asc(requirements.sortOrder), asc(requirements.createdAt), asc(requirements.id));
  const fileRows = await db
    .select({
      id: files.id,
      requirementId: files.requirementId,
      status: files.status,
    })
    .from(files)
    .where(
      and(
        eq(files.applicationId, applicationId),
        inArray(files.status, ["ACTIVE", "UPLOAD_PENDING", "VALIDATING"]),
      ),
    );
  const livePending = await db
    .select({ requirementId: files.requirementId })
    .from(files)
    .where(
      and(
        eq(files.applicationId, applicationId),
        inArray(files.status, ["UPLOAD_PENDING", "VALIDATING"]),
        gt(files.uploadExpiresAt, sql`now()`),
      ),
    );
  const pending = new Set(livePending.map((row) => row.requirementId));
  const activeByReq = new Map(
    fileRows.filter((f) => f.status === "ACTIVE").map((f) => [f.requirementId, f]),
  );
  const [app] = await db
    .select({
      visaFeeStatus: applications.visaFeeStatus,
      preferredAppointmentDates: applications.preferredAppointmentDates,
      appointmentAt: applications.appointmentAt,
      appointmentNotifiedAt: applications.appointmentNotifiedAt,
      mockInterviewAt: applications.mockInterviewAt,
      mockInterviewDoneAt: applications.mockInterviewDoneAt,
      reservationsNotifiedAt: applications.reservationsNotifiedAt,
      appointmentDayNotifiedAt: applications.appointmentDayNotifiedAt,
      followUpDoneAt: applications.followUpDoneAt,
    })
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);
  // Guard'lar yalnızca müşteri evraklarını değerlendirir; personel belgesi yalnızca `context`'e girer.
  const context: WorkflowContext = {
    ds160ConfirmationUploaded: reqRows.some(
      (req) => req.staffKind === "DS160_CONFIRMATION" && activeByReq.has(req.id),
    ),
    reservationDocumentsComplete: RESERVATION_DOCUMENT_KINDS.every((kind) =>
      reqRows.some((req) => req.staffKind === kind && activeByReq.has(req.id)),
    ),
    reservationsNotified: (app?.reservationsNotifiedAt ?? null) !== null,
    appointmentDayNotified: (app?.appointmentDayNotifiedAt ?? null) !== null,
    followUpDone: (app?.followUpDoneAt ?? null) !== null,
    visaFeePaid: app?.visaFeeStatus === "PAYMENT_COMPLETED",
    preferredDatesSaved: app?.preferredAppointmentDates?.length === 3,
    appointmentBooked: (app?.appointmentAt ?? null) !== null,
    customerNotified: (app?.appointmentNotifiedAt ?? null) !== null,
    mockInterviewSet: (app?.mockInterviewAt ?? null) !== null,
    mockInterviewDone: (app?.mockInterviewDoneAt ?? null) !== null,
    appointmentAccountSaved:
      (
        await db
          .select({ id: appointmentAccounts.applicationId })
          .from(appointmentAccounts)
          .where(eq(appointmentAccounts.applicationId, applicationId))
          .limit(1)
      ).length > 0,
  };
  const facts = reqRows
    .filter((req) => req.providedBy === "CUSTOMER")
    .map((req) => {
      const active = activeByReq.get(req.id);
      return {
        requirementId: req.id,
        title: req.title,
        isRequired: req.isRequired,
        status: req.status,
        hasActiveFile: active !== undefined,
        hasPendingUpload: pending.has(req.id),
        activeFileId: active?.id ?? null,
      };
    });
  const titleById = new Map(reqRows.map((req) => [req.id, req.title]));

  const commentRows = await db
    .select({
      id: comments.id,
      body: comments.body,
      author: users.username,
      requirementId: comments.requirementId,
      createdAt: comments.createdAt,
    })
    .from(comments)
    .leftJoin(users, eq(users.id, comments.authorUserId))
    .where(eq(comments.applicationId, applicationId))
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .limit(200);

  return {
    facts,
    context,
    comments: commentRows.map((row) => ({
      id: row.id,
      body: row.body,
      author: row.author ?? "Personel",
      documentTitle: row.requirementId ? (titleById.get(row.requirementId) ?? null) : null,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}
