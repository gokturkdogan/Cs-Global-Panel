/**
 * pnpm ops:upload-staging-cleanup [--apply]
 *
 * PHASE 12.2 (D-156): parçalı yükleme staging'inin sınırlı elle temizliği (ücretli cron/worker yok; aynı
 * temizlik her yeni parçalı yükleme başlatmasında fırsatçı olarak da çalışır). Varsayılan dry-run (yalnızca
 * sayar). `--apply`:
 *  1. Süresi dolmuş AÇIK oturumlar → EXPIRED; parça içerikleri silinir; dosya adı NULL.
 *  2. Saklama süresi (24 saat) geçmiş SONLANMIŞ oturum metadata'sı silinir (dosya adı zaten yoktur).
 * Tamamlanmakta olan (FINALIZING) oturumlara DOKUNULMAZ — yalnızca sayılır; dosya kaydıyla yakınsama
 * uygulama içinde (durum sorgusu / başlatma) yapılır. `storage_write_attempts` ve dosya kayıtlarına hiç
 * dokunulmaz (UNKNOWN/IN_PROGRESS korunur, BR-47). Kilitli satırlar atlanır. Kimlik, dosya adı veya içerik
 * yazdırılmaz (yalnızca sayılar). Çalışma zamanı rolüyle çalışır.
 */
import type pg from "pg";

import { connect, loadLocalEnv, resolveDatabaseUrls, runCli } from "../db/lib.ts";

const BATCH = 50;
const MAX_BATCHES = 20;
const RETENTION_SECONDS = 24 * 60 * 60;
const LEASE_SECONDS = 10 * 60;

type Client = Pick<pg.ClientBase, "query">;

async function counts(client: Client) {
  return (
    await client.query<{ expiredOpen: number; staleFinalizing: number; purgeable: number }>(
      `SELECT count(*) FILTER (WHERE state = 'OPEN' AND expires_at <= now())::int AS "expiredOpen",
              count(*) FILTER (WHERE state = 'FINALIZING'
                                 AND claimed_at <= now() - make_interval(secs => $1))::int AS "staleFinalizing",
              count(*) FILTER (WHERE state IN ('COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED')
                                 AND finished_at <= now() - make_interval(secs => $2))::int AS "purgeable"
         FROM upload_sessions`,
      [LEASE_SECONDS, RETENTION_SECONDS],
    )
  ).rows[0]!;
}

async function expireBatch(client: Client): Promise<number> {
  await client.query("BEGIN");
  try {
    const ids = (
      await client.query<{ id: string }>(
        `SELECT id FROM upload_sessions WHERE state = 'OPEN' AND expires_at <= now()
          ORDER BY expires_at LIMIT $1 FOR UPDATE SKIP LOCKED`,
        [BATCH],
      )
    ).rows.map((row) => row.id);
    if (ids.length > 0) {
      await client.query("DELETE FROM upload_session_chunks WHERE session_id = ANY($1::uuid[])", [
        ids,
      ]);
      await client.query(
        `UPDATE upload_sessions SET state = 'EXPIRED', result_code = 'EXPIRED', filename = NULL, finished_at = now()
          WHERE id = ANY($1::uuid[])`,
        [ids],
      );
    }
    await client.query("COMMIT");
    return ids.length;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function purgeBatch(client: Client): Promise<number> {
  const result = await client.query(
    `DELETE FROM upload_sessions WHERE id IN (
       SELECT id FROM upload_sessions
        WHERE state IN ('COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED')
          AND finished_at <= now() - make_interval(secs => $1)
        LIMIT $2 FOR UPDATE SKIP LOCKED)`,
    [RETENTION_SECONDS, BATCH],
  );
  return result.rowCount ?? 0;
}

export async function cleanupUploadStaging(client: Client, apply: boolean) {
  const before = await counts(client);
  let expired = 0;
  let purged = 0;
  if (apply) {
    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const removed = await expireBatch(client);
      expired += removed;
      if (removed < BATCH) break;
    }
    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const removed = await purgeBatch(client);
      purged += removed;
      if (removed < BATCH) break;
    }
  }
  return { ...before, expired, purged, applied: apply };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await runCli("ops:upload-staging-cleanup", async () => {
    loadLocalEnv();
    const apply = process.argv.slice(2).includes("--apply");
    const client = await connect(resolveDatabaseUrls().runtime, "cs-global-upload-staging-cleanup");
    try {
      console.log(JSON.stringify(await cleanupUploadStaging(client, apply)));
    } finally {
      await client.end();
    }
  });
}
