import "server-only";

import { and, eq } from "drizzle-orm";

import type { Database } from "@/server/db/client";
import { applicationDocumentFiles as files } from "@/server/db/schema";
import { getStorageQuota } from "@/server/storage/factory";
import { capacityOf, readStorageUsage, type StorageCapacity } from "@/server/storage/quota";

/**
 * Personel dosya okumaları. Yalnızca PostgreSQL metadata'sı — sayfa açılışında storage'a istek yapılmaz
 * (PHASE 08 §22). Panel yalnızca evrak başına ACTIVE dosyayı gösterir (D-166: geçmiş/versiyon yok).
 */

export type StaffActiveFile = {
  readonly id: string;
  readonly filename: string;
};

export async function getActiveFiles(
  db: Pick<Database, "select">,
  applicationId: string,
): Promise<ReadonlyMap<string, StaffActiveFile>> {
  const rows = await db
    .select({ id: files.id, requirementId: files.requirementId, filename: files.originalFilename })
    .from(files)
    .where(and(eq(files.applicationId, applicationId), eq(files.status, "ACTIVE")));
  return new Map(rows.map((row) => [row.requirementId, { id: row.id, filename: row.filename }]));
}

/** Dashboard kapasite bileşeni (yalnızca DB; yapılandırma yoksa `null`). */
export async function getStorageCapacity(
  db: Pick<Database, "select">,
): Promise<StorageCapacity | null> {
  let quota;
  try {
    quota = getStorageQuota();
  } catch {
    return null;
  }
  return capacityOf(await readStorageUsage(db), quota);
}
