import { describe, expect, it } from "vitest";

import { APPLICATION_STATUSES, DOCUMENT_STATUSES, type ApplicationStatus } from "@/config/statuses";
import {
  approveDocumentsBlockers,
  fixedTarget,
  requestRevisionBlockers,
  staffActions,
  transitionBlockers,
  submissionBlockers,
  submissionTransition,
  TRANSITIONS,
  type DocumentFacts,
  type WorkflowTransition,
} from "@/features/applications/domain/application-status";
import {
  canRemoveFile,
  documentStatusAfterRemoval,
  reviewTarget,
} from "@/features/documents/domain/document-status";
import {
  commentSchema,
  reviewSchema,
  preferredDatesSchema,
  transitionSchema,
  visaFeeStatusSchema,
} from "@/features/workflow/schemas";

/** STATE_TRANSITIONS §1.2 — beklenen matris (kaynak dokümandan bağımsız olarak burada yazılı). */
const EXPECTED: Record<WorkflowTransition, { from: ApplicationStatus[]; to: string }> = {
  SUBMIT: { from: ["AWAITING_DOCUMENTS"], to: "UNDER_REVIEW" },
  RESUBMIT: { from: ["REVISION_REQUIRED"], to: "UNDER_REVIEW" },
  REQUEST_REVISION: { from: ["UNDER_REVIEW"], to: "REVISION_REQUIRED" },
  APPROVE_DOCUMENTS: { from: ["UNDER_REVIEW"], to: "DS160" },
  CANCEL: {
    from: [
      "AWAITING_DOCUMENTS",
      "UNDER_REVIEW",
      "REVISION_REQUIRED",
      "DOCUMENTS_APPROVED",
      "DS160",
      "APPOINTMENT_ACCOUNT",
      "VISA_FEE",
      "APPOINTMENT_DATE",
      "APPOINTMENT_BOOKING",
      "PREPARATION_PLANNING",
      "MOCK_INTERVIEW",
      "RESERVATIONS",
      "APPOINTMENT_DAY",
      "FOLLOW_UP",
    ],
    to: "CANCELLED",
  },
  REOPEN_CANCELLED: { from: ["CANCELLED"], to: "PREVIOUS" },
  REVERT_TO_REVIEW: { from: ["DOCUMENTS_APPROVED", "DS160"], to: "UNDER_REVIEW" },
  REVERT_FOR_REVISION: {
    from: ["DOCUMENTS_APPROVED", "DS160"],
    to: "REVISION_REQUIRED",
  },
  COMPLETE_DS160: { from: ["DS160"], to: "APPOINTMENT_ACCOUNT" },
  COMPLETE_APPOINTMENT_ACCOUNT: { from: ["APPOINTMENT_ACCOUNT"], to: "VISA_FEE" },
  REVERT_TO_DS160: { from: ["APPOINTMENT_ACCOUNT"], to: "DS160" },
  COMPLETE_VISA_FEE: { from: ["VISA_FEE"], to: "APPOINTMENT_DATE" },
  REVERT_TO_APPOINTMENT_ACCOUNT: { from: ["VISA_FEE"], to: "APPOINTMENT_ACCOUNT" },
  COMPLETE_APPOINTMENT_DATE: { from: ["APPOINTMENT_DATE"], to: "APPOINTMENT_BOOKING" },
  REVERT_TO_VISA_FEE: { from: ["APPOINTMENT_DATE"], to: "VISA_FEE" },
  REVERT_TO_APPOINTMENT_DATE: { from: ["APPOINTMENT_BOOKING"], to: "APPOINTMENT_DATE" },
  COMPLETE_APPOINTMENT_BOOKING: { from: ["APPOINTMENT_BOOKING"], to: "PREPARATION_PLANNING" },
  REVERT_TO_APPOINTMENT_BOOKING: { from: ["PREPARATION_PLANNING"], to: "APPOINTMENT_BOOKING" },
  COMPLETE_PREPARATION_PLANNING: { from: ["PREPARATION_PLANNING"], to: "MOCK_INTERVIEW" },
  REVERT_TO_PREPARATION_PLANNING: { from: ["MOCK_INTERVIEW"], to: "PREPARATION_PLANNING" },
  COMPLETE_MOCK_INTERVIEW: { from: ["MOCK_INTERVIEW"], to: "RESERVATIONS" },
  REVERT_TO_MOCK_INTERVIEW: { from: ["RESERVATIONS"], to: "MOCK_INTERVIEW" },
  COMPLETE_RESERVATIONS: { from: ["RESERVATIONS"], to: "APPOINTMENT_DAY" },
  REVERT_TO_RESERVATIONS: { from: ["APPOINTMENT_DAY"], to: "RESERVATIONS" },
  COMPLETE_APPOINTMENT_DAY: { from: ["APPOINTMENT_DAY"], to: "FOLLOW_UP" },
  REVERT_TO_APPOINTMENT_DAY: { from: ["FOLLOW_UP"], to: "APPOINTMENT_DAY" },
  COMPLETE_FOLLOW_UP: { from: ["FOLLOW_UP"], to: "COMPLETED" },
  REOPEN_COMPLETED: { from: ["COMPLETED"], to: "FOLLOW_UP" },
};

