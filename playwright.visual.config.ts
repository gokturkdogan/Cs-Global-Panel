import { defineConfig, devices } from "@playwright/test";

import base from "./playwright.config";

/**
 * Görsel inceleme (PHASE 13.1): yalnızca izole geçici veritabanında, sentetik veriyle ekran görüntüsü alır
 * (`pnpm visual:isolated`, `VISUAL_STAGE=before|after`). Normal E2E paketinin parçası değildir (ayrı testDir →
 * atlanan test sayısını etkilemez). Bağlantı/token alanları maskelenir; çıktı `screenshots/` (git dışı).
 */
export default defineConfig({
  ...base,
  testDir: "./tests/visual",
  fullyParallel: false,
  workers: 1,
  projects: [
    {
      name: "Desktop Chrome",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    { name: "Mobile Chrome", use: { ...devices["Pixel 7"] } },
  ],
});
