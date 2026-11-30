"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { ALLOWED_FILE_EXTENSION, MAX_PDF_SIZE_BYTES } from "@/config/constants";
import { SegmentedBar } from "@/components/shared/segmented-bar";
import { messages } from "@/lib/messages";

import { chunkAssociatedData, uploadRouteFor } from "../domain/chunk-layout";
import { finalizeBody, newChunkKey, sealChunk } from "./chunk-encryption";

/**
 * Sayfa düzeyinde sıralı yükleme kuyruğu (PHASE 12.2, D-152). Aynı anda yalnızca BİR dosya yüklenir; her
 * dosya kendi isteğiyle (tek istekte hiçbir zaman birden fazla PDF yok). ≤ 4 000 000 bayt → mevcut tek
 * istekli yol; daha büyük → ham bayt dilimleri ayrı HTTP istekleriyle (en fazla 3), ardından tamamlama.
 * Parçalar tarayıcıda şifrelenir (D-153): dosya başına Web Crypto ile üretilen geçici AES-256-GCM anahtarı
 * (yalnızca bellekte; localStorage/sessionStorage/cookie/URL'ye yazılmaz), parça başına rastgele 96 bit nonce,
 * AAD = oturum/indeks/boyut. Anahtar sunucuya YALNIZCA tamamlama isteğinin gövdesinde gider ve oturum
 * sonlanınca referansı bırakılır (JS'de fiziksel bellek temizliği garanti edilmez). Sayfa kapanırsa anahtar
 * kaybolur: oturum tamamlanamaz, süre dolunca veya aynı evraka yeni yüklemede sunucuda iptal edilir.
 * Müşteri parçaları yönetmez. "Yükleme tamamlandı" yalnızca sunucu onayından sonra gösterilir; tamamlama
 * yanıtı kaybolursa aynı dosya yeniden YÜKLENMEZ — oturum durumu sorgulanır. İlerleme gerçek aktarım
 * olaylarıdır (sahte yüzde yok). İstemci kontrolleri yalnızca kullanıcı deneyimidir; sınır sunucudadır.
 */

export type UploadPhase =
  | { readonly kind: "queued" }
  | { readonly kind: "checking" }
  | { readonly kind: "uploading"; readonly percent: number }
  | { readonly kind: "processing" }
  | { readonly kind: "uncertain"; readonly polling: boolean }
  | { readonly kind: "done" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "cancelled" }
  | { readonly kind: "expired" };

export type UploadItem = {
  /** Evrak uç noktası (`…/documents/<id>`); sunucuda üretilir, kişisel veri içermez. */
  readonly key: string;
  readonly file: File;
  readonly expectedVersion: number;
  readonly batch: number;
  readonly sessionId: string | null;
  readonly phase: UploadPhase;
};

const BUSY: ReadonlySet<UploadPhase["kind"]> = new Set([
  "queued",
  "checking",
  "uploading",
  "processing",
  "uncertain",
]);
const CANCELLABLE: ReadonlySet<UploadPhase["kind"]> = new Set(["queued", "checking", "uploading"]);

export const isBusyPhase = (phase: UploadPhase) => BUSY.has(phase.kind);
export const isCancellablePhase = (phase: UploadPhase) => CANCELLABLE.has(phase.kind);

const FINALIZE_TIMEOUT_MS = 180_000;
const CHUNK_TIMEOUT_MS = 120_000;
const STATUS_POLL_INTERVAL_MS = 3_000;
const STATUS_POLL_ATTEMPTS = 20;

type ResponseBody = {
  readonly ok?: boolean;
  readonly code?: string;
  readonly message?: string;
  readonly sessionId?: string;
  readonly chunkSize?: number;
  readonly chunkCount?: number;
  readonly state?: string;
  readonly receivedChunks?: readonly number[];
};

type Outcome =
  | { readonly kind: "response"; readonly status: number; readonly body: ResponseBody | null }
  | { readonly kind: "network" }
  | { readonly kind: "timeout" }
  | { readonly kind: "aborted" };

type SendOptions = {
  readonly method: "POST" | "PUT" | "DELETE";
  readonly url: string;
  readonly body?: Blob | string | null;
  readonly headers?: Readonly<Record<string, string>>;
  readonly timeout: number;
  readonly signal?: AbortSignal;
  readonly onProgress?: (loaded: number) => void;
  readonly onUploaded?: () => void;
};

