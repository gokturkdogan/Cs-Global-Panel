import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";

import {
  UPLOAD_CHUNK_NONCE_BYTES,
  UPLOAD_CHUNK_OVERHEAD_BYTES,
  UPLOAD_CHUNK_PLAINTEXT_BYTES,
  UPLOAD_CHUNK_TAG_BYTES,
  UPLOAD_FINALIZE_LEASE_SECONDS,
  UPLOAD_SESSION_RETENTION_SECONDS,
  UPLOAD_STAGING_GLOBAL_MAX_BYTES,
  UPLOAD_STAGING_TTL_SECONDS,
} from "@/config/constants";
import type { UploadSessionResultCode, UploadSessionState } from "@/config/statuses";
import type { Database } from "@/server/db/client";
import { pgErrorCode } from "@/server/db/errors";
import {
  applicationDocumentFiles as files,
  applicationDocumentRequirements as requirements,
  uploadSessionChunks as chunks,
  uploadSessions as sessions,
} from "@/server/db/schema";
import type { StorageQuota } from "@/server/env";
import type { PdfRejection } from "@/server/pdf/pdf-checks";

import {
  chunkLayout,
  expectedChunkSize,
  sealedChunkSize,
  stagedBytesFor,
} from "./domain/chunk-layout";
import { canUploadDocument } from "./domain/upload-rules";
import { openChunk } from "./staging-cipher";
import {
  customerStillAllowed,
  precheckUpload,
  readTarget,
  uploadDocumentFile,
  type FileActor,
  type UploadDeps,
  type UploadFailureCode,
  type UploadResult,
} from "./service";

/**
 * Parçalı PDF yüklemesi (PHASE 12.2, D-152…D-156). Serverless gövde sınırı (Vercel 4,5 MB) nedeniyle
 * > 4 000 000 baytlık PDF'ler ayrı HTTP istekleriyle en fazla 3 parça hâlinde gelir; parçalar geçici olarak
 * Neon'da (`upload_session_chunks`, bytea) ŞİFRELİ tutulur (D-153: tarayıcıda oturuma özgü geçici AES-256-GCM
 * anahtarı, parça başına nonce, AAD = oturum/indeks/boyut; anahtar DB'ye hiç yazılmaz, yalnızca tamamlama
 * isteğinde gelir). Tamamlamada parçalar doğrulanarak çözülür, sırayla birleştirilir ve MEVCUT yükleme akışına (`uploadDocumentFile`: tam doğrulama → rezervasyon → yazım çiti → TEK PUT → aktivasyon →
 * audit) verilir; B2 multipart, presigned URL, CORS veya ek yetki yoktur.
 *
 * Güvenlik:
 * - Oturum kimliği YETKİ DEĞİLDİR: her işlemde kimlik çağıran route'ta yeniden çözülür ve oturum aktöre
 *   (personel kullanıcısı / müşteri token'ı) + başvuru + evraka bağlı sorgulanır; eşleşmeyen → bulunamadı.
 * - Müşteri: token iptali/oturum süresi her işlemde (`customerStillAllowed`) — iptal edilen bağlantının
 *   açık oturumu iptal edilir.
 * - Silme talebi açık oturumları aynı transaction'da iptal eder ve parçalarını siler; tamamlanmakta olan
 *   oturum mevcut rezervasyon/yazım çitine takılır (D-121…D-123).
 * - Tamamlama talebi atomiktir (OPEN → FINALIZING, satır kilidi): eşzamanlı ikinci talep PUT üretemez.
 *   Rezervasyon oturum satırını yeniden kilitleyip FINALIZING + ayrılan dosya kimliğini doğrular (çit) →
 *   yakınsama ile başarısız sayılmış oturumun duraklamış tamamlayıcısı dosya kaydı/PUT üretemez.
 * - Yalnızca son yükleme olayı audit'lenir (mevcut akış); parça/oturum işlemleri audit üretmez.
 * Kilit sırası: applications → application_document_requirements → upload_sessions → (bütçe kilidi) →
 * application_document_files → storage_quota_state. Parça işlemleri yalnızca oturum satırını kilitler;
 * başka oturumların temizliği `SKIP LOCKED` ile yapılır (kimseyi beklemez).
 */

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Runner = Pick<Database, "select" | "update" | "delete">;

/** Global staging bütçesi için transaction düzeyinde danışma kilidi anahtarı (yalnızca başlatma alır). */
const STAGING_BUDGET_LOCK = 1_220_012;
/** Bir temizlik çağrısında işlenecek en fazla oturum (fırsatçı temizlik sınırlı kalır). */
const MAINTENANCE_BATCH = 50;

export type SessionFailureCode =
  | UploadFailureCode
  | "VALIDATION"
  | "CAPACITY"
  | "EXPIRED"
  | "CANCELLED"
  | "FINALIZING"
  | "SESSION_CLOSED"
  | "CHUNK_CONFLICT"
  | "INCOMPLETE"
  | "TRANSFER_MISMATCH";

