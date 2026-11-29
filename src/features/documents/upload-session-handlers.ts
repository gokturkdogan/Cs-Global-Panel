import "server-only";

import { createHash } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { FILE_UPLOAD_CONTROL_RATE_LIMIT } from "@/config/constants";
import { messages } from "@/lib/messages";
import { getDb } from "@/server/db/client";
import { pgErrorCode } from "@/server/db/errors";
import { validatePdfIsolated } from "@/server/pdf/validate";
import { hitRateLimitCounter } from "@/server/security/rate-limit-counter";
import { isStorageError } from "@/server/storage/errors";
import { getStorage, getStorageQuota } from "@/server/storage/factory";

import { uploadRouteFor } from "./domain/chunk-layout";
import { sanitizeFilename } from "./domain/filename";
import { actorKey, withinUploadRateLimit } from "./handlers";
import {
  acquireUploadSlot,
  bodyFailureResponse,
  errorJson,
  isSameOriginRequest,
  json,
  readBoundedBody,
  readChunkHeaders,
  readSmallJson,
  sessionFailureDetails,
  sessionFailureResponse,
  uuidSchema,
} from "./http";
import type { FileActor } from "./service";
import { decodeChunkKey } from "./staging-cipher";
import {
  cancelUploadSession,
  finalizeUploadSession,
  initUploadSession,
  inspectUploadChunk,
  storeUploadChunk,
  uploadSessionStatus,
} from "./upload-sessions";

/**
 * Parçalı yükleme route'larının ortak HTTP akışı (PHASE 12.2, D-152…D-156). Kimlik ÇAĞIRAN route'ta her
 * istekte çözülür (`getCurrentStaff()` / `requireCustomerAccess(context)`); oturum kimliği yetki değildir.
 * Her istek: köken (CSRF) → biçim → rate limit → servis (kapsam/durum/süre/erişim kilit altında).
 * Başlatma yükleme sınırına (`FILE_UPLOAD_RATE_LIMIT`) sayılır; parça/tamamlama/durum/iptal ayrı kontrol
 * sınırına. Gövdeler ham ikilidir ve gerçek okunan bayt sınırlıdır. Log'a içerik, token, başlık, cookie
 * veya dosya adı yazılmaz.
 */

const initSchema = z
  .object({
    expectedVersion: z.number().int().min(1).max(1_000_000),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    filename: z.string().min(1).max(1024),
  })
  .strict();

const INIT_BODY_MAX_BYTES = 4096;