/** Tek HTTP isteği (XHR: gerçek gönderim ilerlemesi için). Yanıt gövdesi yalnızca JSON DTO'dur. */
function send(options: SendOptions): Promise<Outcome> {
  return new Promise((resolve) => {
    if (options.signal?.aborted) {
      resolve({ kind: "aborted" });
      return;
    }
    const request = new XMLHttpRequest();
    request.open(options.method, options.url);
    for (const [name, value] of Object.entries(options.headers ?? {})) {
      request.setRequestHeader(name, value);
    }
    request.responseType = "json";
    request.timeout = options.timeout;
    if (options.onProgress) {
      const onProgress = options.onProgress;
      request.upload.onprogress = (event) => onProgress(event.loaded);
    }
    if (options.onUploaded) request.upload.onload = options.onUploaded;
    const onAbort = () => request.abort();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    const done = (outcome: Outcome) => {
      options.signal?.removeEventListener("abort", onAbort);
      resolve(outcome);
    };
    request.onload = () =>
      done({
        kind: "response",
        status: request.status,
        body: (request.response as ResponseBody | null) ?? null,
      });
    request.onerror = () => done({ kind: "network" });
    request.ontimeout = () => done({ kind: "timeout" });
    request.onabort = () => done({ kind: "aborted" });
    request.send(options.body ?? null);
  });
}

async function sha256Hex(data: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function precheck(file: File): Promise<string | null> {
  if (!file.name.toLowerCase().endsWith(ALLOWED_FILE_EXTENSION)) return messages.files.notPdf;
  if (file.size === 0) return messages.files.empty;
  if (file.size > MAX_PDF_SIZE_BYTES) return messages.files.tooLarge;
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== "%PDF-") return messages.files.notPdf;
  return null;
}

const failed = (message: string): UploadPhase => ({ kind: "failed", message });
const genericFailure = () => failed(`${messages.files.unavailable} ${messages.files.keptPrevious}`);

/** Sunucu hata yanıtı → aşama (süre doldu / iptal ayrı gösterilir). */
function phaseFromFailure(body: ResponseBody | null): UploadPhase {
  if (body?.code === "EXPIRED") return { kind: "expired" };
  if (body?.code === "CANCELLED") return { kind: "cancelled" };
  return body?.message ? failed(body.message) : genericFailure();
}

const isOk = (outcome: Outcome) =>
  outcome.kind === "response" && outcome.status >= 200 && outcome.status < 300 && outcome.body?.ok;

class UploadQueue {
  private items: readonly UploadItem[] = [];
  private readonly listeners = new Set<() => void>();
  private batch = 0;
  private running = false;
  private active: { readonly key: string; readonly controller: AbortController } | null = null;
  /** Belirsiz sonuçta yeniden tamamlama için anahtar (yalnızca bellek; oturum sonlanınca silinir). */
  private readonly chunkKeys = new Map<string, CryptoKey>();
  private onSuccess: () => void = () => undefined;