export type SessionFailure = {
  readonly ok: false;
  readonly code: SessionFailureCode;
  readonly pdfReason?: PdfRejection;
  readonly receivedChunks?: readonly number[];
};

const fail = (
  code: SessionFailureCode,
  extra: { pdfReason?: PdfRejection; receivedChunks?: readonly number[] } = {},
): SessionFailure => ({ ok: false, code, ...extra });

type SessionRow = {
  readonly id: string;
  readonly applicationId: string;
  readonly state: UploadSessionState;
  readonly expectedVersion: number;
  readonly filename: string | null;
  readonly declaredSizeBytes: number;
  readonly chunkCount: number;
  readonly sha256: string;
  readonly fileId: string | null;
  readonly resultCode: UploadSessionResultCode | null;
  readonly resultPdfReason: PdfRejection | null;
  readonly expired: boolean;
  readonly leaseExpired: boolean;
};

const sessionColumns = {
  id: sessions.id,
  applicationId: sessions.applicationId,
  state: sessions.state,
  expectedVersion: sessions.expectedVersion,
  filename: sessions.filename,
  declaredSizeBytes: sessions.declaredSizeBytes,
  chunkCount: sessions.chunkCount,
  sha256: sessions.sha256,
  fileId: sessions.fileId,
  resultCode: sessions.resultCode,
  resultPdfReason: sessions.resultPdfReason,
  expired: sql<boolean>`${sessions.expiresAt} <= now()`,
  leaseExpired: sql<boolean>`coalesce(${sessions.claimedAt} <= now() - make_interval(secs => ${UPLOAD_FINALIZE_LEASE_SECONDS}), false)`,
};

/** Aktör bağı: personel → kendi kullanıcı kimliği; müşteri → kendi token'ı + oturum başvurusu. */
function boundTo(actor: FileActor) {
  return actor.kind === "STAFF"
    ? and(eq(sessions.actorType, "USER"), eq(sessions.actorUserId, actor.userId))
    : and(
        eq(sessions.actorType, "CUSTOMER"),
        eq(sessions.actorAccessTokenId, actor.tokenId),
        eq(sessions.applicationId, actor.applicationId),
      );
}

function actorColumns(actor: FileActor) {
  return actor.kind === "STAFF"
    ? ({ actorType: "USER", actorUserId: actor.userId } as const)
    : ({ actorType: "CUSTOMER", actorAccessTokenId: actor.tokenId } as const);
}

type SessionRef = { readonly requirementId: string; readonly sessionId: string };

async function selectSession(
  tx: Pick<Database, "select">,
  actor: FileActor,
  ref: SessionRef,
  lock: boolean,
): Promise<SessionRow | undefined> {
  const query = tx
    .select(sessionColumns)
    .from(sessions)
    .where(
      and(
        eq(sessions.id, ref.sessionId),
        eq(sessions.requirementId, ref.requirementId),
        boundTo(actor),
      ),
    );
  const [row] = lock ? await query.for("update") : await query.limit(1);
  return row;
}

/**
 * Oturumu sonlandırır: parçalar silinir, dosya adı NULL yapılır (kişisel veri azaltma), sonuç kodu yazılır.
 * Çağıran oturum satırını kilitlemiş olmalıdır.
 */
async function finish(
  tx: Runner,
  sessionIds: readonly string[],
  state: "COMPLETED" | "FAILED" | "CANCELLED" | "EXPIRED",
  code: UploadSessionResultCode | null,
  pdfReason: PdfRejection | null = null,
): Promise<void> {
  if (sessionIds.length === 0) return;
  await tx.delete(chunks).where(inArray(chunks.sessionId, [...sessionIds]));
  await tx
    .update(sessions)
    .set({
      state,
      resultCode: code,
      resultPdfReason: pdfReason,
      filename: null,
      finishedAt: sql`now()`,
    })
    .where(inArray(sessions.id, [...sessionIds]));
}

const SESSION_CODE_TO_FAILURE: Partial<Record<UploadSessionResultCode, SessionFailureCode>> = {
  EXPIRED: "EXPIRED",
  USER_CANCELLED: "CANCELLED",
  SUPERSEDED: "CANCELLED",
  APPLICATION_DELETION: "NOT_FOUND",
  ACCESS_REVOKED: "ACCESS_ENDED",
  TRANSFER_MISMATCH: "TRANSFER_MISMATCH",
  FINALIZE_ABANDONED: "STORAGE_UNAVAILABLE",
};

/** Sonlanmış/tamamlanmakta olan oturumun istemciye dönecek kodu (OPEN → null). */
function closedSessionFailure(row: SessionRow): SessionFailure | null {
  if (row.state === "OPEN") return null;
  if (row.state === "FINALIZING") return fail("FINALIZING");
  if (row.state === "COMPLETED") return fail("SESSION_CLOSED");
  const code = row.resultCode ?? "INTERNAL";
  const mapped = SESSION_CODE_TO_FAILURE[code] ?? (code as UploadFailureCode);
  return fail(mapped, row.resultPdfReason ? { pdfReason: row.resultPdfReason } : {});
}

