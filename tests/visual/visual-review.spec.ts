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
 * PHASE 13.1 / 13.2 görsel inceleme — gerçek tarayıcıda, YALNIZCA izole geçici veritabanı + sentetik veri.
 * `VISUAL_STAGE` (before|after) klasörüne tam sayfa ekran görüntüsü yazar. Müşteri bağlantısı ve token
 * alanları maskelenir; kişi adları sentetiktir. Bu dosya görsel kanıt üretir; davranış doğrulaması
 * normal E2E paketindedir.
 */
const stage = process.env.VISUAL_STAGE ?? "after";
/** Çıktı klasörü (faz): `screenshots/<VISUAL_PHASE>/<stage>/<proje>/`. */
const phase = process.env.VISUAL_PHASE ?? "phase-13.2";
const SERVICE_KEY = "vize-danismanlik/amerika-vizesi/emekli";
const documents = findCatalogService(SERVICE_KEY)!.documents;

async function shot(
  page: Page,
  testInfo: TestInfo,
  name: string,
  mask: Locator[] = [],
  fullPage = true,
) {
  const dir = `screenshots/${phase}/${stage}/${testInfo.project.name.replace(/\s+/g, "-").toLowerCase()}`;
  mkdirSync(dir, { recursive: true });
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: `${dir}/${name}.png`,
    fullPage,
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
    const menuButton = page.getByRole("button", { name: "Menüyü aç" });
    if (await menuButton.isVisible()) {
      await menuButton.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.waitForTimeout(300);
      await page.screenshot({
        path: `screenshots/${phase}/${stage}/${testInfo.project.name.replace(/\s+/g, "-").toLowerCase()}/19-mobile-navigation.png`,
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
    }
    await page.goto("/dashboard/applications");
    await shot(page, testInfo, "04-applications-list");
    // D-165: seçim paneli, etkin filtreler (çipler) ve tarih aralığı seçici.
    await page.locator("#filter-status").click();
    await expect(page.getByRole("listbox")).toBeVisible();
    await shot(page, testInfo, "04b-status-select-open", [], false);
    await page.keyboard.press("Escape");
    await page.goto(
      "/dashboard/applications?status=AWAITING_DOCUMENTS&from=2026-11-01&to=2026-11-30",
    );
    await expect(page.getByTestId("active-filters")).toBeVisible();
    await shot(page, testInfo, "04c-applications-filtered");
    await page.locator("#filter-created").click();
    await expect(page.getByTestId("date-range-picker")).toBeVisible();
    await page.waitForTimeout(250);
    await shot(page, testInfo, "04d-date-range-open", [], false);
    await page.keyboard.press("Escape");
    // Yükleniyor durumu: istemci gezinmesinde sunucu yanıtı (yalnızca testte) geciktirilir.
    const overviewLink = page
      .getByRole("navigation", { name: "Ana menü" })
      .getByRole("link", { name: "Genel Bakış" });
    if (await overviewLink.isVisible()) {
      await page.route(/\/dashboard\?_rsc=/, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        await route.continue().catch(() => undefined);
      });
      await overviewLink.click();
      await page.waitForTimeout(800);
      await page.screenshot({
        path: `screenshots/${phase}/${stage}/${testInfo.project.name.replace(/\s+/g, "-").toLowerCase()}/25-loading-state.png`,
        animations: "disabled",
      });
      await page.unrouteAll({ behavior: "wait" });
      await expect(page.getByTestId("dashboard-stats")).toBeVisible({ timeout: 20_000 });
    }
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
    // Kaydırılmış görünür alan: masaüstünde yan panel başlığın altında sabit kalır.
    await page.evaluate(() => window.scrollTo(0, 1400));
    await shot(page, testInfo, "09b-application-detail-scrolled", [], false);
    await page.evaluate(() => window.scrollTo(0, 0));

    // Onay penceresi (iptal edilir).
    await page.getByRole("button", { name: "Başvuruyu İptal Et" }).click();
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

    // Süreç aşamaları: işlemde ve iptal edilmiş başvuru detayı.
    const inProcess = await seedApplication(runtimeDb, admin.userId, {
      firstName: "Leyla",
      lastName: "Koç",
      serviceName: "Amerika Vizesi — Emekli",
      status: "IN_PROCESS",
      documents: [
        { title: "Pasaport fotoğrafı", status: "APPROVED" },
        { title: "Kimlik fotoğrafı", status: "APPROVED" },
      ],
    });
    await page.goto(`/dashboard/applications/${inProcess.applicationId}`);
    await shot(page, testInfo, "20-application-detail-in-process");
    const cancelled = await seedApplication(runtimeDb, admin.userId, {
      firstName: "Onur",
      lastName: "Er",
      serviceName: "Amerika Vizesi — Emekli",
      status: "CANCELLED",
    });
    await page.goto(`/dashboard/applications/${cancelled.applicationId}`);
    await shot(page, testInfo, "21-application-detail-cancelled");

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

      // Yükleme sürerken (yalnızca test tarafında yanıt geciktirilir; uygulamada bypass yok).
      await customer.route(/\/documents\/[^/]+\/file(\?|$)/, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        await route.continue().catch(() => undefined);
      });
      await customer
        .getByTestId("portal-document")
        .first()
        .getByTestId("pdf-upload-input")
        .setInputFiles({
          name: "pasaport.pdf",
          mimeType: "application/pdf",
          buffer: fixtures.valid(),
        });
      await customer.waitForTimeout(700);
      await customer.screenshot({
        path: `screenshots/${phase}/${stage}/${testInfo.project.name.replace(/\s+/g, "-").toLowerCase()}/24-customer-upload-in-progress.png`,
        fullPage: true,
        animations: "disabled",
      });
      await expect(
        customer.getByTestId("portal-document").first().getByTestId("portal-active-file"),
      ).toBeVisible({ timeout: 20_000 });
      await customer.unrouteAll({ behavior: "wait" });

      const revision = await seedApplication(runtimeDb, admin.userId, {
        firstName: "Ece",
        lastName: "Tan",
        serviceName: "Amerika Vizesi — Emekli",
        status: "REVISION_REQUIRED",
        documents: [
          {
            title: "Pasaport fotoğrafı",
            status: "REVISION_REQUIRED",
            revisionMessage: "Sayfa okunaklı değil, lütfen yeniden tarayın.",
          },
          { title: "Kimlik fotoğrafı", status: "APPROVED" },
          { title: "E-devletten: Yerleşim yeri belgesi", status: "APPROVED" },
          { title: "Evcil hayvan karnesi", required: false },
        ],
      });
      await openCustomerLink(customer, revision.token);
      await shot(customer, testInfo, "22-customer-portal-revision");
      const completed = await seedApplication(runtimeDb, admin.userId, {
        firstName: "Arda",
        lastName: "Uçar",
        serviceName: "Amerika Vizesi — Emekli",
        status: "COMPLETED",
        documents: [{ title: "Pasaport fotoğrafı", status: "APPROVED" }],
      });
      await openCustomerLink(customer, completed.token);
      await shot(customer, testInfo, "23-customer-portal-completed");
      await customer.goto("/link-invalid");
      await shot(customer, testInfo, "18-link-invalid");
    } finally {
      await customerContext.close();
    }
  });
});
