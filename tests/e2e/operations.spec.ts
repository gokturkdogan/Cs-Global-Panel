import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";

import type { Browser, Page, TestInfo } from "@playwright/test";

import { isIsolatedTestDatabase, ISOLATION_SKIP_REASON } from "../support/isolation";
import { seedActiveFile, seedApplication } from "../support/portal-seed";
import { openCustomerLink } from "./customer-link";
import { expect, sessionsAvailable, test } from "./fixtures";

/**
 * PHASE 10 — şirket içi notlar (S16), işlem geçmişi (iki hesap), kalıcı silme (E5 + ilerleme/sürdürme).
 * YALNIZCA izole veritabanı + yerel private storage (commit eden mutasyonlar); sentetik veri.
 */
const isolated = isIsolatedTestDatabase();
const DESKTOP = ["Desktop Chrome", "Desktop WebKit"];

async function shot(page: Page, testInfo: TestInfo, name: string) {
  if (process.env.E2E_SCREENSHOTS !== "1" || !isolated) return;
  if (!["Desktop Chrome", "Mobile Safari"].includes(testInfo.project.name)) return;
  const suffix = testInfo.project.name === "Mobile Safari" ? "-mobile" : "";
  mkdirSync("screenshots/phase-10", { recursive: true });
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `screenshots/phase-10/${name}${suffix}.png`, fullPage: true });
}

async function newPage(browser: Browser, testInfo: TestInfo) {
  const context = await browser.newContext({
    ...testInfo.project.use,
    baseURL: testInfo.project.use.baseURL,
  });
  return { context, page: await context.newPage() };
}

/**
 * "Tehlikeli İşlemler" kartı panelde yok (bileşen ve action'lar korunur). Silme talebi, `requestApplicationDeletion`
 * servisinin yazdığı kayıtlarla aynı biçimde izole veritabanına yazılır; ilerleme, kuyruk, sürdürme ve
 * tamamlanma arayüzden doğrulanır. Numara onayı/gerekçe doğrulaması integration testlerindedir.
 */