/** Süresi dolmuş açık oturumlar (kilitli olanlar atlanır — o işlem kendisi sonlandırır). */
async function expireOpenSessions(tx: Tx): Promise<number> {
  const rows = await tx
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.state, "OPEN"), lte(sessions.expiresAt, sql`now()`)))
    .orderBy(asc(sessions.expiresAt))
    .limit(MAINTENANCE_BATCH)
    .for("update", { skipLocked: true });
  await finish(
    tx,
    rows.map((row) => row.id),
    "EXPIRED",
    "EXPIRED",
  );
  return rows.length;
}

// ---------------------------------------------------------------- Başlatma

export type InitUploadInput = {
  readonly requirementId: string;
  readonly expectedVersion: number;
  readonly sizeBytes: number;
  /** İstemcinin tüm dosya için hesapladığı SHA-256 (hex); tamamlamada sunucu kendi değeriyle karşılaştırır. */
  readonly sha256: string;
  /** Sanitize edilmiş görünen ad. */
  readonly filename: string;
};

export type InitUploadResult =
  | {
      readonly ok: true;
      readonly sessionId: string;
      readonly chunkSize: number;
      readonly chunkCount: number;
      readonly expiresAt: string;
    }
  | SessionFailure;

/**
 * Parçalı yükleme oturumu açar. Yetki, kapsam, durum (BR-44), sürüm (`expectedVersion`), devam eden yükleme
 * (BR-43), depolama kotası ve global staging bütçesi kontrol edilir; parça sayısı sunucuda hesaplanır.
 * Aynı aktörün aynı başvurudaki önceki AÇIK oturumu (ör. kapatılan sekme) iptal edilir — aktör + başvuru
 * başına tek etkin oturum; tamamlanmakta olan varsa yeni oturum açılmaz.
 */