const doc = (overrides: Partial<DocumentFacts> = {}): DocumentFacts => ({
  isRequired: true,
  status: "UPLOADED",
  hasActiveFile: true,
  hasPendingUpload: false,
  ...overrides,
});

describe("başvuru geçiş matrisi (T1–T12) — her statü × her aksiyon", () => {
  it.each(Object.keys(EXPECTED) as WorkflowTransition[])("%s", (code) => {
    expect([...TRANSITIONS[code].from].sort()).toEqual([...EXPECTED[code].from].sort());
    expect(TRANSITIONS[code].to).toBe(EXPECTED[code].to);
    expect(TRANSITIONS[code].customer).toBe(code === "SUBMIT" || code === "RESUBMIT");
  });

  it.each(APPLICATION_STATUSES)("%s: yalnızca matristeki aksiyonlar sunulur", (status) => {
    const offered = staffActions(status, [doc()])
      .map((a) => a.code)
      .sort();
    const expected = (Object.keys(EXPECTED) as WorkflowTransition[])
      .filter((code) => EXPECTED[code].from.includes(status))
      .sort();
    expect(offered).toEqual(expected);
  });

  it("T8 hedefi sabit değildir (geçmişten); diğerleri sabittir", () => {
    expect(fixedTarget("REOPEN_CANCELLED")).toBeNull();
    expect(fixedTarget("COMPLETE_DS160")).toBe("APPOINTMENT_ACCOUNT");
  });

  it("gönderim aksiyonu statüye göre", () => {
    expect(submissionTransition("AWAITING_DOCUMENTS")).toBe("SUBMIT");
    expect(submissionTransition("REVISION_REQUIRED")).toBe("RESUBMIT");
    for (const status of [
      "UNDER_REVIEW",
      "DOCUMENTS_APPROVED",
      "COMPLETED",
      "CANCELLED",
    ] as const) {
      expect(submissionTransition(status)).toBeNull();
    }
  });
});

