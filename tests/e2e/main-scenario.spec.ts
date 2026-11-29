import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";

import { devices, type Browser, type Locator, type Page, type TestInfo } from "@playwright/test";

import { findCatalogService } from "@/config/service-catalog";

import { connect, resolveDatabaseUrls } from "../../scripts/db/lib";
import { fixtures } from "../support/pdf-fixtures";
import { isIsolatedTestDatabase, ISOLATION_SKIP_REASON } from "../support/isolation";
import { openCustomerLink } from "./customer-link";
import { expect, test } from "./fixtures";

/**
 * TESTING_STRATEGY §5.1 — zorunlu 19 adımlı ana senaryo (PHASE 09.1). Tek başvuru, baştan sona, YALNIZCA
 * gerçek arayüz etkileşimleriyle (veritabanına doğrudan statü yazımı, test bypass'ı veya oturum basımı
 * yok; personel şifreyle giriş/çıkış yapar). İzole veritabanı + geçici `test-` hesapları (rastgele
 * şifreler) + geçici yerel depolama; gerçek B2 yok. WhatsApp açılmaz (yalnızca bağlantı doğrulanır).
 * Desktop Chrome ve Desktop WebKit; müşteri ayrı bağlamda mobil cihaz emülasyonuyla.
 */
const isolated = isIsolatedTestDatabase();
const accountsAvailable = process.env.E2E_ACCOUNTS === "available";
const admin = {
  username: process.env.E2E_ADMIN_USERNAME ?? "",
  password: process.env.E2E_ADMIN_PASSWORD ?? "",
};
const employee = {
  username: process.env.E2E_EMPLOYEE_USERNAME ?? "",
  password: process.env.E2E_EMPLOYEE_PASSWORD ?? "",
};

async function shot(page: Page, testInfo: TestInfo, name: string) {
  if (process.env.E2E_SCREENSHOTS !== "1") return;
  mkdirSync("screenshots/phase-09", { recursive: true });
  const suffix = testInfo.project.name === "Desktop WebKit" ? "-webkit" : "";
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `screenshots/phase-09/main-${name}${suffix}.png`, fullPage: true });
}