export async function initUploadSession(
  deps: { readonly db: Database; readonly quota: StorageQuota },
  actor: FileActor,
  input: InitUploadInput,
): Promise<InitUploadResult> {
  const layout = chunkLayout(input.sizeBytes);
  if (layout === null) return fail("VALIDATION");
  const early = await precheckUpload(deps, actor, input);
  if (early !== null && !early.ok) return fail(early.code);

  let result: InitUploadResult;
  try {
    result = await deps.db.transaction(async (tx): Promise<InitUploadResult> => {
      const target = await readTarget(tx, actor, input.requirementId, true);
      if (target === null || target.deletionRequested) return fail("NOT_FOUND");
      if (!(await customerStillAllowed(tx, actor))) return fail("ACCESS_ENDED");
      const uploader = actor.kind === "CUSTOMER" ? "CUSTOMER" : "STAFF";
      if (!canUploadDocument(uploader, target.applicationStatus, target.documentStatus)) {
        return fail("NOT_ALLOWED");
      }
      if (target.version !== input.expectedVersion) return fail("CONFLICT");
      const pending = await tx
        .select({ id: files.id })
        .from(files)
        .where(
          and(
            eq(files.requirementId, input.requirementId),
            inArray(files.status, ["UPLOAD_PENDING", "VALIDATING"]),
            sql`${files.uploadExpiresAt} > now()`,
          ),
        )
        .limit(1);
      if (pending.length > 0) return fail("UPLOAD_IN_PROGRESS");

      const mine = await tx
        .select(sessionColumns)
        .from(sessions)
        .where(
          and(
            eq(sessions.applicationId, target.applicationId),
            boundTo(actor),
            inArray(sessions.state, ["OPEN", "FINALIZING"]),
          ),
        )
        .for("update");
      // Kirası geçmiş FINALIZING (ör. süreç durdu, istemci oturum kimliğini kaybetti) burada dosya kaydının
      // gerçek durumuyla yakınsar — aksi hâlde aktörün yeni yüklemesi elle temizliğe kadar engellenirdi.
      // Kira süresi kanıt değildir: dosya kaydı varsa ona göre karar verilir (UNKNOWN girişimlere dokunulmaz).
      for (const row of mine) {
        if (row.state === "FINALIZING" && row.leaseExpired) await resolveFinalizing(tx, row, null);
      }
      const active =
        mine.length === 0
          ? []
          : await tx
              .select({ id: sessions.id, state: sessions.state })
              .from(sessions)
              .where(
                and(
                  inArray(
                    sessions.id,
                    mine.map((row) => row.id),
                  ),
                  inArray(sessions.state, ["OPEN", "FINALIZING"]),
                ),
              );
      if (active.some((row) => row.state === "FINALIZING")) return fail("UPLOAD_IN_PROGRESS");
      await finish(
        tx,
        active.map((row) => row.id),
        "CANCELLED",
        "SUPERSEDED",
      );

      // Global bütçe (32 MiB): tüm AÇIK oturumların saklanacak ŞİFRELİ bayt toplamı (beyan edilen boyut +
      // parça başına nonce/etiket). Süresi dolmuş açık oturumlar önce sonlandırılır (parçaları silinir) —
      // dolmuş oturumlar kapasiteyi kalıcı olarak dolduramaz; o an kilitli olan (parçası yazılan) atlanır ve
      // toplamda kalır (fiziksel staging bu toplamı aşamaz). Danışma kilidi başlatmaları sıralar.
      const stagedBytes = stagedBytesFor(input.sizeBytes)!;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${STAGING_BUDGET_LOCK})`);
      await expireOpenSessions(tx);
      const [budget] = await tx
        .select({
          total: sql<string>`coalesce(sum(${sessions.declaredSizeBytes} + ${sessions.chunkCount} * ${UPLOAD_CHUNK_OVERHEAD_BYTES}), 0)::text`,
        })
        .from(sessions)
        .where(eq(sessions.state, "OPEN"));
      if (Number(budget?.total ?? 0) + stagedBytes > UPLOAD_STAGING_GLOBAL_MAX_BYTES) {
        return fail("CAPACITY");
      }

      const sessionId = randomUUID();
      const [created] = await tx
        .insert(sessions)
        .values({
          id: sessionId,
          applicationId: target.applicationId,
          requirementId: input.requirementId,
          ...actorColumns(actor),
          expectedVersion: input.expectedVersion,
          filename: input.filename,
          declaredSizeBytes: input.sizeBytes,
          chunkCount: layout.length,
          sha256: input.sha256,
          expiresAt: sql`now() + make_interval(secs => ${UPLOAD_STAGING_TTL_SECONDS})`,
        })
        .returning({ expiresAt: sessions.expiresAt });
      return {
        ok: true,
        sessionId,
        chunkSize: UPLOAD_CHUNK_PLAINTEXT_BYTES,
        chunkCount: layout.length,
        expiresAt: created!.expiresAt.toISOString(),
      };
    });
  } catch (error) {
    // Aynı aktörün eşzamanlı ikinci başlatması kısmi benzersiz indekse takılır.
    if (pgErrorCode(error) === "23505") return fail("UPLOAD_IN_PROGRESS");
    throw error;
  }
  if (result.ok) {
    await maintainUploadStaging(deps.db, { batch: 10 }).catch((error: unknown) => {
      console.error("[uploads] Fırsatçı staging temizliği başarısız", {
        code: pgErrorCode(error) ?? "unknown",
      });
    });
  }
  return result;
}

// ---------------------------------------------------------------- Parça

export type ChunkRef = SessionRef & { readonly chunkIndex: number };

export type ChunkInspection =
  | { readonly ok: true; readonly kind: "store"; readonly sizeBytes: number }
  | { readonly ok: true; readonly kind: "duplicate" }
  | SessionFailure;

/**
 * Gövde OKUNMADAN önce (kilitsiz) parça hedefini denetler: oturum aktöre bağlı ve açık mı, süre, erişim,
 * indeks ve beklenen ŞİFRELİ gövde uzunluğu (`sizeBytes` = düz metin dilim + 28). Aynı indeks zaten aynı
 * gövde özetiyle kayıtlıysa gövde okunmadan idempotent başarı (tekrar bayt eklenmez); farklı özet → ret.
 * Aynı kurallar yazımda kilit altında yeniden uygulanır.
 */
export async function inspectUploadChunk(
  db: Database,
  actor: FileActor,
  ref: ChunkRef,
  sha256: string,
): Promise<ChunkInspection> {
  const row = await selectSession(db, actor, ref, false);
  if (row === undefined) return fail("NOT_FOUND");
  const closed = closedSessionFailure(row);
  if (closed !== null) return closed;
  if (row.expired) {
    await expireSession(db, actor, ref);
    return fail("EXPIRED");
  }
  if (!(await customerStillAllowed(db, actor))) return fail("ACCESS_ENDED");
  const plainBytes = expectedChunkSize(row.declaredSizeBytes, ref.chunkIndex);
  if (plainBytes === null) return fail("VALIDATION");
  const [existing] = await db
    .select({ sha256: chunks.sha256 })
    .from(chunks)
    .where(and(eq(chunks.sessionId, row.id), eq(chunks.chunkIndex, ref.chunkIndex)))
    .limit(1);
  if (existing !== undefined) {
    return existing.sha256 === sha256 ? { ok: true, kind: "duplicate" } : fail("CHUNK_CONFLICT");
  }
  return { ok: true, kind: "store", sizeBytes: sealedChunkSize(plainBytes) };
}

async function expireSession(db: Database, actor: FileActor, ref: SessionRef): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await selectSession(tx, actor, ref, true);
    if (row?.state === "OPEN" && row.expired) await finish(tx, [row.id], "EXPIRED", "EXPIRED");
  });
}

export type ChunkStored =
  | {
      readonly ok: true;
      readonly receivedChunks: readonly number[];
      readonly chunkCount: number;
    }
  | SessionFailure;

/**
 * Şifreli parçayı kaydeder (kısa TX; oturum satırı kilitli). Gövde = nonce (12) ‖ şifreli metin ‖ etiket (16);
 * gerçek gövde uzunluğu ve sunucuda hesaplanan gövde SHA-256'sı çağıran tarafta doğrulanmıştır; burada oturum
 * durumu/süre/erişim/düzen yeniden doğrulanır. Sunucu anahtarı bu aşamada BİLMEZ — içerik (PDF imzası dahil)
 * tamamlamada, doğrulanmış şifre çözmeden sonra birleştirilmiş dosya üzerinde tam olarak doğrulanır.
 * Oturum içinde tekrar kullanılan nonce reddedilir (benzersiz indeks).
 */
export async function storeUploadChunk(
  db: Database,
  actor: FileActor,
  ref: ChunkRef,
  chunk: { readonly body: Uint8Array; readonly sha256: string },
): Promise<ChunkStored> {
  return db.transaction(async (tx): Promise<ChunkStored> => {
    const row = await selectSession(tx, actor, ref, true);
    if (row === undefined) return fail("NOT_FOUND");
    const closed = closedSessionFailure(row);
    if (closed !== null) return closed;
    if (row.expired) {
      await finish(tx, [row.id], "EXPIRED", "EXPIRED");
      return fail("EXPIRED");
    }
    if (!(await customerStillAllowed(tx, actor))) {
      await finish(tx, [row.id], "CANCELLED", "ACCESS_REVOKED");
      return fail("ACCESS_ENDED");
    }
    const plainBytes = expectedChunkSize(row.declaredSizeBytes, ref.chunkIndex);
    if (plainBytes === null || sealedChunkSize(plainBytes) !== chunk.body.byteLength) {
      return fail("VALIDATION");
    }
    const body = Buffer.from(chunk.body.buffer, chunk.body.byteOffset, chunk.body.byteLength);
    const inserted = await tx
      .insert(chunks)
      .values({
        sessionId: row.id,
        chunkIndex: ref.chunkIndex,
        sizeBytes: plainBytes,
        sha256: chunk.sha256,
        nonce: body.subarray(0, UPLOAD_CHUNK_NONCE_BYTES),
        content: body.subarray(UPLOAD_CHUNK_NONCE_BYTES),
      })
      .onConflictDoNothing()
      .returning({ index: chunks.chunkIndex });
    if (inserted.length === 0) {
      // Aynı indeks aynı gövdeyle → idempotent; farklı gövde veya başka parçanın nonce'u → çakışma.
      const [existing] = await tx
        .select({ sha256: chunks.sha256 })
        .from(chunks)
        .where(and(eq(chunks.sessionId, row.id), eq(chunks.chunkIndex, ref.chunkIndex)));
      if (existing?.sha256 !== chunk.sha256) return fail("CHUNK_CONFLICT");
    }
    return {
      ok: true,
      receivedChunks: await receivedChunks(tx, row.id),
      chunkCount: row.chunkCount,
    };
  });
}

async function receivedChunks(tx: Pick<Database, "select">, sessionId: string) {
  const rows = await tx
    .select({ index: chunks.chunkIndex })
    .from(chunks)
    .where(eq(chunks.sessionId, sessionId))
    .orderBy(asc(chunks.chunkIndex));
  return rows.map((row) => row.index);
}

// ---------------------------------------------------------------- Tamamlama

export type FinalizeResult = UploadResult | SessionFailure;

type Claim =
  | { readonly kind: "failed"; readonly failure: SessionFailure }
  | { readonly kind: "completed"; readonly fileId: string }
  | {
      readonly kind: "claimed";
      readonly fileId: string;
      readonly bytes: Uint8Array;
      readonly row: SessionRow;
    };

/**
 * Tamamlama: (1) atomik talep — oturum kilitli, OPEN ve süresi dolmamış, tüm parçalar beklenen düzende;
 * parçalar istemcinin bu istekte gönderdiği geçici anahtarla DOĞRULANARAK çözülür (AES-256-GCM, AAD =
 * oturum/indeks/boyut), birleştirilir ve boyut + sunucu SHA-256 = başlatmadaki beyan kontrol edilir (ağ
 * çağrısı yok; yalnızca CPU). Herhangi biri tutmazsa (yanlış anahtar, değiştirilmiş şifreli metin/etiket/
 * nonce, sıra değişimi, eksik/fazla bayt) oturum aynı TX'te FAILED olur ve parçalar silinir — ayrıntı
 * verilmez. Başarılıysa parçalar staging'den silinir, dosya kimliği ayrılır, OPEN → FINALIZING (eşzamanlı
 * ikinci talep yalnızca "devam ediyor" görür). (2) Mevcut yükleme akışı (tam PDF doğrulaması, rezervasyonda
 * yetki/durum/sürüm/değiştirme yeniden doğrulaması, kota, yazım çiti, TEK PUT, aktivasyon, audit). (3) Oturum
 * sonucu (dosya kaydına göre). Yanıt kaybolursa aynı istek veya durum sorgusu kayıtlı sonucu döndürür; ikinci
 * PUT yapılmaz. Anahtar hiçbir yere yazılmaz; sıfırlanması çağıranın sorumluluğundadır (en iyi çaba).
 */
export async function finalizeUploadSession(
  deps: UploadDeps,
  actor: FileActor,
  ref: SessionRef,
  key: Buffer,
): Promise<FinalizeResult> {
  const claim = await deps.db.transaction(async (tx): Promise<Claim> => {
    const row = await selectSession(tx, actor, ref, true);
    if (row === undefined) return { kind: "failed", failure: fail("NOT_FOUND") };
    if (row.state === "COMPLETED" && row.fileId !== null) {
      return { kind: "completed", fileId: row.fileId };
    }
    const closed = closedSessionFailure(row);
    if (closed !== null) return { kind: "failed", failure: closed };
    if (row.expired) {
      await finish(tx, [row.id], "EXPIRED", "EXPIRED");
      return { kind: "failed", failure: fail("EXPIRED") };
    }
    if (!(await customerStillAllowed(tx, actor))) {
      await finish(tx, [row.id], "CANCELLED", "ACCESS_REVOKED");
      return { kind: "failed", failure: fail("ACCESS_ENDED") };
    }
    const parts = await tx
      .select({
        index: chunks.chunkIndex,
        sizeBytes: chunks.sizeBytes,
        nonce: chunks.nonce,
        content: chunks.content,
      })
      .from(chunks)
      .where(eq(chunks.sessionId, row.id))
      .orderBy(asc(chunks.chunkIndex));
    const layout = chunkLayout(row.declaredSizeBytes) ?? [];
    const complete =
      layout.length === row.chunkCount &&
      parts.length === layout.length &&
      parts.every(
        (part, i) =>
          part.index === i &&
          part.sizeBytes === layout[i]!.size &&
          part.content.byteLength === part.sizeBytes + UPLOAD_CHUNK_TAG_BYTES,
      );
    if (!complete) {
      return {
        kind: "failed",
        failure: fail("INCOMPLETE", { receivedChunks: parts.map((part) => part.index) }),
      };
    }
    const bytes = new Uint8Array(row.declaredSizeBytes);
    let intact = true;
    for (const part of parts) {
      const slice = layout[part.index]!;
      const plain = openChunk(key, part.nonce, part.content, {
        sessionId: row.id,
        chunkIndex: part.index,
        chunkCount: row.chunkCount,
        chunkSize: slice.size,
        declaredSizeBytes: row.declaredSizeBytes,
      });
      if (plain === null) {
        intact = false;
        break;
      }
      bytes.set(plain, slice.offset);
    }
    if (!intact || createHash("sha256").update(bytes).digest("hex") !== row.sha256) {
      await finish(tx, [row.id], "FAILED", "TRANSFER_MISMATCH");
      return { kind: "failed", failure: fail("TRANSFER_MISMATCH") };
    }
    const fileId = randomUUID();
    await tx.delete(chunks).where(eq(chunks.sessionId, row.id));
    await tx
      .update(sessions)
      .set({ state: "FINALIZING", claimedAt: sql`now()`, fileId })
      .where(eq(sessions.id, row.id));
    return { kind: "claimed", fileId, bytes, row };
  });

  if (claim.kind === "failed") return claim.failure;
  if (claim.kind === "completed") return completedResult(deps.db, claim.fileId);

  const { row, fileId, bytes } = claim;
  const result = await uploadDocumentFile(
    {
      ...deps,
      reservationFence: async (tx) => {
        const held = await tx
          .select({ id: sessions.id })
          .from(sessions)
          .where(
            and(
              eq(sessions.id, row.id),
              eq(sessions.state, "FINALIZING"),
              eq(sessions.fileId, fileId),
            ),
          )
          .for("update");
        return held.length === 1;
      },
    },
    actor,
    {
      requirementId: ref.requirementId,
      expectedVersion: row.expectedVersion,
      filename: row.filename ?? "belge.pdf",
      bytes,
      fileId,
    },
  );
  await settleFinalizing(
    deps.db,
    row.id,
    result.ok ? null : { code: result.code, pdfReason: result.pdfReason },
  );
  return result;
}

async function completedResult(db: Database, fileId: string): Promise<FinalizeResult> {
  const [file] = await db
    .select({ versionNumber: files.versionNumber, documentStatus: requirements.status })
    .from(files)
    .innerJoin(requirements, eq(requirements.id, files.requirementId))
    .where(eq(files.id, fileId))
    .limit(1);
  if (file === undefined || file.versionNumber === null) return fail("SESSION_CLOSED");
  return {
    ok: true,
    fileId,
    versionNumber: file.versionNumber,
    documentStatus: file.documentStatus,
    replaced: file.versionNumber > 1,
  };
}

type FinalizeHint = { readonly code: UploadSessionResultCode; readonly pdfReason?: PdfRejection };

/**
 * FINALIZING oturumunu dosya kaydının GERÇEK durumuna göre sonlandırır (çağıran oturumu kilitlemiş olmalı).
 * - Dosya versiyonlandı (ACTIVE/SUPERSEDED/REMOVED) → COMPLETED.
 * - Dosya REJECTED/EXPIRED → FAILED.
 * - Dosya hâlâ yükleniyor (UPLOAD_PENDING) → süresi dolmadıysa dokunulmaz; dolduysa mevcut BR-43 kuralıyla
 *   EXPIRED yapılır (aktivasyon artık mümkün değildir; olası nesne teknik temizlikte versiyona özgü silinir;
 *   yazım girişimi kaydına DOKUNULMAZ — UNKNOWN/IN_PROGRESS korunur).
 * - Dosya kaydı yok: tamamlayıcının kendi sonucu (`hint`) varsa o; yoksa yalnızca kira süresi geçtiyse
 *   FAILED (rezervasyon çiti duraklamış tamamlayıcının sonradan kayıt oluşturmasını engeller).
 */
async function resolveFinalizing(tx: Tx, row: SessionRow, hint: FinalizeHint | null) {
  const [file] = row.fileId
    ? await tx
        .select({
          status: files.status,
          uploadExpired: sql<boolean>`${files.uploadExpiresAt} <= now()`,
        })
        .from(files)
        .where(eq(files.id, row.fileId))
        .for("update")
    : [];
  if (file === undefined) {
    if (hint !== null) await finish(tx, [row.id], "FAILED", hint.code, hint.pdfReason ?? null);
    else if (row.leaseExpired) await finish(tx, [row.id], "FAILED", "FINALIZE_ABANDONED");
    return;
  }
  if (file.status === "ACTIVE" || file.status === "SUPERSEDED" || file.status === "REMOVED") {
    await finish(tx, [row.id], "COMPLETED", null);
    return;
  }
  if (file.status === "REJECTED" || file.status === "EXPIRED") {
    const fallback = file.status === "REJECTED" ? "STATE_CHANGED" : "STORAGE_UNAVAILABLE";
    await finish(tx, [row.id], "FAILED", hint?.code ?? fallback, hint?.pdfReason ?? null);
    return;
  }
  if (file.uploadExpired) {
    await tx
      .update(files)
      .set({ status: "EXPIRED", endedAt: sql`now()` })
      .where(
        and(eq(files.id, row.fileId!), inArray(files.status, ["UPLOAD_PENDING", "VALIDATING"])),
      );
    await finish(tx, [row.id], "FAILED", "FINALIZE_ABANDONED");
  }
}

/** Tamamlayıcının sonucu kaydedilir (en iyi çaba; hata → FINALIZING kalır, durum sorgusu çözer). */
async function settleFinalizing(db: Database, sessionId: string, hint: FinalizeHint | null) {
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select(sessionColumns)
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .for("update");
      if (row?.state !== "FINALIZING") return;
      await resolveFinalizing(tx, row, hint);
    });
  } catch (error) {
    console.error("[uploads] Oturum sonucu kaydedilemedi (durum sorgusu çözer)", {
      code: pgErrorCode(error) ?? "unknown",
    });
  }
}

// ---------------------------------------------------------------- Durum / iptal

export type UploadSessionStatus =
  | {
      readonly ok: true;
      readonly state: UploadSessionState;
      readonly receivedChunks: readonly number[];
      readonly chunkCount: number;
      readonly fileId: string | null;
      readonly failure: SessionFailure | null;
    }
  | SessionFailure;

/**
 * Durum sorgusu (güvenli yeniden deneme ve yanıtı kaybolmuş tamamlamanın çözümü). Yalnızca aktöre bağlı
 * oturum; süresi dolmuş açık oturum sonlandırılır; FINALIZING dosya kaydının gerçek durumuyla yakınsar.
 */
export async function uploadSessionStatus(
  db: Database,
  actor: FileActor,
  ref: SessionRef,
): Promise<UploadSessionStatus> {
  return db.transaction(async (tx): Promise<UploadSessionStatus> => {
    const locked = await selectSession(tx, actor, ref, true);
    if (locked === undefined) return fail("NOT_FOUND");
    if (locked.state === "OPEN" && locked.expired) {
      await finish(tx, [locked.id], "EXPIRED", "EXPIRED");
    } else if (locked.state === "FINALIZING") {
      await resolveFinalizing(tx, locked, null);
    }
    const row = (await selectSession(tx, actor, ref, false))!;
    return {
      ok: true,
      state: row.state,
      receivedChunks: row.state === "OPEN" ? await receivedChunks(tx, row.id) : [],
      chunkCount: row.chunkCount,
      fileId: row.state === "COMPLETED" ? row.fileId : null,
      failure:
        row.state === "OPEN" || row.state === "FINALIZING" || row.state === "COMPLETED"
          ? null
          : closedSessionFailure(row),
    };
  });
}

/** İptal: yalnızca AÇIK oturum (parçalar silinir). Tamamlanmakta olan iptal edilemez; sonlanmış → idempotent. */
export async function cancelUploadSession(
  db: Database,
  actor: FileActor,
  ref: SessionRef,
): Promise<{ readonly ok: true; readonly state: UploadSessionState } | SessionFailure> {
  return db.transaction(async (tx) => {
    const row = await selectSession(tx, actor, ref, true);
    if (row === undefined) return fail("NOT_FOUND");
    if (row.state === "FINALIZING") return fail("FINALIZING");
    if (row.state !== "OPEN") return { ok: true, state: row.state } as const;
    await finish(tx, [row.id], "CANCELLED", "USER_CANCELLED");
    return { ok: true, state: "CANCELLED" } as const;
  });
}

/**
 * Başvurunun (isteğe bağlı: yalnızca bir token'ın) AÇIK oturumlarını iptal eder ve parçalarını siler.
 * Silme talebi ve bağlantı iptali/yenilemesi kendi transaction'larında, başvuru kilidinden SONRA çağırır.
 * FINALIZING oturumlara dokunulmaz (mevcut rezervasyon/yazım çiti ve aktivasyon kontrolleri geçerlidir).
 */
export async function cancelOpenUploadSessions(
  tx: Tx,
  scope: { readonly applicationId: string; readonly accessTokenId?: string },
  code: "APPLICATION_DELETION" | "ACCESS_REVOKED",
): Promise<number> {
  const rows = await tx
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(
        eq(sessions.applicationId, scope.applicationId),
        eq(sessions.state, "OPEN"),
        scope.accessTokenId ? eq(sessions.actorAccessTokenId, scope.accessTokenId) : undefined,
      ),
    )
    .for("update");
  await finish(
    tx,
    rows.map((row) => row.id),
    "CANCELLED",
    code,
  );
  return rows.length;
}

// ---------------------------------------------------------------- Temizlik

export type StagingMaintenance = {
  readonly expired: number;
  readonly resolved: number;
  readonly purged: number;
};

/**
 * Sınırlı staging temizliği (ücretli cron yok): başlatmada fırsatçı ve `pnpm ops:upload-staging-cleanup`
 * ile elle. (1) Süresi dolmuş açık oturumlar → EXPIRED + parçalar silinir. (2) Kirası geçmiş FINALIZING
 * oturumlar dosya kaydına göre yakınsar (yazım girişimi kayıtlarına dokunulmaz; UNKNOWN/IN_PROGRESS
 * korunur). (3) Saklama süresi geçmiş SONLANMIŞ oturum metadata'sı silinir (dosya adı zaten yoktur).
 * Kilitli satırlar atlanır.
 */
export async function maintainUploadStaging(
  db: Database,
  options: { readonly batch?: number } = {},
): Promise<StagingMaintenance> {
  const batch = Math.min(options.batch ?? MAINTENANCE_BATCH, MAINTENANCE_BATCH);
  const expired = await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(eq(sessions.state, "OPEN"), lte(sessions.expiresAt, sql`now()`)))
      .limit(batch)
      .for("update", { skipLocked: true });
    await finish(
      tx,
      rows.map((row) => row.id),
      "EXPIRED",
      "EXPIRED",
    );
    return rows.length;
  });
  const resolved = await db.transaction(async (tx) => {
    const rows = await tx
      .select(sessionColumns)
      .from(sessions)
      .where(
        and(
          eq(sessions.state, "FINALIZING"),
          lte(
            sessions.claimedAt,
            sql`now() - make_interval(secs => ${UPLOAD_FINALIZE_LEASE_SECONDS})`,
          ),
        ),
      )
      .limit(batch)
      .for("update", { skipLocked: true });
    for (const row of rows) await resolveFinalizing(tx, row, null);
    return rows.length;
  });
  const purged = await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: sessions.id })
      .from(sessions)
      .where(
        and(
          inArray(sessions.state, ["COMPLETED", "FAILED", "CANCELLED", "EXPIRED"]),
          lte(
            sessions.finishedAt,
            sql`now() - make_interval(secs => ${UPLOAD_SESSION_RETENTION_SECONDS})`,
          ),
        ),
      )
      .limit(batch)
      .for("update", { skipLocked: true });
    if (rows.length > 0) {
      await tx.delete(sessions).where(
        inArray(
          sessions.id,
          rows.map((row) => row.id),
        ),
      );
    }
    return rows.length;
  });
  return { expired, resolved, purged };
}