describe("BR-50 / BR-59 / BR-60 guard'ları", () => {
  it("BR-50: zorunlu eksik, devam eden yükleme, düzeltme bekleyen evrak engeller; isteğe bağlı eksik engellemez", () => {
    expect(
      submissionBlockers("AWAITING_DOCUMENTS", [
        doc(),
        doc({ isRequired: false, status: "NOT_UPLOADED", hasActiveFile: false }),
      ]),
    ).toEqual([]);
    expect(
      submissionBlockers("AWAITING_DOCUMENTS", [
        doc({ status: "NOT_UPLOADED", hasActiveFile: false }),
      ]),
    ).toEqual(["MISSING_REQUIRED"]);
    expect(submissionBlockers("AWAITING_DOCUMENTS", [doc({ hasPendingUpload: true })])).toEqual([
      "UPLOAD_IN_PROGRESS",
    ]);
    expect(submissionBlockers("REVISION_REQUIRED", [doc({ status: "REVISION_REQUIRED" })])).toEqual(
      ["REVISION_PENDING"],
    );
    expect(submissionBlockers("UNDER_REVIEW", [doc()])).toEqual(["WRONG_STATUS"]);
    // Zorunlu evrakı olmayan hizmet: BR-50 koşulları boş kümede sağlanır.
    expect(submissionBlockers("AWAITING_DOCUMENTS", [])).toEqual([]);
    // Aktif dosyası olmayan "UPLOADED" (tutarsız veri) zorunlu ise sayılmaz.
    expect(submissionBlockers("AWAITING_DOCUMENTS", [doc({ hasActiveFile: false })])).toEqual([
      "MISSING_REQUIRED",
    ]);
  });

  it("BR-59: inceleme bekleyen kalmamalı ve ≥1 düzeltme olmalı", () => {
    expect(
      requestRevisionBlockers([doc({ status: "APPROVED" }), doc({ status: "REVISION_REQUIRED" })]),
    ).toEqual([]);
    expect(
      requestRevisionBlockers([
        doc({ status: "PENDING_REVIEW" }),
        doc({ status: "REVISION_REQUIRED" }),
      ]),
    ).toEqual(["PENDING_REVIEW"]);
    expect(requestRevisionBlockers([doc({ status: "APPROVED" })])).toEqual(["NO_REVISION"]);
  });

  it("BR-60: tüm zorunlular ve aktif dosyalı isteğe bağlılar onaylı olmalı", () => {
    expect(
      approveDocumentsBlockers([
        doc({ status: "APPROVED" }),
        doc({ isRequired: false, status: "NOT_UPLOADED", hasActiveFile: false }),
      ]),
    ).toEqual([]);
    expect(
      approveDocumentsBlockers([
        doc({ status: "APPROVED" }),
        doc({ isRequired: false, status: "PENDING_REVIEW" }),
      ]),
    ).toEqual(["PENDING_REVIEW", "NOT_ALL_APPROVED"]);
    expect(approveDocumentsBlockers([doc({ status: "REVISION_REQUIRED" })])).toEqual([
      "REVISION_PENDING",
      "NOT_ALL_APPROVED",
    ]);
    expect(approveDocumentsBlockers([doc({ status: "APPROVED", hasActiveFile: false })])).toEqual([
      "NOT_ALL_APPROVED",
    ]);
  });
});

describe("evrak kararı (D4–D6) ve kaldırma (D2/D8) matrisleri", () => {
  it.each(APPLICATION_STATUSES.flatMap((a) => DOCUMENT_STATUSES.map((d) => [a, d] as const)))(
    "%s / %s",
    (app, document) => {
      const underReview = app === "UNDER_REVIEW";
      expect(reviewTarget(app, document, "APPROVED")).toBe(
        underReview && (document === "PENDING_REVIEW" || document === "REVISION_REQUIRED")
          ? "APPROVED"
          : null,
      );
      expect(reviewTarget(app, document, "REVISION_REQUIRED")).toBe(
        underReview && (document === "PENDING_REVIEW" || document === "APPROVED")
          ? "REVISION_REQUIRED"
          : null,
      );
      const removable =
        (app === "AWAITING_DOCUMENTS" && document === "UPLOADED") ||
        (app === "REVISION_REQUIRED" &&
          (document === "UPLOADED" || document === "REVISION_REQUIRED"));
      expect(canRemoveFile("CUSTOMER", app, document, "CUSTOMER")).toBe(removable);
      expect(canRemoveFile("STAFF", app, document, "CUSTOMER")).toBe(removable);
      // D-174/D-185: personel belgesi — yalnızca personel + yalnızca türünün aşamasında.
      expect(canRemoveFile("STAFF", app, document, "DS160_CONFIRMATION")).toBe(
        app === "DS160" && document === "UPLOADED",
      );
      expect(canRemoveFile("STAFF", app, document, "APPOINTMENT_CONFIRMATION")).toBe(
        app === "APPOINTMENT_BOOKING" && document === "UPLOADED",
      );
      expect(canRemoveFile("CUSTOMER", app, document, "DS160_CONFIRMATION")).toBe(false);
      expect(canRemoveFile("CUSTOMER", app, document, "APPOINTMENT_CONFIRMATION")).toBe(false);
    },
  );

  it("kaldırma sonrası statü", () => {
    expect(documentStatusAfterRemoval("UPLOADED", true)).toBe("NOT_UPLOADED");
    expect(documentStatusAfterRemoval("REVISION_REQUIRED", true)).toBe("REVISION_REQUIRED");
    expect(documentStatusAfterRemoval("REVISION_REQUIRED", false)).toBe("NOT_UPLOADED");
  });
});