  /** Başarı bildirimi (sayfa yenileme) — sağlayıcı bağlar ve ayrılırken kaldırır. */
  setSuccessHandler(handler: (() => void) | null) {
    this.onSuccess = handler ?? (() => undefined);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.items;

  private update(key: string, patch: Partial<Pick<UploadItem, "phase" | "sessionId">>) {
    this.items = this.items.map((item) => (item.key === key ? { ...item, ...patch } : item));
    for (const listener of this.listeners) listener();
  }

  private phaseOf(key: string): UploadPhase | undefined {
    return this.items.find((item) => item.key === key)?.phase;
  }

  enqueue(key: string, file: File, expectedVersion: number) {
    const existing = this.items.find((item) => item.key === key);
    if (existing && isBusyPhase(existing.phase)) return;
    if (!this.items.some((item) => isBusyPhase(item.phase))) this.batch += 1;
    const item: UploadItem = {
      key,
      file,
      expectedVersion,
      batch: this.batch,
      sessionId: null,
      phase: { kind: "queued" },
    };
    this.items = [...this.items.filter((other) => other.key !== key), item];
    for (const listener of this.listeners) listener();
    void this.pump();
  }

  cancel(key: string) {
    const phase = this.phaseOf(key);
    if (phase?.kind === "queued") {
      this.update(key, { phase: { kind: "cancelled" } });
      return;
    }
    if (phase && isCancellablePhase(phase) && this.active?.key === key) {
      this.active.controller.abort();
    }
  }

  async recheck(key: string) {
    const item = this.items.find((candidate) => candidate.key === key);
    if (item?.phase.kind !== "uncertain" || item.phase.polling || item.sessionId === null) return;
    await this.resolve(item.key, item.sessionId);
  }

  private async pump() {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const next = this.items.find((item) => item.phase.kind === "queued");
        if (next === undefined) break;
        await this.run(next);
      }
    } finally {
      this.running = false;
    }
  }

  private async run(item: UploadItem) {
    const controller = new AbortController();
    this.active = { key: item.key, controller };
    try {
      this.update(item.key, { phase: { kind: "checking" } });
      const problem = await precheck(item.file);
      if (problem !== null) {
        this.update(item.key, { phase: failed(problem) });
        return;
      }
      const final =
        uploadRouteFor(item.file.size) === "single"
          ? await this.runSingle(item, controller.signal)
          : await this.runChunked(item, controller.signal);
      if (final !== null) this.finish(item.key, final);
    } catch {
      this.finish(item.key, genericFailure());
    } finally {
      this.active = null;
    }
  }

  private finish(key: string, phase: UploadPhase) {
    this.chunkKeys.delete(key);
    this.update(key, { phase });
    if (phase.kind === "done") this.onSuccess();
  }

  /** Mevcut tek istekli yol (değişmedi): ham PDF gövdesi, gerçek ilerleme. */
  private async runSingle(item: UploadItem, signal: AbortSignal): Promise<UploadPhase> {
    const { file } = item;
    this.update(item.key, { phase: { kind: "uploading", percent: 0 } });
    const outcome = await send({
      method: "POST",
      url: `${item.key}/file?expectedVersion=${item.expectedVersion}`,
      body: file,
      headers: {
        "Content-Type": "application/pdf",
        "X-Upload-Filename": encodeURIComponent(file.name),
      },
      timeout: FINALIZE_TIMEOUT_MS,
      signal,
      onProgress: (loaded) =>
        this.update(item.key, {
          phase: {
            kind: "uploading",
            percent: Math.min(100, Math.floor((loaded * 100) / file.size)),
          },
        }),
      // Aktarım bitti ≠ kaydedildi: sunucu doğrulama + storage + aktivasyon sürüyor.
      onUploaded: () => this.update(item.key, { phase: { kind: "processing" } }),
    });
    if (outcome.kind === "aborted") return { kind: "cancelled" };
    if (outcome.kind !== "response") return failed(messages.files.network);
    return isOk(outcome) ? { kind: "done" } : phaseFromFailure(outcome.body);
  }

  /** Parçalı yol: başlat → sıralı parçalar (her biri ayrı istek) → tamamla. `null` = sonuç sorgulanıyor. */
  private async runChunked(item: UploadItem, signal: AbortSignal): Promise<UploadPhase | null> {
    const { file, key } = item;
    const digest = await sha256Hex(await file.arrayBuffer());
    const chunkKey = await newChunkKey();
    if (signal.aborted) return { kind: "cancelled" };
    const init = await send({
      method: "POST",
      url: `${key}/uploads`,
      body: JSON.stringify({
        expectedVersion: item.expectedVersion,
        sizeBytes: file.size,
        sha256: digest,
        filename: file.name,
      }),
      headers: { "Content-Type": "application/json" },
      timeout: 30_000,
      signal,
    });
    if (init.kind === "aborted") return { kind: "cancelled" };
    if (init.kind !== "response") return failed(messages.files.network);
    const sessionId = init.body?.sessionId;
    const chunkSize = init.body?.chunkSize;
    const chunkCount = init.body?.chunkCount;
    if (!isOk(init) || !sessionId || !chunkSize || !chunkCount) return phaseFromFailure(init.body);
    this.update(key, { sessionId, phase: { kind: "uploading", percent: 0 } });
    this.chunkKeys.set(key, chunkKey);

    let sent = 0;
    for (let index = 0; index < chunkCount; index += 1) {
      const start = index * chunkSize;
      const plain = await file.slice(start, Math.min(file.size, start + chunkSize)).arrayBuffer();
      const body = await sealChunk(
        chunkKey,
        plain,
        chunkAssociatedData({
          sessionId,
          chunkIndex: index,
          chunkCount,
          chunkSize: plain.byteLength,
          declaredSizeBytes: file.size,
        }),
      );
      const blob = new Blob([body], { type: "application/octet-stream" });
      const chunkHash = await sha256Hex(body);
      let outcome: Outcome = { kind: "network" };
      // Ağ hatası/zaman aşımı/aktarım bozulmasında aynı parça bir kez daha gönderilir (sunucu idempotent:
      // aynı içerik tekrar bayt eklemez, farklı içerik reddedilir).
      for (let attempt = 0; attempt < 2; attempt += 1) {
        outcome = await send({
          method: "PUT",
          url: `${key}/uploads/${sessionId}/chunks/${index}`,
          body: blob,
          headers: { "Content-Type": "application/octet-stream", "X-Chunk-Sha256": chunkHash },
          timeout: CHUNK_TIMEOUT_MS,
          signal,
          onProgress: (loaded) =>
            this.update(key, {
              phase: {
                kind: "uploading",
                percent: Math.min(
                  99,
                  Math.floor(((sent + Math.min(loaded, plain.byteLength)) * 100) / file.size),
                ),
              },
            }),
        });
        const transient =
          outcome.kind === "network" ||
          outcome.kind === "timeout" ||
          (outcome.kind === "response" && outcome.body?.code === "CHECKSUM_MISMATCH");
        if (!transient || signal.aborted) break;
      }
      if (outcome.kind === "aborted" || signal.aborted) {
        await send({ method: "DELETE", url: `${key}/uploads/${sessionId}`, timeout: 15_000 });
        return { kind: "cancelled" };
      }
      if (outcome.kind !== "response") return failed(messages.files.network);
      if (!isOk(outcome)) return phaseFromFailure(outcome.body);
      sent += plain.byteLength;
    }

    this.update(key, { phase: { kind: "processing" } });
    const finalized = await this.finalize(key, sessionId);
    if (finalized !== null) return finalized;
    await this.resolve(key, sessionId);
    return null;
  }

  /** Tamamlama isteği (gövde: geçici anahtar); sonuç belirsizse (yanıt kaybı/zaman aşımı/202) `null`. */
  private async finalize(key: string, sessionId: string): Promise<UploadPhase | null> {
    const chunkKey = this.chunkKeys.get(key);
    // Anahtar yok (beklenmez): oturum tamamlanamaz → iptal; kullanıcı dosyayı yeniden seçer.
    if (chunkKey === undefined) {
      await send({ method: "DELETE", url: `${key}/uploads/${sessionId}`, timeout: 15_000 });
      return failed(messages.files.transferMismatch);
    }
    const outcome = await send({
      method: "POST",
      url: `${key}/uploads/${sessionId}/finalize`,
      body: await finalizeBody(chunkKey),
      headers: { "Content-Type": "application/json" },
      timeout: FINALIZE_TIMEOUT_MS,
    });
    if (outcome.kind !== "response" || outcome.status === 202) return null;
    return isOk(outcome) ? { kind: "done" } : phaseFromFailure(outcome.body);
  }

  /**
   * Belirsiz sonuç: oturum durumu sınırlı sayıda sorgulanır (aynı dosya yeniden YÜKLENMEZ). Oturum hiç
   * tamamlanma talebi almamışsa (istek sunucuya ulaşmadı) ve tüm parçalar kayıtlıysa tamamlama bir kez
   * daha istenir — talep atomik olduğundan ikinci PUT mümkün değildir.
   */
  private async resolve(key: string, sessionId: string) {
    this.update(key, { phase: { kind: "uncertain", polling: true } });
    let refinalized = false;
    for (let attempt = 0; attempt < STATUS_POLL_ATTEMPTS; attempt += 1) {
      await sleep(STATUS_POLL_INTERVAL_MS);
      const status = await send({
        method: "POST",
        url: `${key}/uploads/${sessionId}`,
        timeout: 15_000,
      });
      if (status.kind !== "response") continue;
      if (!isOk(status)) {
        if (status.status === 429 || status.status >= 500) continue;
        this.finish(key, phaseFromFailure(status.body));
        return;
      }
      const state = status.body?.state;
      if (state === "COMPLETED") {
        this.finish(key, { kind: "done" });
        return;
      }
      if (state === "EXPIRED") {
        this.finish(key, { kind: "expired" });
        return;
      }
      if (state === "FAILED" || state === "CANCELLED") {
        this.finish(key, phaseFromFailure({ ...status.body, ok: false }));
        return;
      }
      if (state === "OPEN") {
        const received = status.body?.receivedChunks?.length ?? 0;
        if (refinalized || received !== status.body?.chunkCount) {
          this.finish(key, failed(messages.files.transferMismatch));
          return;
        }
        refinalized = true;
        const finalized = await this.finalize(key, sessionId);
        if (finalized !== null) {
          this.finish(key, finalized);
          return;
        }
      }
    }
    this.update(key, { phase: { kind: "uncertain", polling: false } });
  }
}

