import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";

import type { Locator, Page, TestInfo } from "@playwright/test";

import { findCatalogService } from "@/config/service-catalog";

import { openCustomerLink } from "../e2e/customer-link";
import { uploadAsCustomer } from "../e2e/customer-upload";
import { expect, sessionsAvailable, test } from "../e2e/fixtures";
import { isIsolatedTestDatabase } from "../support/isolation";
import { fixtures, validPdfOfSize } from "../support/pdf-fixtures";
import { seedApplication } from "../support/portal-seed";

/**
 * PHASE 13.1 görsel inceleme — gerçek tarayıcıda, YALNIZCA izole geçici veritabanı + sentetik veri.
 * `VISUAL_STAGE` (before|after) klasörüne tam sayfa ekran görüntüsü yazar. Müşteri bağlantısı ve token
 * alanları maskelenir; kişi adları sentetiktir. Bu dosya görsel kanıt üretir; davranış doğrulaması
 * normal E2E paketindedir.
 */
const stage = process.env.VISUAL_STAGE ?? "after";
const SERVICE_KEY = "vize-danismanlik/amerika-vizesi/emekli";
const documents = findCatalogService(SERVICE_KEY)!.documents;

async function shot(page: Page, testInfo: TestInfo, name: string, mask: Locator[] = []) {
  const dir = `screenshots/phase-13.1/${stage}/${testInfo.project.name.replace(/\s+/g, "-").toLowerCase()}`;
  mkdirSync(dir, { recursive: true });
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: `${dir}/${name}.png`,
    fullPage: true,
    animations: "disabled",
    mask: [page.locator("#created-link"), page.locator("#access-link-value"), ...mask],
  });
}