describe("iş akışı girdileri (Zod .strict — mass assignment yok)", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  it("D-184: uygun randevu tarihleri — 3 farklı, gerçek, bugünden önce olmayan gün", () => {
    const base = { applicationId: id, expectedVersion: 1 };
    const future = (days: number) => {
      const date = new Date(Date.now() + days * 86_400_000);
      return date.toISOString().slice(0, 10);
    };
    const ok = [future(3), future(5), future(9)] as const;
    expect(preferredDatesSchema.safeParse({ ...base, dates: ok }).success).toBe(true);
    expect(preferredDatesSchema.safeParse({ ...base, dates: [ok[0], ok[0], ok[2]] }).success).toBe(
      false,
    );
    expect(
      preferredDatesSchema.safeParse({ ...base, dates: ["2020-01-01", ok[1], ok[2]] }).success,
    ).toBe(false);
    expect(
      preferredDatesSchema.safeParse({ ...base, dates: ["2031-02-30", ok[1], ok[2]] }).success,
    ).toBe(false);
    expect(preferredDatesSchema.safeParse({ ...base, dates: [ok[0], ok[1]] }).success).toBe(false);
    expect(
      preferredDatesSchema.safeParse({ ...base, dates: ok, status: "COMPLETED" }).success,
    ).toBe(false);
  });

  it("D-177: vize harcı alt statüsü yalnızca tanımlı değerler; statü/aktör alanı reddedilir", () => {
    const base = { applicationId: id, expectedVersion: 1 };
    expect(
      visaFeeStatusSchema.safeParse({ ...base, visaFeeStatus: "PAYMENT_COMPLETED" }).success,
    ).toBe(true);
    expect(visaFeeStatusSchema.safeParse({ ...base, visaFeeStatus: "PAID" }).success).toBe(false);
    expect(
      visaFeeStatusSchema.safeParse({
        ...base,
        visaFeeStatus: "PAYMENT_COMPLETED",
        status: "APPOINTMENT_DATE",
      }).success,
    ).toBe(false);
  });
  it("hedef statü, aktör veya bilinmeyen alan reddedilir", () => {
    expect(
      transitionSchema.safeParse({
        applicationId: id,
        expectedVersion: 1,
        code: "COMPLETE_DS160",
        toStatus: "COMPLETED",
      }).success,
    ).toBe(false);
    expect(
      transitionSchema.safeParse({ applicationId: id, expectedVersion: 1, code: "SUBMIT" }).success,
    ).toBe(false);
    expect(
      reviewSchema.safeParse({
        decision: "APPROVED",
        requirementId: id,
        fileId: id,
        expectedVersion: 1,
        reviewedByUserId: "x",
      }).success,
    ).toBe(false);
  });

  it("düzeltme açıklaması 10–1000, boşluk/kontrol karakteri reddi", () => {
    const base = {
      decision: "REVISION_REQUIRED",
      requirementId: id,
      fileId: id,
      expectedVersion: 1,
    };
    expect(reviewSchema.safeParse({ ...base, customerMessage: "   kısa    " }).success).toBe(false);
    expect(
      reviewSchema.safeParse({ ...base, customerMessage: "Okunaklı değil\u0007 lütfen" }).success,
    ).toBe(false);
    const ok = reviewSchema.safeParse({
      ...base,
      customerMessage: "  Sayfa okunaklı değil.\r\nYeniden yükleyiniz.  ",
    });
    expect(ok.success && ok.data.decision === "REVISION_REQUIRED" && ok.data.customerMessage).toBe(
      "Sayfa okunaklı değil.\nYeniden yükleyiniz.",
    );
  });

  it("yorum: boş/yalnızca boşluk reddedilir; HTML düz metin olarak kalır", () => {
    expect(
      commentSchema.safeParse({ applicationId: id, body: "   ", idempotencyKey: id }).success,
    ).toBe(false);
    const parsed = commentSchema.safeParse({
      applicationId: id,
      body: "<script>alert(1)</script>",
      idempotencyKey: id,
    });
    expect(parsed.success && parsed.data.body).toBe("<script>alert(1)</script>");
    // İşlem anahtarı zorunlu ve UUID (D-113).
    expect(commentSchema.safeParse({ applicationId: id, body: "metin" }).success).toBe(false);
    expect(
      commentSchema.safeParse({ applicationId: id, body: "metin", idempotencyKey: "x" }).success,
    ).toBe(false);
  });
});