const QueueContext = createContext<UploadQueue | null>(null);

/** Sayfadaki tüm yükleme bileşenleri için tek sıralı kuyruk. Başarıda sayfa sunucudan yenilenir. */
export function UploadQueueProvider({ children }: { readonly children: ReactNode }) {
  const router = useRouter();
  const [queue] = useState(() => new UploadQueue());
  useEffect(() => {
    queue.setSuccessHandler(() => router.refresh());
    return () => queue.setSuccessHandler(null);
  }, [queue, router]);
  return <QueueContext.Provider value={queue}>{children}</QueueContext.Provider>;
}

function useQueue(): UploadQueue {
  const queue = useContext(QueueContext);
  if (queue === null) throw new Error("UploadQueueProvider eksik");
  return queue;
}

const EMPTY: readonly UploadItem[] = [];

function useItems(queue: UploadQueue) {
  return useSyncExternalStore(queue.subscribe, queue.getSnapshot, () => EMPTY);
}

/** Bir evrakın kuyruk kaydı ve işlemleri. */
export function useUpload(key: string) {
  const queue = useQueue();
  const item = useItems(queue).find((candidate) => candidate.key === key) ?? null;
  return {
    item,
    start: (file: File, expectedVersion: number) => queue.enqueue(key, file, expectedVersion),
    cancel: () => queue.cancel(key),
    recheck: () => void queue.recheck(key),
  };
}