/** Tamamlama gövdesi: yalnızca oturumun geçici şifre anahtarı (base64url, 256 bit; D-153). */
const finalizeSchema = z.object({ key: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();
const FINALIZE_BODY_MAX_BYTES = 256;

type Ids = { readonly requirementId: string; readonly sessionId: string };

function forbidden() {
  return errorJson(403, "FORBIDDEN", "İstek reddedildi.");
}

function notFound() {
  return errorJson(404, "NOT_FOUND", messages.common.notFound);
}

function parseIds(requirementIdRaw: string, sessionIdRaw: string): Ids | null {
  const requirementId = uuidSchema.safeParse(requirementIdRaw);
  const sessionId = uuidSchema.safeParse(sessionIdRaw);
  if (!requirementId.success || !sessionId.success) return null;
  return { requirementId: requirementId.data, sessionId: sessionId.data };
}

async function withinControlRateLimit(actor: FileActor): Promise<boolean> {
  const limit = FILE_UPLOAD_CONTROL_RATE_LIMIT;
  const count = await hitRateLimitCounter(
    getDb(),
    actorKey(actor, "upload-control"),
    limit.windowSeconds,
  );
  return count <= limit.max;
}

function internalError(error: unknown, operation: string) {
  if (isStorageError(error, "NOT_CONFIGURED")) {
    return errorJson(503, "STORAGE_NOT_CONFIGURED", messages.files.unavailable);
  }
  console.error(`[uploads] ${operation} işlenemedi`, {
    code: pgErrorCode(error) ?? (error instanceof Error ? error.name : "unknown"),
  });
  return errorJson(500, "INTERNAL", `${messages.files.unavailable} ${messages.files.keptPrevious}`);
}

/** POST …/uploads — oturum başlatma (JSON: expectedVersion, sizeBytes, sha256, filename). */
export async function handleUploadInit(
  request: NextRequest,
  actor: FileActor,
  requirementIdRaw: string,
): Promise<Response> {
  if (!isSameOriginRequest(request)) return forbidden();
  const requirementId = uuidSchema.safeParse(requirementIdRaw);
  if (!requirementId.success) return notFound();
  const body = initSchema.safeParse(await readSmallJson(request, INIT_BODY_MAX_BYTES));
  if (!body.success) return errorJson(400, "VALIDATION", messages.common.validation);
  const route = uploadRouteFor(body.data.sizeBytes);
  if (route === "empty") return errorJson(400, "EMPTY", messages.files.empty);
  if (route === "too-large") return errorJson(413, "TOO_LARGE", messages.files.tooLarge);
  if (route === "single") {
    return errorJson(400, "SINGLE_UPLOAD_REQUIRED", messages.common.validation);
  }
  const filename = sanitizeFilename(body.data.filename);
  if (filename === null) return errorJson(415, "NOT_PDF", messages.files.notPdf);
  try {
    if (!(await withinUploadRateLimit(actor))) {
      return errorJson(429, "RATE_LIMITED", messages.files.rateLimited);
    }
    const result = await initUploadSession({ db: getDb(), quota: getStorageQuota() }, actor, {
      requirementId: requirementId.data,
      expectedVersion: body.data.expectedVersion,
      sizeBytes: body.data.sizeBytes,
      sha256: body.data.sha256,
      filename,
    });
    if (!result.ok) return sessionFailureResponse(result);
    return json(201, {
      ok: true,
      sessionId: result.sessionId,
      chunkSize: result.chunkSize,
      chunkCount: result.chunkCount,
      expiresAt: result.expiresAt,
    });
  } catch (error) {
    return internalError(error, "Yükleme oturumu");
  }
}

/**
 * PUT …/uploads/{session}/chunks/{index} — şifreli ham ikili parça: nonce ‖ AES-256-GCM şifreli metin ‖ etiket
 * (≤ 4 000 000 bayt, ek yük dahil). `X-Chunk-Sha256` = gövdenin (şifreli) özeti.
 */
export async function handleUploadChunk(
  request: NextRequest,
  actor: FileActor,
  requirementIdRaw: string,
  sessionIdRaw: string,
  indexRaw: string,
): Promise<Response> {
  if (!isSameOriginRequest(request)) return forbidden();
  const ids = parseIds(requirementIdRaw, sessionIdRaw);
  if (ids === null || !/^[0-9]$/.test(indexRaw)) return notFound();
  const chunkIndex = Number(indexRaw);
  const headers = readChunkHeaders(request);
  if (!headers.ok) return headers.response;

  let release: (() => void) | null = null;
  try {
    if (!(await withinControlRateLimit(actor))) {
      return errorJson(429, "RATE_LIMITED", messages.files.rateLimited);
    }
    const db = getDb();
    const ref = { ...ids, chunkIndex };
    const inspection = await inspectUploadChunk(db, actor, ref, headers.sha256);
    if (!inspection.ok) return sessionFailureResponse(inspection);
    if (inspection.kind === "duplicate") {
      // Aynı parça zaten kayıtlı: gövde okunmaz, bayt eklenmez (idempotent yeniden deneme).
      await request.body?.cancel().catch(() => undefined);
      return json(200, { ok: true, chunkIndex, duplicate: true });
    }
    if (headers.declared !== inspection.sizeBytes) {
      return errorJson(400, "LENGTH_MISMATCH", messages.files.transferMismatch);
    }
    release = await acquireUploadSlot();
    if (release === null) return errorJson(503, "BUSY", messages.files.busy);
    const body = await readBoundedBody(request, inspection.sizeBytes);
    if (!body.ok) return bodyFailureResponse(body.code);
    const digest = createHash("sha256").update(body.bytes).digest("hex");
    if (digest !== headers.sha256) {
      // Aktarımda bozulma: parça kaydedilmez; istemci aynı parçayı yeniden gönderebilir.
      return errorJson(400, "CHECKSUM_MISMATCH", messages.files.transferMismatch);
    }
    const stored = await storeUploadChunk(db, actor, ref, { body: body.bytes, sha256: digest });
    if (!stored.ok) return sessionFailureResponse(stored);
    return json(200, {
      ok: true,
      chunkIndex,
      receivedChunks: stored.receivedChunks,
      chunkCount: stored.chunkCount,
    });
  } catch (error) {
    return internalError(error, "Yükleme parçası");
  } finally {
    release?.();
  }
}

/**
 * POST …/uploads/{session}/finalize — JSON `{ key }` (oturumun geçici anahtarı; yalnızca bu istekte, HTTPS
 * üzerinden gelir; log/DB/yanıt/hata mesajına yazılmaz) → doğrulanmış şifre çözme + birleştirme + tam
 * doğrulama + tek PUT + aktivasyon. Anahtar tamponu işlem sonunda sıfırlanır (en iyi çaba; V8'de fiziksel
 * bellek temizliği garanti edilmez — kopyalar/JSON metni çöp toplayıcıya kalır).
 */
export async function handleUploadFinalize(
  request: NextRequest,
  actor: FileActor,
  requirementIdRaw: string,
  sessionIdRaw: string,
): Promise<Response> {
  if (!isSameOriginRequest(request)) return forbidden();
  const ids = parseIds(requirementIdRaw, sessionIdRaw);
  if (ids === null) return notFound();
  const body = finalizeSchema.safeParse(await readSmallJson(request, FINALIZE_BODY_MAX_BYTES));
  const key = body.success ? decodeChunkKey(body.data.key) : null;
  if (key === null) return errorJson(400, "VALIDATION", messages.common.validation);
  let release: (() => void) | null = null;
  try {
    if (!(await withinControlRateLimit(actor))) {
      return errorJson(429, "RATE_LIMITED", messages.files.rateLimited);
    }
    const storage = await getStorage();
    const quota = getStorageQuota();
    release = await acquireUploadSlot();
    if (release === null) return errorJson(503, "BUSY", messages.files.busy);
    const result = await finalizeUploadSession(
      { db: getDb(), storage, quota, validatePdf: (bytes) => validatePdfIsolated(bytes) },
      actor,
      ids,
      key,
    );
    if (!result.ok) return sessionFailureResponse(result);
    return json(200, {
      ok: true,
      message: messages.files.stateDone,
      fileId: result.fileId,
      versionNumber: result.versionNumber,
      documentStatus: result.documentStatus,
    });
  } catch (error) {
    return internalError(error, "Yükleme tamamlama");
  } finally {
    key.fill(0);
    release?.();
  }
}

/** POST …/uploads/{session} — durum sorgusu (güvenli yeniden deneme / yanıtı kaybolmuş tamamlama). */
export async function handleUploadStatus(
  request: NextRequest,
  actor: FileActor,
  requirementIdRaw: string,
  sessionIdRaw: string,
): Promise<Response> {
  if (!isSameOriginRequest(request)) return forbidden();
  const ids = parseIds(requirementIdRaw, sessionIdRaw);
  if (ids === null) return notFound();
  try {
    if (!(await withinControlRateLimit(actor))) {
      return errorJson(429, "RATE_LIMITED", messages.files.rateLimited);
    }
    const status = await uploadSessionStatus(getDb(), actor, ids);
    if (!status.ok) return sessionFailureResponse(status);
    const failure = status.failure ? sessionFailureDetails(status.failure) : null;
    return json(200, {
      ok: true,
      state: status.state,
      receivedChunks: status.receivedChunks,
      chunkCount: status.chunkCount,
      fileId: status.fileId,
      ...(status.failure && failure ? { code: status.failure.code, message: failure[1] } : {}),
    });
  } catch (error) {
    return internalError(error, "Yükleme durumu");
  }
}

/** DELETE …/uploads/{session} — açık oturumu iptal eder (parçalar silinir). */
export async function handleUploadCancel(
  request: NextRequest,
  actor: FileActor,
  requirementIdRaw: string,
  sessionIdRaw: string,
): Promise<Response> {
  if (!isSameOriginRequest(request)) return forbidden();
  const ids = parseIds(requirementIdRaw, sessionIdRaw);
  if (ids === null) return notFound();
  try {
    if (!(await withinControlRateLimit(actor))) {
      return errorJson(429, "RATE_LIMITED", messages.files.rateLimited);
    }
    const result = await cancelUploadSession(getDb(), actor, ids);
    if (!result.ok) return sessionFailureResponse(result);
    return json(200, { ok: true, state: result.state });
  } catch (error) {
    return internalError(error, "Yükleme iptali");
  }
}