describe("depolama regresyonu (statik)", () => {
  it("iş akışı modülleri storage adapter'ı, AWS SDK'yi veya dosya akışı fonksiyonlarını içe aktarmaz (B2 çağrısı imkânsız)", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(path);
      }
    };
    walk("src/features/workflow");
    files.push(
      "src/features/applications/domain/application-status.ts",
      "src/features/documents/domain/document-status.ts",
    );
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(
        /@\/server\/storage|@aws-sdk|openDocumentFile|uploadDocumentFile|getStorage\(/,
      );
    }
  });
});

describe("DS-160 → Randevu Hesabı → Vize Harcı (OD-36, OD-37)", () => {
  const approved = [doc({ status: "APPROVED" })];

  it("onay belgesi yoksa geçilemez; yüklüyse geçilir", () => {
    expect(transitionBlockers("COMPLETE_DS160", "DS160", approved)).toEqual([
      "DS160_CONFIRMATION_MISSING",
    ]);
    expect(
      transitionBlockers("COMPLETE_DS160", "DS160", approved, {
        ds160ConfirmationUploaded: true,
        visaFeePaid: false,
        appointmentAccountSaved: false,
        preferredDatesSaved: false,
        appointmentBooked: false,
        customerNotified: false,
        mockInterviewSet: false,
        mockInterviewDone: false,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual([]);
    expect(
      transitionBlockers("COMPLETE_DS160", "UNDER_REVIEW", approved, {
        ds160ConfirmationUploaded: true,
        visaFeePaid: false,
        appointmentAccountSaved: false,
        preferredDatesSaved: false,
        appointmentBooked: false,
        customerNotified: false,
        mockInterviewSet: false,
        mockInterviewDone: false,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual(["WRONG_STATUS"]);
  });

  it("DS-160'ta personel aksiyonları: Randevu, yeniden inceleme, düzeltme iste, iptal", () => {
    const codes = staffActions("DS160", approved, {
      ds160ConfirmationUploaded: true,
      visaFeePaid: false,
      appointmentAccountSaved: false,
      preferredDatesSaved: false,
      appointmentBooked: false,
      customerNotified: false,
      mockInterviewSet: false,
      mockInterviewDone: false,
      reservationDocumentsComplete: false,
      reservationsNotified: false,
      appointmentDayNotified: false,
      followUpDone: false,
    }).map((action) => [action.code, action.enabled]);
    expect(Object.fromEntries(codes)).toEqual({
      COMPLETE_DS160: true,
      REVERT_TO_REVIEW: true,
      REVERT_FOR_REVISION: true,
      CANCEL: true,
    });
  });

  it("Randevu Hesabı → Vize Harcı (OD-37) yalnızca randevu hesabı bilgileri kayıtlıysa (D-180)", () => {
    expect(
      transitionBlockers("COMPLETE_APPOINTMENT_ACCOUNT", "APPOINTMENT_ACCOUNT", approved, {
        ds160ConfirmationUploaded: true,
        visaFeePaid: false,
        appointmentAccountSaved: true,
        preferredDatesSaved: false,
        appointmentBooked: false,
        customerNotified: false,
        mockInterviewSet: false,
        mockInterviewDone: false,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual([]);
    expect(
      staffActions("APPOINTMENT_ACCOUNT", approved).map((action) => [action.code, action.enabled]),
    ).toEqual([
      ["CANCEL", true],
      ["COMPLETE_APPOINTMENT_ACCOUNT", false],
      ["REVERT_TO_DS160", true],
    ]);
    expect(
      staffActions("VISA_FEE", approved).map((action) => [action.code, action.enabled]),
    ).toEqual([
      ["CANCEL", true],
      ["COMPLETE_VISA_FEE", false],
      ["REVERT_TO_APPOINTMENT_ACCOUNT", true],
    ]);
  });

  it("D-176: Randevu Hesabı → DS-160 geri alma, koşulsuz; DS-160'tan sonra tekrar yapılabilir", () => {
    expect(transitionBlockers("REVERT_TO_DS160", "APPOINTMENT_ACCOUNT", approved)).toEqual([]);
    expect(transitionBlockers("REVERT_TO_DS160", "DS160", approved)).toEqual(["WRONG_STATUS"]);
    expect(fixedTarget("REVERT_TO_DS160")).toBe("DS160");
  });

  it("D-177: Vize Harcı → Randevu Tarihi yalnızca ödeme tamamlandı işaretliyse", () => {
    const paid = {
      ds160ConfirmationUploaded: true,
      visaFeePaid: true,
      appointmentAccountSaved: false,
      preferredDatesSaved: false,
      appointmentBooked: false,
      customerNotified: false,
      mockInterviewSet: false,
      mockInterviewDone: false,
      reservationDocumentsComplete: false,
      reservationsNotified: false,
      appointmentDayNotified: false,
      followUpDone: false,
    };
    const unpaid = {
      ds160ConfirmationUploaded: true,
      visaFeePaid: false,
      appointmentAccountSaved: false,
      preferredDatesSaved: false,
      appointmentBooked: false,
      customerNotified: false,
      mockInterviewSet: false,
      mockInterviewDone: false,
      reservationDocumentsComplete: false,
      reservationsNotified: false,
      appointmentDayNotified: false,
      followUpDone: false,
    };
    expect(transitionBlockers("COMPLETE_VISA_FEE", "VISA_FEE", approved, unpaid)).toEqual([
      "VISA_FEE_NOT_PAID",
    ]);
    expect(transitionBlockers("COMPLETE_VISA_FEE", "VISA_FEE", approved, paid)).toEqual([]);
    expect(transitionBlockers("COMPLETE_VISA_FEE", "APPOINTMENT_DATE", approved, paid)).toEqual([
      "WRONG_STATUS",
    ]);
    expect(
      staffActions("APPOINTMENT_DATE", approved).map((action) => [action.code, action.enabled]),
    ).toEqual([
      ["CANCEL", true],
      ["COMPLETE_APPOINTMENT_DATE", false],
      ["REVERT_TO_VISA_FEE", true],
    ]);
    expect(
      transitionBlockers("COMPLETE_APPOINTMENT_DATE", "APPOINTMENT_DATE", approved, {
        ds160ConfirmationUploaded: true,
        visaFeePaid: true,
        appointmentAccountSaved: true,
        preferredDatesSaved: true,
        appointmentBooked: false,
        customerNotified: false,
        mockInterviewSet: false,
        mockInterviewDone: false,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual([]);
    expect(
      staffActions("APPOINTMENT_BOOKING", approved).map((action) => [action.code, action.enabled]),
    ).toEqual([
      ["CANCEL", true],
      ["REVERT_TO_APPOINTMENT_DATE", true],
      ["COMPLETE_APPOINTMENT_BOOKING", false],
    ]);
    // D-189: randevu kayıtlı + müşteri bilgilendirildi olmadan Hazırlık Planlaması'na geçilmez.
    const ctx = {
      ds160ConfirmationUploaded: true,
      visaFeePaid: true,
      appointmentAccountSaved: true,
      preferredDatesSaved: true,
    };
    expect(
      transitionBlockers("COMPLETE_APPOINTMENT_BOOKING", "APPOINTMENT_BOOKING", approved, {
        ...ctx,
        appointmentBooked: true,
        customerNotified: false,
        mockInterviewSet: false,
        mockInterviewDone: false,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual(["CUSTOMER_NOT_NOTIFIED"]);
    expect(
      transitionBlockers("COMPLETE_APPOINTMENT_BOOKING", "APPOINTMENT_BOOKING", approved, {
        ...ctx,
        appointmentBooked: true,
        customerNotified: true,
        mockInterviewSet: false,
        mockInterviewDone: false,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual([]);
    expect(
      staffActions("PREPARATION_PLANNING", approved).map((action) => [action.code, action.enabled]),
    ).toEqual([
      ["CANCEL", true],
      ["REVERT_TO_APPOINTMENT_BOOKING", true],
      ["COMPLETE_PREPARATION_PLANNING", false],
    ]);
    // D-192: mülakat provası zamanı girilmeden Prova'ya geçilmez.
    expect(
      transitionBlockers("COMPLETE_PREPARATION_PLANNING", "PREPARATION_PLANNING", approved, {
        ...ctx,
        appointmentBooked: true,
        customerNotified: true,
        mockInterviewSet: true,
        mockInterviewDone: false,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual([]);
    expect(
      transitionBlockers("COMPLETE_PREPARATION_PLANNING", "PREPARATION_PLANNING", approved, {
        ...ctx,
        appointmentBooked: true,
        customerNotified: true,
        mockInterviewSet: false,
        mockInterviewDone: false,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual(["MOCK_INTERVIEW_NOT_SET"]);
    expect(
      staffActions("MOCK_INTERVIEW", approved).map((action) => [action.code, action.enabled]),
    ).toEqual([
      ["CANCEL", true],
      ["REVERT_TO_PREPARATION_PLANNING", true],
      ["COMPLETE_MOCK_INTERVIEW", false],
    ]);
    // D-193: "Prova yapıldı" işaretlenmeden Rezervasyonlar'a geçilmez.
    const full = {
      ...ctx,
      appointmentBooked: true,
      customerNotified: true,
      mockInterviewSet: true,
    };
    expect(
      transitionBlockers("COMPLETE_MOCK_INTERVIEW", "MOCK_INTERVIEW", approved, {
        ...full,
        mockInterviewDone: false,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual(["MOCK_INTERVIEW_NOT_DONE"]);
    expect(
      transitionBlockers("COMPLETE_MOCK_INTERVIEW", "MOCK_INTERVIEW", approved, {
        ...full,
        mockInterviewDone: true,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual([]);
    expect(
      staffActions("RESERVATIONS", approved).map((action) => [action.code, action.enabled]),
    ).toEqual([
      ["CANCEL", true],
      ["REVERT_TO_MOCK_INTERVIEW", true],
      ["COMPLETE_RESERVATIONS", false],
    ]);
    // D-195: dört belge + müşteri bilgilendirildi olmadan Randevu Günü'ne geçilmez.
    const all = { ...full, mockInterviewDone: true };
    expect(
      transitionBlockers("COMPLETE_RESERVATIONS", "RESERVATIONS", approved, {
        ...all,
        reservationDocumentsComplete: false,
        reservationsNotified: false,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual(["RESERVATION_DOCUMENTS_MISSING", "RESERVATIONS_NOT_NOTIFIED"]);
    expect(
      transitionBlockers("COMPLETE_RESERVATIONS", "RESERVATIONS", approved, {
        ...all,
        reservationDocumentsComplete: true,
        reservationsNotified: true,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual([]);
    expect(
      staffActions("APPOINTMENT_DAY", approved).map((action) => [action.code, action.enabled]),
    ).toEqual([
      ["CANCEL", true],
      ["REVERT_TO_RESERVATIONS", true],
      ["COMPLETE_APPOINTMENT_DAY", false],
    ]);
    // D-201: randevu günü bilgilendirmesi → Geri Bildirim; "Görüşüldü" → Tamamlandı.
    const done = {
      ...all,
      reservationDocumentsComplete: true,
      reservationsNotified: true,
    };
    expect(
      transitionBlockers("COMPLETE_APPOINTMENT_DAY", "APPOINTMENT_DAY", approved, {
        ...done,
        appointmentDayNotified: false,
        followUpDone: false,
      }),
    ).toEqual(["APPOINTMENT_DAY_NOT_NOTIFIED"]);
    expect(
      transitionBlockers("COMPLETE_FOLLOW_UP", "FOLLOW_UP", approved, {
        ...done,
        appointmentDayNotified: true,
        followUpDone: false,
      }),
    ).toEqual(["FOLLOW_UP_NOT_DONE"]);
    expect(
      transitionBlockers("COMPLETE_FOLLOW_UP", "FOLLOW_UP", approved, {
        ...done,
        appointmentDayNotified: true,
        followUpDone: true,
      }),
    ).toEqual([]);
    expect(
      staffActions("FOLLOW_UP", approved).map((action) => [action.code, action.enabled]),
    ).toEqual([
      ["CANCEL", true],
      ["REVERT_TO_APPOINTMENT_DAY", true],
      ["COMPLETE_FOLLOW_UP", false],
    ]);
    expect(staffActions("COMPLETED", approved).map((action) => action.code)).toEqual([
      "REOPEN_COMPLETED",
    ]);
  });
});