test.describe("görsel inceleme (izole)", () => {
  test.skip(!isIsolatedTestDatabase() || !sessionsAvailable, "yalnızca izole veritabanı");
  test.describe.configure({ timeout: 240_000 });

  test("personel paneli ve müşteri portalı ekranları", async ({
    page,
    browser,
    baseURL,
    runtimeDb,
    signInAs,
  }, testInfo) => {
    // 1. Giriş ekranı (oturumsuz) + doğrulama hatası.
    await page.goto("/login");
    await shot(page, testInfo, "01-login");
    await page.getByRole("button", { name: /Giriş/ }).click();
    await shot(page, testInfo, "02-login-validation");

    // Sentetik veri: liste için çeşitli statülerde başvurular + bir zengin başvuru.
    const admin = await signInAs("admin");
    const statuses = [
      "AWAITING_DOCUMENTS",
      "UNDER_REVIEW",
      "REVISION_REQUIRED",
      "DOCUMENTS_APPROVED",
      "IN_PROCESS",
      "COMPLETED",
      "CANCELLED",
    ] as const;
    const names = [
      ["Elif", "Yıldırım"],
      ["Mehmet", "Aksoy"],
      ["Zeynep", "Kaya"],
      ["Burak", "Demir"],
      ["Selin", "Arslan"],
      ["Can", "Öztürk"],
      ["Deniz", "Şahin"],
    ] as const;
    for (const [index, status] of statuses.entries()) {
      await seedApplication(runtimeDb, admin.userId, {
        firstName: names[index]![0],
        lastName: names[index]![1],
        serviceName: "Amerika Vizesi — Emekli",
        status,
      });
    }
    const rich = await seedApplication(runtimeDb, admin.userId, {
      firstName: "Ayşe",
      lastName: "Çelik",
      serviceName: "Amerika Vizesi — Emekli",
      documents: documents.map((document, index) => ({
        title: document.title,
        required: document.isRequired,
        ...(index === 2
          ? {
              status: "REVISION_REQUIRED" as const,
              revisionMessage: "Fotoğraf bulanık; lütfen net bir fotoğraf yükleyiniz.",
            }
          : {}),
      })),
    });
    const requirementIds = (
      await runtimeDb.query<{ id: string }>(
        "SELECT id FROM application_document_requirements WHERE application_id = $1 ORDER BY sort_order",
        [rich.applicationId],
      )
    ).rows.map((row) => row.id);
    await uploadAsCustomer(
      browser,
      runtimeDb,
      baseURL!,
      rich.token,
      requirementIds[0]!,
      fixtures.valid(),
    );
    await uploadAsCustomer(
      browser,
      runtimeDb,
      baseURL!,
      rich.token,
      requirementIds[3]!,
      validPdfOfSize(1_200_000),
    );
    await uploadAsCustomer(
      browser,
      runtimeDb,
      baseURL!,
      rich.token,
      requirementIds[4]!,
      fixtures.valid(),
    );
    // Birinci evrak onaylı; başvuru incelemede (sentetik geçmiş).
    const firstFile = (
      await runtimeDb.query<{ id: string }>(
        "SELECT id FROM application_document_files WHERE requirement_id = $1 AND status = 'ACTIVE'",
        [requirementIds[0]],
      )
    ).rows[0]!;
    await runtimeDb.query(
      "INSERT INTO document_reviews (application_id, requirement_id, file_id, decision, reviewed_by_user_id) VALUES ($1, $2, $3, 'APPROVED', $4)",
      [rich.applicationId, requirementIds[0], firstFile.id, admin.userId],
    );
    await runtimeDb.query(
      "UPDATE application_document_requirements SET status = 'APPROVED' WHERE id = $1",
      [requirementIds[0]],
    );
    await runtimeDb.query(
      `INSERT INTO application_status_history (application_id, from_status, to_status, transition_code, actor_type, actor_user_id, created_at)
       VALUES ($1, NULL, 'AWAITING_DOCUMENTS', 'CREATE', 'USER', $2, now() - interval '2 days'),
              ($1, 'AWAITING_DOCUMENTS', 'UNDER_REVIEW', 'SUBMIT', 'USER', $2, now() - interval '1 day')`,
      [rich.applicationId, admin.userId],
    );
    await runtimeDb.query("UPDATE applications SET status = 'UNDER_REVIEW' WHERE id = $1", [
      rich.applicationId,
    ]);
    await runtimeDb.query(
      "INSERT INTO document_comments (application_id, requirement_id, body, author_user_id) VALUES ($1, $2, $3, $4)",
      [
        rich.applicationId,
        requirementIds[3],
        "Belgenin tüm sayfaları okunaklı, teşekkürler.",
        admin.userId,
      ],
    );
    await runtimeDb.query(
      "INSERT INTO application_internal_notes (application_id, body, author_user_id) VALUES ($1, $2, $3)",
      [rich.applicationId, "Müşteri randevu tarihini telefonla teyit etti.", admin.userId],
    );

    // 2. Personel paneli.
    await page.goto("/dashboard");
    await shot(page, testInfo, "03-dashboard");
    await page.goto("/dashboard/applications");
    await shot(page, testInfo, "04-applications-list");
    await page.goto(
      `/dashboard/applications?status=CANCELLED&serviceKey=bos%2Fliste-${randomUUID().slice(0, 6)}`,
    );
    await shot(page, testInfo, "05-applications-empty");

    await page.goto("/dashboard/applications/new");
    await shot(page, testInfo, "06-new-application");
    await page.getByRole("button", { name: "Başvuru Oluştur" }).click();
    await shot(page, testInfo, "07-new-application-validation");
    // Hizmet seçimi: açık liste (özel select varsa) ve seçili hizmetin evrak listesi.
    const serviceTrigger = page.locator("#application-serviceKey");
    if ((await serviceTrigger.getAttribute("role")) === "combobox") {
      await serviceTrigger.click();
      await shot(page, testInfo, "08-select-open");
      await page.keyboard.press("Escape");
    }
    await page.goto(`/dashboard/applications/${rich.applicationId}`);
    await shot(page, testInfo, "09-application-detail");

    // Onay penceresi (iptal edilir).
    await page.getByRole("button", { name: "Bağlantıyı İptal Et" }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await shot(page, testInfo, "10-confirm-dialog");
    await page.keyboard.press("Escape");

    // PDF görüntüleyici.
    await page
      .getByTestId("staff-document")
      .nth(3)
      .getByRole("button", { name: /Görüntüle/ })
      .click();
    const viewer = page.getByRole("dialog");
    await expect(viewer).toBeVisible();
    await expect(viewer.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
    await shot(page, testInfo, "11-pdf-viewer");
    await page.keyboard.press("Escape");

    await page.goto("/dashboard/audit-logs");
    await shot(page, testInfo, "12-audit-logs");
    const dateTrigger = page.getByRole("button", { name: /Başlangıç tarihi/ });
    if ((await dateTrigger.count()) > 0) {
      await dateTrigger.first().click();
      await shot(page, testInfo, "13-date-picker-open");
      await page.keyboard.press("Escape");
    }
    await page.goto("/dashboard/olmayan-sayfa");
    await shot(page, testInfo, "14-not-found");

    // 3. Müşteri portalı (ayrı bağlam).
    const customerContext = await browser.newContext({
      baseURL,
      viewport: testInfo.project.use.viewport,
      userAgent: testInfo.project.use.userAgent,
      deviceScaleFactor: testInfo.project.use.deviceScaleFactor,
      isMobile: testInfo.project.use.isMobile,
      hasTouch: testInfo.project.use.hasTouch,
    });
    try {
      const customer = await customerContext.newPage();
      await customer.goto(`/b/${rich.token}`);
      await shot(customer, testInfo, "15-customer-link-entry");
      await openCustomerLink(customer, rich.token);
      await shot(customer, testInfo, "16-customer-portal");
      const waiting = await seedApplication(runtimeDb, admin.userId, {
        firstName: "Kerem",
        lastName: "Aydın",
        serviceName: "Amerika Vizesi — Emekli",
        documents: documents.map((document) => ({
          title: document.title,
          required: document.isRequired,
        })),
      });
      await openCustomerLink(customer, waiting.token);
      await shot(customer, testInfo, "17-customer-portal-start");
      await customer.goto("/link-invalid");
      await shot(customer, testInfo, "18-link-invalid");
    } finally {
      await customerContext.close();
    }
  });
});