async function signIn(page: Page, account: { username: string; password: string }) {
  await page.goto("/login");
  await page.getByLabel("Kullanıcı adı").fill(account.username);
  await page.getByLabel("Şifre", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Giriş Yap" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function signOut(page: Page, username: string) {
  await page.getByRole("button", { name: `Hesap menüsü: ${username}` }).click();
  await page.getByRole("menuitem", { name: "Çıkış Yap" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function confirm(page: Page, label: string) {
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: label, exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });
}

/** Dosya seçimi (hydration/akış sırasında kaybolan olaya karşı durum alanı dolana kadar tekrar). */
async function choosePdf(card: Locator, name: string) {
  await expect(async () => {
    await card
      .getByTestId("pdf-upload-input")
      .setInputFiles({ name, mimeType: "application/pdf", buffer: fixtures.valid() });
    await expect(card.getByTestId("pdf-upload-status")).not.toBeEmpty({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(card.getByTestId("portal-active-file")).toContainText(name, { timeout: 30_000 });
}

async function customerContext(browser: Browser, testInfo: TestInfo) {
  const device =
    testInfo.project.name === "Desktop WebKit" ? devices["iPhone 15"] : devices["Pixel 7"];
  return browser.newContext({ ...device, baseURL: testInfo.project.use.baseURL });
}

test.describe("ana senaryo — 19 adım (TESTING_STRATEGY §5.1)", () => {
  test.skip(!isolated || !accountsAvailable, ISOLATION_SKIP_REASON);

  test("ADMIN hizmet → EMPLOYEE başvuru → müşteri yükleme/gönderim → inceleme/düzeltme → yeniden gönderim → onay → işlem → tamamlandı", async ({
    page,
    context,
    browser,
  }, testInfo) => {
    test.skip(
      !["Desktop Chrome", "Desktop WebKit"].includes(testInfo.project.name),
      "ana senaryo masaüstü Chrome/WebKit projelerinde; müşteri mobil emülasyonla",
    );
    test.setTimeout(240_000);
    const tag = randomBytes(3).toString("hex");
    // OD-31: hizmet kod içi katalogdan — Amerika Vizesi → Emekli (10 evrak; 6 zorunlu).
    const documents = findCatalogService("vize-danismanlik/amerika-vizesi/emekli")!.documents;
    const required = documents.flatMap((document, index) => (document.isRequired ? [index] : []));
    const revised = documents.findIndex((document) => document.title === "Kimlik fotoğrafı");
    const opened: string[] = [];
    await context.route("https://wa.me/**", async (route) => {
      opened.push(route.request().url());
      await route.fulfill({ status: 200, contentType: "text/html", body: "<p>yakalandı</p>" });
    });

    // 1. ADMIN giriş. 2. Hizmetler menüsü yok; "yakında" hizmet seçilemez (başvuru oluşmaz).
    await signIn(page, admin);
    await page.goto("/dashboard/applications/new");
    await page.locator("#application-serviceKey").selectOption({ label: "VİZE DANIŞMANLIK" });
    await page
      .locator("#application-serviceKey-1")
      .selectOption({ label: "Arabistan Vizesi (yakında)" });
    await expect(page.getByTestId("service-coming-soon")).toHaveText(
      "Bu hizmet yakında verilecektir.",
    );
    await page
      .locator("#application-serviceKey")
      .selectOption({ label: "YABANCI DANIŞMANLIK (yakında)" });
    await expect(page.getByTestId("service-coming-soon")).toBeVisible();
    await expect(page.locator("#application-serviceKey-1")).toHaveCount(0);
    // 3–4. ADMIN çıkış (kaydedilmemiş değişiklik uyarısı tetiklenmesin diye seçim temizlenir).
    await page.locator("#application-serviceKey").selectOption({ value: "" });
    await signOut(page, admin.username);

    // 5. EMPLOYEE aynı giriş ekranından (zorunlu şifre değişimi yok).
    await signIn(page, employee);
    // 6. Yeni başvuru: VİZE DANIŞMANLIK → Amerika Vizesi → Emekli; evrak listesi katalogdan.
    await page.goto("/dashboard/applications/new");
    await page.locator("#application-firstName").fill("Ece");
    await page.locator("#application-lastName").fill("Kaya");
    await page.locator("#application-phone").fill("0532 765 43 21");
    await page.locator("#application-email").fill(`ece.${tag}@example.invalid`);
    await page.locator("#application-serviceKey").selectOption({ label: "VİZE DANIŞMANLIK" });
    await page.locator("#application-serviceKey-1").selectOption({ label: "Amerika Vizesi" });
    await page.locator("#application-serviceKey-2").selectOption({ label: "Emekli" });
    await expect(page.getByTestId("service-preview").getByRole("listitem")).toHaveCount(
      documents.length,
    );
    await page.getByRole("button", { name: "Başvuru Oluştur" }).click();
    await expect(
      page.getByRole("heading", { name: "Başvuru başarıyla oluşturuldu!" }),
    ).toBeVisible();
    // 7. Sonuç ekranı: bağlantı, Kopyala, WhatsApp (onay penceresinde ad + telefon; wa.me + mesaj; açılmaz).
    const link = await page.locator("#created-link").inputValue();
    expect(link).toMatch(/\/b\/[A-Za-z0-9_-]{43}$/);
    await expect(page.getByRole("button", { name: /Kopyala/ }).first()).toBeVisible();
    await page.getByRole("button", { name: "WhatsApp ile Paylaş" }).click();
    const share = page.getByRole("dialog", { name: /WhatsApp ile paylaş/ });
    await share.getByRole("button", { name: "Mesajı hazırla" }).click();
    await expect(share.getByTestId("whatsapp-recipient")).toContainText("Ece Kaya");
    await expect(share.getByTestId("whatsapp-recipient")).toContainText("+90 532 765 43 21");
    const href = (await share.getByRole("link", { name: "WhatsApp'ta aç" }).getAttribute("href"))!;
    expect(href.startsWith("https://wa.me/905327654321?text=")).toBe(true);
    expect(decodeURIComponent(href.split("?text=")[1]!)).toContain(link);
    expect(opened).toEqual([]);
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: "Başvuru Detayına Git" }).click();
    await expect(page).toHaveURL(/\/dashboard\/applications\/[0-9a-f-]{36}$/);
    const applicationId = page.url().split("/").at(-1)!;

    // 8. Müşteri (mobil, ayrı bağlam) bağlantıyı açar → genel ara sayfa (D-141) → "Başvurumu Görüntüle"
    // → portal; adres çubuğunda token yok.
    const customerCtx = await customerContext(browser, testInfo);
    const customer = await customerCtx.newPage();
    const token = link.split("/b/")[1]!;
    expect(new URL(link).pathname).toBe(`/b/${token}`);
    await openCustomerLink(customer, token);
    await expect(customer).toHaveURL(/\/portal\/[A-Za-z0-9_-]{22}$/);
    expect(customer.url()).not.toContain(token);
    await expect(customer.getByRole("heading", { level: 1 })).toContainText("Ece Kaya");
    // 9. PDF yükleme (ilerleme → "Yükleme tamamlandı") — tüm zorunlu evraklar.
    const docs = customer.getByTestId("portal-document");
    for (const index of required) {
      await choosePdf(docs.nth(index), index === revised ? "kimlik-v1.pdf" : `evrak-${index}.pdf`);
    }
    await expect(customer.getByTestId("document-progress")).toContainText(
      `${required.length} / ${required.length} zorunlu evrak yüklendi · %100`,
    );
    // 10. İncelemeye gönder.
    await customer.getByRole("button", { name: "İncelemeye Gönder" }).click();
    await confirm(customer, "İncelemeye Gönder");
    await expect(customer.getByTestId("submitted-notice")).toBeVisible();

    // 11. EMPLOYEE inceler; düzeltme istenecek evrak dışındakileri onaylar.
    await page.reload();
    const staffDocs = page.getByTestId("staff-document");
    for (const index of required.filter((value) => value !== revised)) {
      await expect(staffDocs.nth(index).getByTestId("review-actions")).toContainText("v1");
      await staffDocs.nth(index).getByRole("button", { name: "Onayla" }).click();
      await confirm(page, "Onayla");
      await expect(staffDocs.nth(index)).toContainText("Onaylandı");
    }
    // 12. Kimlik fotoğrafı için gerekçeli düzeltme + "Düzeltmeye Gönder".
    await staffDocs.nth(revised).getByRole("button", { name: "Düzeltme İste" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("textbox")
      .fill("Fotoğraf bulanık; lütfen net bir kimlik fotoğrafı yükleyiniz.");
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Düzeltme İste", exact: true })
      .click();
    await expect(page.getByRole("alertdialog")).toBeHidden({ timeout: 20_000 });
    await expect(staffDocs.nth(revised)).toContainText("Düzeltme Gerekli");
    await page.locator('[data-action="REQUEST_REVISION"]').click();
    await confirm(page, "Düzeltmeye Gönder");
    await expect(page.getByTestId("application-history")).toContainText("Düzeltme talep edildi");

    // 13. Müşteri açıklamayı görür.
    await customer.reload();
    await expect(docs.nth(revised)).toContainText(
      "Fotoğraf bulanık; lütfen net bir kimlik fotoğrafı yükleyiniz.",
    );
    await expect(docs.nth(required[0]!).getByTestId("pdf-upload")).toHaveCount(0); // onaylı evrak kilitli
    // 14. Evrağı değiştirir (yeni versiyon).
    await choosePdf(docs.nth(revised), "kimlik-v2.pdf");
    // 15. Tekrar gönderir.
    await customer.getByRole("button", { name: "Yeniden İncelemeye Gönder" }).click();
    await confirm(customer, "Yeniden İncelemeye Gönder");
    await expect(customer.getByTestId("submitted-notice")).toBeVisible();

    // 16. EMPLOYEE yeni versiyonu (v2) onaylar → "Evrakları Onayla".
    await page.reload();
    await expect(staffDocs.nth(revised).getByTestId("review-actions")).toContainText("v2");
    await staffDocs.nth(revised).getByRole("button", { name: "Onayla" }).click();
    await confirm(page, "Onayla");
    await page.locator('[data-action="APPROVE_DOCUMENTS"]').click();
    await confirm(page, "Evrakları Onayla");
    // 17. Başvuru "İşlemde".
    await page.locator('[data-action="START_PROCESSING"]').click();
    await confirm(page, "Başvuruyu İşleme Al");
    await expect(page.getByTestId("application-summary")).toContainText("Başvuru İşlemde");
    // 18. Tamamlandı.
    await page.locator('[data-action="COMPLETE"]').click();
    await confirm(page, "Başvuruyu Tamamla");
    await expect(page.getByTestId("application-summary")).toContainText("Süreç Tamamlandı");
    await shot(page, testInfo, "staff-completed");

    // 19. Müşteri güncel süreci salt okunur görür; bağlantı hâlâ geçerli.
    await openCustomerLink(customer, token);
    await expect(customer).toHaveURL(/\/portal\/[A-Za-z0-9_-]{22}$/);
    await expect(customer.getByTestId("portal-status-message")).toContainText(
      "CS Global danışmanlık süreciniz tamamlandı.",
    );
    await expect(customer.getByTestId("pdf-upload")).toHaveCount(0);
    await expect(customer.getByTestId("submit-panel")).toHaveCount(0);
    await expect(customer.getByRole("button", { name: "Dosyayı Kaldır" })).toHaveCount(0);
    await expect(customer.getByTestId("portal-timeline")).toContainText("Süreç Tamamlandı");
    await shot(customer, testInfo, "customer-completed");

    // Bütünlük: dosya versiyonları, kararlar, statü geçmişi, audit, bağlantı.
    const db = await connect(resolveDatabaseUrls().runtime, "cs-global-e2e-main");
    try {
      const files = await db.query<{ title: string; status: string; version_number: number }>(
        `SELECT r.title, f.status, f.version_number FROM application_document_files f
           JOIN application_document_requirements r ON r.id = f.requirement_id
          WHERE f.application_id = $1 ORDER BY r.sort_order, f.version_number`,
        [applicationId],
      );
      expect(files.rows.map((r) => [r.title, r.status, r.version_number])).toEqual(
        required.flatMap((index) => {
          const title = documents[index]!.title;
          return index === revised
            ? [
                [title, "SUPERSEDED", 1],
                [title, "ACTIVE", 2],
              ]
            : [[title, "ACTIVE", 1]];
        }),
      );
      const reviews = await db.query<{ title: string; decision: string; version_number: number }>(
        `SELECT r.title, d.decision, f.version_number FROM document_reviews d
           JOIN application_document_requirements r ON r.id = d.requirement_id
           JOIN application_document_files f ON f.id = d.file_id
          WHERE d.application_id = $1 ORDER BY d.created_at`,
        [applicationId],
      );
      const revisedTitle = documents[revised]!.title;
      expect(reviews.rows.map((r) => [r.title, r.decision, r.version_number])).toEqual([
        ...required
          .filter((index) => index !== revised)
          .map((index) => [documents[index]!.title, "APPROVED", 1]),
        [revisedTitle, "REVISION_REQUIRED", 1],
        [revisedTitle, "APPROVED", 2],
      ]);
      const history = await db.query<{ transition_code: string; actor_type: string }>(
        "SELECT transition_code, actor_type FROM application_status_history WHERE application_id = $1 ORDER BY created_at, id",
        [applicationId],
      );
      expect(history.rows.map((r) => `${r.transition_code}:${r.actor_type}`)).toEqual([
        "CREATE:USER",
        "SUBMIT:CUSTOMER",
        "REQUEST_REVISION:USER",
        "RESUBMIT:CUSTOMER",
        "APPROVE_DOCUMENTS:USER",
        "START_PROCESSING:USER",
        "COMPLETE:USER",
      ]);
      const audit = await db.query<{ action: string; n: number }>(
        "SELECT action, count(*)::int AS n FROM audit_logs WHERE application_id = $1 GROUP BY action",
        [applicationId],
      );
      const counts = Object.fromEntries(audit.rows.map((r) => [r.action, r.n]));
      expect(counts).toMatchObject({
        APPLICATION_CREATED: 1,
        DOCUMENT_UPLOADED: required.length,
        DOCUMENT_REPLACED: 1,
        APPLICATION_SUBMITTED: 1,
        APPLICATION_RESUBMITTED: 1,
        DOCUMENT_APPROVED: required.length,
        DOCUMENT_REVISION_REQUESTED: 1,
        APPLICATION_STATUS_CHANGED: 4,
      });
      const auditText = JSON.stringify(
        await db
          .query("SELECT metadata FROM audit_logs WHERE application_id = $1", [applicationId])
          .then((r) => r.rows),
      );
      expect(auditText).not.toMatch(/bulanık|Ece|Kaya|kimlik-v|evrak-\d\.pdf/);
      const tokenRow = await db.query(
        "SELECT count(*)::int AS n FROM application_access_tokens WHERE application_id = $1 AND revoked_at IS NULL",
        [applicationId],
      );
      expect(tokenRow.rows[0].n).toBe(1);
    } finally {
      await db.end();
    }
    await customerCtx.close();
  });
});
