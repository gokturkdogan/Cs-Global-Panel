import type pg from "pg";

/**
 * PHASE 12.2: global staging bütçesi (32 MiB) tüm paralel E2E worker'larında ORTAKTIR — ürün davranışı
 * (aşılırsa CAPACITY). Parçalı yükleme yapan testler, test veritabanında oturum düzeyindeki danışma
 * kilitleriyle kurulan 3 yuvalı bir semafor kullanır: 3 × en büyük oturum (10 485 760) = 31,5 MB < 32 MiB.
 * Kilit test bağlantısı kapanınca bırakılır. Uygulamaya test kodu/bypass eklenmez.
 */
const BASE_KEY = 1_220_012_100;
const SLOTS = 3;

async function tryAcquire(db: pg.ClientBase): Promise<number | null> {
  for (let slot = 0; slot < SLOTS; slot += 1) {
    const row = (
      await db.query<{ ok: boolean }>("SELECT pg_try_advisory_lock($1) AS ok", [BASE_KEY + slot])
    ).rows[0];
    if (row?.ok) return slot;
  }
  return null;
}

/** Bir yuva alır ve bağlantı kapanana (veya `release` çağrılana) kadar tutar. */
export async function acquireStagingSlot(db: pg.ClientBase): Promise<() => Promise<void>> {
  for (;;) {
    const slot = await tryAcquire(db);
    if (slot !== null) {
      return async () => {
        await db.query("SELECT pg_advisory_unlock($1)", [BASE_KEY + slot]);
      };
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}
