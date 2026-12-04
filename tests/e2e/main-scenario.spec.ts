import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";

import { devices, type Browser, type Locator, type Page, type TestInfo } from "@playwright/test";

import { findCatalogService } from "@/config/service-catalog";

import { connect, resolveDatabaseUrls } from "../../scripts/db/lib";
import { fixtures } from "../support/pdf-fixtures";
import { isIsolatedTestDatabase, ISOLATION_SKIP_REASON } from "../support/isolation";
import { openCustomerLink } from "./customer-link";
import { chooseOption } from "./form-controls";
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

/** Masaüstü (bu senaryo yalnızca Desktop Chrome/WebKit'te) — sidebar her zaman görünür (D-173: header yok). */
async function signOut(page: Page) {
  await page
    .getByRole("complementary", { name: "Panel menüsü" })
    .getByRole("button", { name: "Çıkış Yap" })
    .click();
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
    // OD-31: hizmet kod içi katalogdan — Amerika Vizesi → Emekli (11 evrak; 7 zorunlu).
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
    await chooseOption(page, page.locator("#application-serviceKey"), "VİZE DANIŞMANLIK");
    await chooseOption(
      page,
      page.locator("#application-serviceKey-1"),
      "Arabistan Vizesi (yakında)",
    );
    await expect(page.getByTestId("service-coming-soon")).toHaveText(
      "Bu hizmet yakında verilecektir.",
    );
    await chooseOption(
      page,
      page.locator("#application-serviceKey"),
      "YABANCI DANIŞMANLIK (yakında)",
    );
    await expect(page.getByTestId("service-coming-soon")).toBeVisible();
    await expect(page.locator("#application-serviceKey-1")).toHaveCount(0);
    // 3–4. ADMIN çıkış.
    await signOut(page);

    // 5. EMPLOYEE aynı giriş ekranından (zorunlu şifre değişimi yok).
    await signIn(page, employee);
    // 6. Yeni başvuru: VİZE DANIŞMANLIK → Amerika Vizesi → Emekli; evrak listesi katalogdan.
    await page.goto("/dashboard/applications/new");
    await page.locator("#application-firstName").fill("Ece");
    await page.locator("#application-lastName").fill("Kaya");
    await page.locator("#application-phone").fill("0532 765 43 21");
    await page.locator("#application-email").fill(`ece.${tag}@example.invalid`);
    await chooseOption(page, page.locator("#application-serviceKey"), "VİZE DANIŞMANLIK");
    await chooseOption(page, page.locator("#application-serviceKey-1"), "Amerika Vizesi");
    await chooseOption(page, page.locator("#application-serviceKey-2"), "Emekli");
    await expect(page.getByTestId("service-preview").locator("summary")).toContainText(
      `(${documents.length})`,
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
      await expect(staffDocs.nth(index).getByTestId("review-actions")).toBeVisible();
      await staffDocs.nth(index).getByRole("button", { name: "Onayla" }).click();
      await confirm(page, "Onayla");
      await expect(staffDocs.nth(index)).toHaveAttribute("data-review-mark", "approved");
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
    await expect(staffDocs.nth(revised)).toHaveAttribute("data-review-mark", "rejected");
    await page.locator('[data-action="REQUEST_REVISION"]').click();
    await confirm(page, "Düzeltmeye Gönder");
    await expect(page.getByTestId("application-summary")).toContainText("Düzeltme Bekleniyor");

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

    // 16. EMPLOYEE yeni dosyayı onaylar → son onayla otomatik DS-160 (OD-36).
    await page.reload();
    await expect(staffDocs.nth(revised).getByTestId("staff-active-file")).toContainText(
      "kimlik-v2.pdf",
    );
    await expect(staffDocs.nth(revised)).toHaveAttribute("data-review-mark", "pending");
    await staffDocs.nth(revised).getByRole("button", { name: "Onayla" }).click();
    await confirm(page, "Onayla");
    await expect(page.getByTestId("application-summary")).toContainText("DS-160");
    // 17. DS-160 ekranı: CEAC bağlantısı, ön bilgi formu.
    const workspace = page.getByTestId("stage-workspace");
    await expect(workspace.getByTestId("ceac-link")).toHaveAttribute(
      "href",
      "https://ceac.state.gov/genniv/",
    );
    await expect(workspace.getByTestId("ceac-link")).toHaveAttribute("target", "_blank");
    // Müşteriye ait evraklar artık ana alanda değil — yan panelde düğme + modal (D-170; ekran sadeliği).
    await expect(workspace.getByTestId("customer-documents")).toHaveCount(0);
    const docsTrigger = page.getByTestId("customer-documents-trigger");
    await expect(docsTrigger).toContainText(`(${required.length})`);
    await docsTrigger.click();
    const docsDialog = page.getByRole("dialog", { name: "Müşteriye ait evraklar" });
    await expect(
      docsDialog.getByTestId("customer-documents-list").getByRole("listitem"),
    ).toHaveCount(required.length);
    await docsDialog.getByRole("button", { name: "Kapat" }).click();
    await expect(docsDialog).toBeHidden();
    // Eğitim videosu kapağı → modal; dosya henüz repoda değilse nazik "yakında" mesajı gösterilir.
    await workspace.getByTestId("training-video-trigger").click();
    const videoDialog = page.getByRole("dialog", { name: "DS-160 Eğitim Videosu" });
    await expect(videoDialog).toBeVisible();
    await expect(
      videoDialog.getByTestId("training-video-player").or(videoDialog.getByText("Video yakında")),
    ).toBeVisible();
    await videoDialog.getByRole("button", { name: "Kapat" }).click();
    await expect(videoDialog).toBeHidden();
    await expect(page.locator('[data-action="COMPLETE_DS160"]')).toBeDisabled();
    // 18. Onay belgesi (PDF) yüklenir → "Randevu Hesabı Aşamasına Geç".
    const confirmation = workspace.getByTestId("ds160-confirmation");
    await confirmation.getByTestId("pdf-upload-input").setInputFiles({
      name: "ds160-onay.pdf",
      mimeType: "application/pdf",
      buffer: fixtures.valid(),
    });
    await expect(confirmation.getByTestId("ds160-confirmation-file")).toContainText(
      "ds160-onay.pdf",
      { timeout: 30_000 },
    );
    await page.locator('[data-action="COMPLETE_DS160"]').click();
    await confirm(page, "Randevu Hesabı Aşamasına Geç");
    await expect(page.getByTestId("application-summary")).toContainText("Randevu Hesabı");
    // Randevu Hesabı ekranı (OD-37): randevu sistemi bağlantısı yeni sekmede; onay belgesi salt indirme.
    const accountStage = page.getByTestId("stage-workspace");
    await expect(accountStage).toHaveAttribute("data-stage", "APPOINTMENT_ACCOUNT");
    const system = accountStage.getByTestId("appointment-system-link");
    await expect(system).toHaveAttribute("href", /^https:\/\/atlasauth\.b2clogin\.com\//);
    await expect(system).toHaveAttribute("target", "_blank");
    await expect(system).toHaveAttribute("rel", /noreferrer/);
    // D-175: DS-160'tan sonra onay belgesi burada değil, müşteriye ait evraklar modalında.
    await expect(accountStage.getByTestId("ds160-confirmation")).toHaveCount(0);
    await docsTrigger.click();
    await expect(docsDialog.getByTestId("customer-documents-list")).toContainText("ds160-onay.pdf");
    await docsDialog.getByRole("button", { name: "Kapat" }).click();
    await expect(docsDialog).toBeHidden();
    await shot(page, testInfo, "staff-appointment-account");

    // 19. Müşteri güncel süreci salt okunur görür; onay belgesini indirebilir; bağlantı hâlâ geçerli.
    await openCustomerLink(customer, token);
    await expect(customer).toHaveURL(/\/portal\/[A-Za-z0-9_-]{22}$/);
    await expect(customer.getByTestId("portal-status-message")).toContainText(
      "Randevu hesabınız danışmanlarımız tarafından oluşturuluyor.",
    );
    await expect(customer.getByTestId("portal-staff-documents")).toContainText(
      "DS-160 Onay Belgesi",
    );
    await expect(customer.getByTestId("portal-staff-file")).toContainText("ds160-onay.pdf");
    await expect(customer.getByTestId("pdf-upload")).toHaveCount(0);
    await expect(customer.getByTestId("submit-panel")).toHaveCount(0);
    await expect(customer.getByRole("button", { name: "Kaldır" })).toHaveCount(0);
    await expect(customer.getByTestId("process-steps").locator('[data-state="done"]')).toHaveCount(
      4,
    );
    await expect(customer.getByTestId("portal-timeline")).toHaveCount(0); // OD-33
    await shot(customer, testInfo, "customer-appointment-account");

    // 20. Personel hesabı oluşturduğunu onaylar → Vize Harcı (içeriği sonra tanımlanacak).
    await page.locator('[data-action="COMPLETE_APPOINTMENT_ACCOUNT"]').click();
    await confirm(page, "Vize Harcı Aşamasına Geç");
    await expect(page.getByTestId("application-summary")).toContainText("Vize Harcı");
    await expect(page.getByTestId("stage-workspace")).toHaveAttribute("data-stage", "VISA_FEE");

    // Bütünlük: dosya versiyonları, kararlar, başvuru durumu, bağlantı.
    const db = await connect(resolveDatabaseUrls().runtime, "cs-global-e2e-main");
    try {
      const files = await db.query<{ title: string; status: string; version_number: number }>(
        `SELECT r.title, f.status, f.version_number FROM application_document_files f
           JOIN application_document_requirements r ON r.id = f.requirement_id
          WHERE f.application_id = $1 AND r.provided_by = 'CUSTOMER' ORDER BY r.sort_order, f.version_number`,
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
      const state = await db.query<{
        status: string;
        submitted: boolean;
        cancelled_from: string | null;
      }>(
        "SELECT status, submitted_at IS NOT NULL AS submitted, cancelled_from_status AS cancelled_from FROM applications WHERE id = $1",
        [applicationId],
      );
      expect(state.rows[0]).toEqual({
        status: "VISA_FEE",
        submitted: true,
        cancelled_from: null,
      });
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
