import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { guardSharedDatabaseClient, SharedDatabaseWriteError } from "../support/db-guard";
import { isIsolatedTestDatabase, ISOLATION_SKIP_REASON } from "../support/isolation";
import { connectRuntime } from "./helpers";

/**
 * PHASE 10.2 (D-129) — ortak veritabanı korumasının GERÇEK PostgreSQL'de negatif testi. Koruma burada
 * izole bağlantıya bilinçli olarak uygulanır (Neon'da yazma denemesi yapılmaz): korunan istemciyle yapılan
 * yazmalar kalıcı olmamalıdır.
 */
describe.runIf(isIsolatedTestDatabase())(
  `test izolasyonu koruması — ${ISOLATION_SKIP_REASON}`,
  () => {
    let raw: pg.Client;
    let guarded: pg.Client;
    beforeAll(async () => {
      raw = await connectRuntime();
      guarded = guardSharedDatabaseClient(await connectRuntime());
    });
    afterAll(async () => {
      await raw.end();
      await guarded.end();
    });
    // Hedef: runtime rolünün INSERT yetkisi olup DELETE yetkisi olmayan bir tablo (gerçek yılla çakışmayan satır).
    const markerCount = async () =>
      Number(
        (
          await raw.query<{ n: string }>(
            "SELECT count(*) AS n FROM application_number_counters WHERE year = 2999",
          )
        ).rows[0]!.n,
      );
    const insertMarker =
      "INSERT INTO application_number_counters (year, last_value) VALUES (2999, 1)";

    it("transaction dışı INSERT kalıcı olmaz; yazma içeren COMMIT reddedilir; okuma etkilenmez", async () => {
      expect(await markerCount()).toBe(0);
      await guarded.query(insertMarker);
      expect(await markerCount()).toBe(0);

      await guarded.query("BEGIN");
      await guarded.query(insertMarker);
      await expect(guarded.query("COMMIT")).rejects.toBeInstanceOf(SharedDatabaseWriteError);
      expect(await markerCount()).toBe(0);

      // Yetki hatası davranışı korunur (42501), bağlantı kullanılabilir kalır.
      await expect(
        guarded.query("DELETE FROM application_number_counters WHERE year = 2999"),
      ).rejects.toMatchObject({ code: "42501" });
      expect((await guarded.query<{ one: number }>("SELECT 1 AS one")).rows[0]!.one).toBe(1);
    });
  },
);
