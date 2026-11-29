import type { Locator, Page } from "@playwright/test";

import { expect } from "./fixtures";

/**
 * PHASE 13.1: özel form bileşenlerini kullanıcı gibi kullanır (uygulamada test kancası yok).
 * - Select (Radix): tetikleyici `role="combobox"` → açılan listede `role="option"`.
 * - Tarih seçici: tetikleyici → takvim `role="grid"`; ay gezinmesi düğmelerle, gün erişilebilir adıyla.
 */
export async function chooseOption(page: Page, trigger: Locator, label: string): Promise<void> {
  await trigger.click();
  const listbox = page.getByRole("listbox");
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: label, exact: true }).click();
  await expect(listbox).toBeHidden();
  await expect(trigger).toContainText(label);
}

const MONTHS = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
];

/** `yyyy-mm-dd` tarihini takvimden seçer. */
export async function pickDate(page: Page, trigger: Locator, iso: string): Promise<void> {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  await trigger.click();
  const dialog = page.getByRole("dialog").filter({ has: page.getByRole("grid") });
  await expect(dialog).toBeVisible();
  const caption = dialog.locator("[id$='-calendar-label']");
  for (let guard = 0; guard < 240; guard += 1) {
    const [name, year] = (await caption.innerText()).trim().split(/\s+/) as [string, string];
    const diff = (y - Number(year)) * 12 + (m - 1 - MONTHS.indexOf(name));
    if (diff === 0) break;
    await dialog.getByRole("button", { name: diff > 0 ? "Sonraki ay" : "Önceki ay" }).click();
  }
  await dialog.getByRole("button", { name: new RegExp(`^${d} ${MONTHS[m - 1]} ${y}\\b`) }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toContainText(
    `${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}.${y}`,
  );
}