/** "3 / 10 dosya yüklendi" — son yükleme grubunun sunucu onaylı tamamlanma sayısı. */
export function UploadQueueSummary() {
  const items = useItems(useQueue());
  const latest = items.reduce((max, item) => Math.max(max, item.batch), 0);
  const batch = items.filter((item) => item.batch === latest);
  if (batch.length === 0) return null;
  // PHASE 13.2: yalnızca görünüm — sayımlar kuyruktaki gerçek aşamalardan (sahte yüzde yok).
  const done = batch.filter((item) => item.phase.kind === "done").length;
  const failed = batch.filter((item) =>
    ["failed", "expired", "cancelled"].includes(item.phase.kind),
  ).length;
  const active = batch.filter((item) =>
    ["checking", "uploading", "processing", "uncertain"].includes(item.phase.kind),
  ).length;
  const waiting = batch.length - done - failed - active;
  return (
    <div className="grid gap-2.5 rounded-xl border bg-card px-4 py-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p
          role="status"
          aria-live="polite"
          className="text-sm font-medium text-foreground tabular-nums"
          data-testid="upload-queue-summary"
        >
          {messages.files.queueProgress(done, batch.length)}
        </p>
        <p className="flex gap-3 text-xs text-subtle-foreground tabular-nums">
          {active > 0 ? <span>{active} işleniyor</span> : null}
          {waiting > 0 ? <span>{waiting} sırada</span> : null}
          {failed > 0 ? (
            <span className="text-destructive-strong">{failed} tamamlanamadı</span>
          ) : null}
        </p>
      </div>
      <SegmentedBar
        label="Yükleme kuyruğu"
        total={batch.length}
        legend={false}
        segments={[
          { key: "done", label: "Yüklendi", value: done, tone: "success" },
          { key: "active", label: "İşleniyor", value: active, tone: "info" },
          { key: "failed", label: "Tamamlanamadı", value: failed, tone: "destructive" },
          { key: "waiting", label: "Sırada", value: waiting, tone: "neutral" },
        ]}
      />
    </div>
  );
}