async function requestDeletionInDb(
  db: { query: (sql: string, params?: unknown[]) => Promise<unknown> },
  applicationId: string,
  userId: string,
) {
  await db.query("BEGIN");
  try {
    await db.query(
      "UPDATE applications SET deletion_requested_at = now(), deletion_requested_by_user_id = $2, updated_by_user_id = $2, version = version + 1 WHERE id = $1",
      [applicationId, userId],
    );
    await db.query(
      "INSERT INTO application_deletions (application_id, reason, requested_by_user_id, settle_after) VALUES ($1, 'Test silme gerekçesi', $2, now())",
      [applicationId, userId],
    );
    await db.query(
      "UPDATE storage_write_attempts SET state = 'FENCED', outcome = 'FENCED_BY_DELETION', settled_at = now() WHERE application_id = $1 AND state = 'ADMITTED'",
      [applicationId],
    );
    await db.query(
      "UPDATE application_access_tokens SET revoked_at = now(), revoke_reason = 'APPLICATION_DELETION', revoked_by_user_id = $2 WHERE application_id = $1 AND revoked_at IS NULL",
      [applicationId, userId],
    );
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

async function addNote(page: Page, text: string) {
  const form = page.getByTestId("internal-note-form");
  await form.getByRole("textbox").fill(text);
  await form.getByRole("button", { name: "Not Ekle" }).click();
  await expect(form.getByRole("status")).toContainText("Not eklendi.");
  await expect(page.getByTestId("internal-note-list")).toContainText(text);
}

test.describe("PHASE 10 operasyonlar (izole veritabanı)", () => {
  test.skip(!isolated || !sessionsAvailable, ISOLATION_SKIP_REASON);
  test.describe.configure({ timeout: 90_000 });

  test("S16: şirket içi not müşteri HTML/RSC yanıtlarında yoktur; müşteri cihazında görünmez", async ({
    page,
    browser,
    runtimeDb,
    signInAs,
  }, testInfo) => {
    const admin = await signInAs("admin");
    const app = await seedApplication(runtimeDb, admin.userId, {
      documents: [{ title: "Pasaport" }],
    });
    const sentinel = `INTERNAL_NOTE_PRIVATE_SENTINEL_${randomUUID().slice(0, 8)}`;

    await page.goto(`/dashboard/applications/${app.applicationId}`);
    await expect(page.getByTestId("internal-notes")).toContainText(
      "Yalnızca şirket personeli tarafından görülebilir.",
    );
    await expect(page.getByTestId("internal-notes")).not.toContainText("henüz şirket içi not");
    await addNote(page, `${sentinel}\nGüncel iş sözleşmesi bekleniyor.`);
    await shot(page, testInfo, "staff-internal-notes");

    // Müşteri: ayrı tarayıcı bağlamı; tüm belge ve RSC/fetch yanıt gövdeleri taranır.
    const customer = await newPage(browser, testInfo);
    const bodies: string[] = [];
    customer.page.on("response", async (response) => {
      const type = response.request().resourceType();
      if (!["document", "fetch", "xhr", "script"].includes(type)) return;
      try {
        bodies.push(await response.text());
      } catch {
        // yönlendirme yanıtlarının gövdesi yoktur
      }
    });
    await openCustomerLink(customer.page, app.token);
    await expect(customer.page.getByRole("heading", { level: 1 })).toBeVisible();
    await customer.page.reload();
    await customer.page.waitForLoadState("networkidle");
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) expect(body).not.toContain(sentinel);
    expect(await customer.page.content()).not.toContain(sentinel);
    await expect(customer.page.getByText("Şirket İçi Notlar")).toHaveCount(0);
    await customer.context.close();
  });

  test("başvuru detayı: masaüstünde yan panel kaydırmada görünür kalır; evraklar satır başına 3", async ({
    page,
    runtimeDb,
    signInAs,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "Desktop Chrome", "masaüstü düzeni (tek projede yeterli)");
    await page.setViewportSize({ width: 1440, height: 900 });
    const admin = await signInAs("admin");
    const app = await seedApplication(runtimeDb, admin.userId, {
      documents: [
        { title: "Pasaport" },
        { title: "Kimlik" },
        { title: "Banka" },
        { title: "Tapu" },
      ],
    });
    await page.goto(`/dashboard/applications/${app.applicationId}`);
    const items = page.getByTestId("application-requirements").locator(":scope > li");
    await expect(items).toHaveCount(4);
    const tops = await Promise.all(
      [0, 1, 2, 3].map(async (i) => Math.round((await items.nth(i).boundingBox())!.y)),
    );
    expect(tops[0]).toBe(tops[1]);
    expect(tops[1]).toBe(tops[2]);
    expect(tops[3]).toBeGreaterThan(tops[0]!);

    const panel = page.getByTestId("detail-side-panel");
    await expect(panel.getByRole("heading", { name: "Müşteri bilgileri" })).toBeVisible();
    // Orta konuma kaydır (tam alta değil — ızgara kapsayıcı bittiğinde sticky konum kayar).
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.waitForTimeout(100);
    const box = (await panel.boundingBox())!;
    // Sticky: başlık (64 px) + gap = ~80 px; en fazla 120 px (küçük yuvarlama payı).
    expect(box.y).toBeGreaterThanOrEqual(60);
    expect(box.y).toBeLessThan(120);
    await expect(panel.getByRole("heading", { name: "Müşteri bilgileri" })).toBeInViewport();
  });

  test("OD-32: İşlem Geçmişi yok — menüde yok, adres panel içi 404, başvuru detayında bağlantı yok (iki hesap)", async ({
    page,
    browser,
    runtimeDb,
    signInAs,
  }, testInfo) => {
    test.skip(!DESKTOP.includes(testInfo.project.name), "personel masaüstü senaryosu");
    const admin = await signInAs("admin");
    const app = await seedApplication(runtimeDb, admin.userId, {
      documents: [{ title: "Pasaport" }],
    });
    await page.goto(`/dashboard/applications/${app.applicationId}`);
    await expect(page.getByTestId("application-summary")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Başvuru geçmişi" })).toHaveCount(0); // OD-33
    await expect(page.getByTestId("application-audit-link")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /İşlem Geçmişi/ })).toHaveCount(0);

    const employee = await newPage(browser, testInfo);
    await signInAs("employee", employee.context);
    for (const target of [page, employee.page]) {
      const response = await target.goto(
        `/dashboard/audit-logs?applicationId=${app.applicationId}`,
      );
      expect(response?.status()).toBe(404);
      await expect(target.getByText("Sayfa bulunamadı")).toBeVisible();
      await expect(
        target.getByRole("navigation").first().getByRole("link", { name: "İşlem Geçmişi" }),
      ).toHaveCount(0);
    }
    await employee.context.close();
  });

  test("E5: Tehlikeli İşlemler panelde yok; talep edilmiş silmeyi EMPLOYEE sürdürür → listede yok; bağlantı ve dosya URL'leri geçersiz", async ({
    page,
    request,
    baseURL,
    runtimeDb,
    signInAs,
  }, testInfo) => {
    test.skip(!DESKTOP.includes(testInfo.project.name), "personel masaüstü senaryosu");
    const employee = await signInAs("employee");
    const app = await seedApplication(runtimeDb, employee.userId, {
      documents: [{ title: "Pasaport" }],
    });
    const [requirementId] = (
      await runtimeDb.query<{ id: string }>(
        "SELECT id FROM application_document_requirements WHERE application_id = $1",
        [app.applicationId],
      )
    ).rows.map((r) => r.id);
    const fileId = await seedActiveFile(
      runtimeDb,
      employee.userId,
      app.applicationId,
      requirementId!,
    );
    await runtimeDb.query(
      "UPDATE application_document_files SET upload_expires_at = now() - interval '2 hours' WHERE application_id = $1",
      [app.applicationId],
    );

    await page.goto(`/dashboard/applications/${app.applicationId}`);
    await expect(page.getByTestId("danger-zone")).toHaveCount(0);
    await expect(page.getByText("Tehlikeli İşlemler")).toHaveCount(0);
    await requestDeletionInDb(runtimeDb, app.applicationId, employee.userId);
    await page.reload();
    await page.getByTestId("resume-deletion").click();

    await expect(page).toHaveURL(/\/dashboard\/applications\?deleted=1/, { timeout: 20_000 });
    await expect(
      page.getByRole("status").filter({ hasText: "Başvuru kalıcı olarak silindi." }),
    ).toBeVisible();
    await expect(page.getByText(app.number)).toHaveCount(0);
    expect(
      (await runtimeDb.query("SELECT 1 FROM applications WHERE id = $1", [app.applicationId]))
        .rowCount,
    ).toBe(0);

    // Eski bağlantı ve dosya URL'leri geçersiz.
    const link = await request.post("/b/enter", {
      form: { token: app.token },
      headers: { origin: baseURL! },
      maxRedirects: 0,
    });
    expect(link.headers()["location"] ?? "").toContain("/link-invalid");
    const file = await page.request.get(`/api/files/${fileId}`);
    expect(file.status()).toBe(404);
    const detail = await page.goto(`/dashboard/applications/${app.applicationId}`);
    expect(detail?.status()).toBe(404);
  });

  test("silme ilerlemesi: sonucu kanıtlanmamış yükleme varken güvenle bekletilir; kanıt gelince tamamlanır; kuyrukta görünür", async ({
    page,
    browser,
    runtimeDb,
    signInAs,
  }, testInfo) => {
    test.skip(!DESKTOP.includes(testInfo.project.name), "personel masaüstü senaryosu");
    const admin = await signInAs("admin");
    const app = await seedApplication(runtimeDb, admin.userId, {
      documents: [{ title: "Pasaport" }],
    });
    const [requirementId] = (
      await runtimeDb.query<{ id: string }>(
        "SELECT id FROM application_document_requirements WHERE application_id = $1",
        [app.applicationId],
      )
    ).rows.map((r) => r.id);
    await seedActiveFile(runtimeDb, admin.userId, app.applicationId, requirementId!);
    // Silmeden önce başlamış, sonucu henüz bilinmeyen bir değiştirme yüklemesi (PUT sağlayıcıda).
    const pendingFileId = randomUUID();
    const pendingKey = `applications/${app.applicationId}/${requirementId}/${pendingFileId}.pdf`;
    await runtimeDb.query(
      `INSERT INTO application_document_files (id, application_id, requirement_id, status, blob_pathname,
         original_filename, size_bytes, sha256, uploaded_by_actor_type, uploaded_by_user_id, upload_expires_at)
       VALUES ($1, $2, $3, 'UPLOAD_PENDING', $4, 'yeni.pdf', 1024, $5, 'USER', $6, now() - interval '1 day')`,
      [pendingFileId, app.applicationId, requirementId, pendingKey, "c".repeat(64), admin.userId],
    );
    const attempt = await runtimeDb.query<{ id: string }>(
      `INSERT INTO storage_write_attempts (application_id, file_id, object_key, state, started_at)
       VALUES ($1, $2, $3, 'IN_PROGRESS', now() - interval '1 day') RETURNING id`,
      [app.applicationId, pendingFileId, pendingKey],
    );

    await requestDeletionInDb(runtimeDb, app.applicationId, admin.userId);
    await page.goto(`/dashboard/applications/${app.applicationId}`);
    await page.getByTestId("resume-deletion").click();
    await expect(page.getByTestId("resume-deletion")).toBeEnabled({ timeout: 15_000 });

    const progress = page.getByTestId("deletion-progress");
    await expect(progress).toContainText("Kalıcı Silme Devam Ediyor");
    await expect(progress).toContainText("müşteri erişimi ve tüm işlemleri kapatılmıştır");
    await expect(page.getByTestId("deletion-error")).toContainText(
      "Silme işlemi güvenli şekilde bekletiliyor",
    );
    await expect(page.getByTestId("deletion-unresolved-writes")).toContainText(
      "süre geçmesi kanıt sayılmaz",
    );
    await expect(page.getByText("Başvuru kalıcı olarak silindi.")).toHaveCount(0);
    await expect(page.getByTestId("internal-notes")).toHaveCount(0);
    await expect(page.getByText(app.firstName)).toHaveCount(0);
    await shot(page, testInfo, "deletion-progress");

    // Müşteri erişimi anında kapalı.
    const customer = await newPage(browser, testInfo);
    await openCustomerLink(customer.page, app.token);
    await expect(customer.page).toHaveURL(/link-invalid/);
    await customer.context.close();

    // Kuyruk (yalnızca numara ve ilerleme).
    await page.goto("/dashboard/applications");
    const queue = page.getByTestId("deletion-queue");
    await expect(queue).toContainText(app.number);
    await expect(queue).not.toContainText(app.firstName);
    await queue.getByRole("link", { name: app.number }).click();

    // Süre geçmiş olsa da (alanlar 1 gün geride) sürdürme sonlandırmaz.
    await page.getByTestId("resume-deletion").click();
    await expect(page.getByTestId("resume-deletion")).toBeEnabled({ timeout: 15_000 });
    await expect(page.getByTestId("deletion-unresolved-writes")).toBeVisible();

    // Sağlayıcı sonucu kanıtlandı (versiyon kimliği) → bir sonraki adım güvenle tamamlar.
    await runtimeDb.query(
      `UPDATE storage_write_attempts SET state = 'CONFIRMED', outcome = 'PROVIDER_CONFIRMED',
         version_id = $2, settled_at = now() WHERE id = $1`,
      [attempt.rows[0]!.id, `late-version-${pendingFileId}`],
    );
    await page.getByTestId("resume-deletion").click();
    await expect(page).toHaveURL(/\/dashboard\/applications\?deleted=1/, { timeout: 20_000 });
    await expect(page.getByText(app.number)).toHaveCount(0);
  });

  test("müşteri oturumu personel ekranlarına erişemez; yabancı kökenden yıkıcı istek 403", async ({
    browser,
    request,
    runtimeDb,
    signInAs,
  }, testInfo) => {
    test.skip(!DESKTOP.includes(testInfo.project.name), "personel masaüstü senaryosu");
    const admin = await signInAs("admin");
    const app = await seedApplication(runtimeDb, admin.userId, {
      documents: [{ title: "Pasaport" }],
    });
    const customer = await newPage(browser, testInfo);
    await openCustomerLink(customer.page, app.token);
    await expect(customer.page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const path of [
      "/dashboard/applications",
      `/dashboard/applications/${app.applicationId}`,
    ]) {
      await customer.page.goto(path);
      await expect(customer.page).toHaveURL(/\/login$/);
    }
    await customer.context.close();
    const forged = await request.post(`/dashboard/applications/${app.applicationId}`, {
      headers: { origin: "https://evil.example", "next-action": "x" },
      data: "[]",
      maxRedirects: 0,
    });
    expect(forged.status()).toBe(403);
    expect(
      (
        await runtimeDb.query("SELECT deletion_requested_at FROM applications WHERE id = $1", [
          app.applicationId,
        ])
      ).rows[0]!.deletion_requested_at,
    ).toBeNull();
  });
});
