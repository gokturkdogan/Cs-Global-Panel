import { sql } from "drizzle-orm";
import {
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import {
  MAX_PDF_SIZE_BYTES,
  MAX_SINGLE_UPLOAD_BYTES,
  MAX_UPLOAD_CHUNKS,
  UPLOAD_CHUNK_NONCE_BYTES,
  UPLOAD_CHUNK_PLAINTEXT_BYTES,
  UPLOAD_CHUNK_TAG_BYTES,
} from "../../../config/constants";
import {
  ACTOR_TYPES,
  UPLOAD_SESSION_RESULT_CODES,
  UPLOAD_SESSION_STATES,
} from "../../../config/statuses";
import { applicationAccessTokens, applications } from "./applications";
import { users } from "./auth";
import { applicationDocumentRequirements } from "./documents";
import { inList, timestamptz } from "./helpers";

const PDF_REJECTIONS = [
  "NOT_PDF",
  "ACTIVE_CONTENT",
  "EMBEDDED_FILE",
  "ENCRYPTED",
  "MALFORMED",
  "TOO_LARGE",
  "RESOURCE_LIMIT",
] as const;

/** Ham ikili kolon (`bytea`; base64/JSON değil). Yalnızca geçici parça staging'inde kullanılır. */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

/**
 * Parçalı yükleme oturumu (PHASE 12.2, D-152…D-156). Serverless gövde sınırı (4,5 MB) nedeniyle
 * > 4 000 000 baytlık PDF'ler ayrı HTTP istekleriyle parçalar hâlinde gelir. Oturum bir YETKİ DEĞİLDİR:
 * kimliği tahmin edilemez (UUIDv4, sunucuda), aktöre (personel kullanıcısı veya müşteri token'ı) +
 * başvuru + evraka bağlıdır; her istekte oturum/kimlik/kapsam/durum yeniden doğrulanır.
 *
 * - Aktör + başvuru başına en fazla bir etkin (OPEN/FINALIZING) oturum (kısmi benzersiz indeks).
 * - Beyan edilen boyut 4 000 001…10 485 760; parça sayısı sunucuda hesaplanır (≤ 3) — CHECK ile sabit.
 * - Dosya adı yalnızca etkin oturumda tutulur; sonlanırken NULL yapılır (kişisel veri azaltma).
 * - `file_id`: tamamlama talebinde önceden ayrılan dosya kimliği; yanıt kaybolursa sonuç bu kimlikle
 *   sorgulanır. Dosya kaydı rezervasyonda oluşur (FK yok — talep anında satır henüz yoktur).
 * - Başvuru/evrak/token silinirse CASCADE (kalıcı silme staging'i de kaldırır).
 * Durum geçişleri ve kimlik alanlarının değişmezliği DB trigger'ıyla korunur (migration 0012).
 */
export const uploadSessions = pgTable(
  "upload_sessions",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id").notNull(),
    requirementId: uuid("requirement_id").notNull(),
    actorType: text("actor_type", { enum: ACTOR_TYPES }).notNull(),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "restrict" }),
    actorAccessTokenId: uuid("actor_access_token_id"),
    state: text("state", { enum: UPLOAD_SESSION_STATES }).notNull().default("OPEN"),
    expectedVersion: integer("expected_version").notNull(),
    filename: text("filename"),
    declaredSizeBytes: integer("declared_size_bytes").notNull(),
    chunkCount: smallint("chunk_count").notNull(),
    sha256: text("sha256").notNull(),
    fileId: uuid("file_id"),
    resultCode: text("result_code", { enum: UPLOAD_SESSION_RESULT_CODES }),
    resultPdfReason: text("result_pdf_reason", { enum: PDF_REJECTIONS }),
    expiresAt: timestamptz("expires_at").notNull(),
    claimedAt: timestamptz("claimed_at"),
    finishedAt: timestamptz("finished_at"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "upload_sessions_application_fk",
      columns: [t.applicationId],
      foreignColumns: [applications.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "upload_sessions_requirement_fk",
      columns: [t.requirementId, t.applicationId],
      foreignColumns: [
        applicationDocumentRequirements.id,
        applicationDocumentRequirements.applicationId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "upload_sessions_access_token_fk",
      columns: [t.actorAccessTokenId, t.applicationId],
      foreignColumns: [applicationAccessTokens.id, applicationAccessTokens.applicationId],
    }).onDelete("cascade"),
    // Aktör + başvuru başına tek etkin parçalı yükleme.
    uniqueIndex("upload_sessions_one_active_per_actor")
      .on(t.applicationId, sql`coalesce(${t.actorUserId}, ${t.actorAccessTokenId}::text)`)
      .where(sql`${t.state} IN ('OPEN', 'FINALIZING')`),
    index("upload_sessions_state_expires_idx").on(t.state, t.expiresAt),
    index("upload_sessions_application_idx").on(t.applicationId),
    check("upload_sessions_state_check", inList(t.state, UPLOAD_SESSION_STATES)),
    check("upload_sessions_result_code_check", inList(t.resultCode, UPLOAD_SESSION_RESULT_CODES)),
    check("upload_sessions_pdf_reason_check", inList(t.resultPdfReason, PDF_REJECTIONS)),
    check(
      "upload_sessions_actor_check",
      sql`(${t.actorType} = 'USER' AND ${t.actorUserId} IS NOT NULL AND ${t.actorAccessTokenId} IS NULL) OR (${t.actorType} = 'CUSTOMER' AND ${t.actorAccessTokenId} IS NOT NULL AND ${t.actorUserId} IS NULL)`,
    ),
    check(
      "upload_sessions_size_check",
      sql`${t.declaredSizeBytes} > ${sql.raw(String(MAX_SINGLE_UPLOAD_BYTES))} AND ${t.declaredSizeBytes} <= ${sql.raw(String(MAX_PDF_SIZE_BYTES))}`,
    ),
    check(
      "upload_sessions_chunk_count_check",
      sql`${t.chunkCount} = (${t.declaredSizeBytes} + ${sql.raw(String(UPLOAD_CHUNK_PLAINTEXT_BYTES - 1))}) / ${sql.raw(String(UPLOAD_CHUNK_PLAINTEXT_BYTES))} AND ${t.chunkCount} BETWEEN 2 AND ${sql.raw(String(MAX_UPLOAD_CHUNKS))}`,
    ),
    check("upload_sessions_sha256_check", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check("upload_sessions_version_check", sql`${t.expectedVersion} >= 1`),
    check(
      "upload_sessions_filename_check",
      sql`((${t.state} IN ('OPEN', 'FINALIZING')) = (${t.filename} IS NOT NULL)) AND (${t.filename} IS NULL OR char_length(${t.filename}) BETWEEN 1 AND 200)`,
    ),
    check(
      "upload_sessions_claim_check",
      sql`(${t.state} = 'OPEN' AND ${t.claimedAt} IS NULL AND ${t.fileId} IS NULL) OR (${t.state} IN ('FINALIZING', 'COMPLETED') AND ${t.claimedAt} IS NOT NULL AND ${t.fileId} IS NOT NULL) OR ${t.state} IN ('FAILED', 'CANCELLED', 'EXPIRED')`,
    ),
    check(
      "upload_sessions_finished_check",
      sql`(${t.state} IN ('COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED')) = (${t.finishedAt} IS NOT NULL)`,
    ),
    check(
      "upload_sessions_result_check",
      sql`((${t.state} IN ('FAILED', 'CANCELLED', 'EXPIRED')) = (${t.resultCode} IS NOT NULL)) AND (${t.resultPdfReason} IS NULL OR ${t.resultCode} = 'INVALID_PDF')`,
    ),
    check("upload_sessions_expiry_check", sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

/**
 * Geçici parça içeriği (PHASE 12.2) — metadata'dan ayrı tablo. İçerik ŞİFRELİDİR (D-153): tarayıcıda
 * oturuma özgü geçici AES-256-GCM anahtarıyla şifrelenir; anahtar veritabanına hiç yazılmaz (yalnızca
 * tamamlama isteğinde gelir). `content` = şifreli metin ‖ 128 bit etiket, `nonce` = parçaya özgü 96 bit
 * rastgele değer (oturum içinde benzersiz), `size_bytes` = düz metin parça uzunluğu (düzen), `sha256` =
 * aktarılan şifreli gövdenin özeti (aktarım bütünlüğü + idempotency; düz metin özeti DEĞİL).
 * Yalnızca OPEN oturuma eklenebilir (trigger); indeks/boyut oturumun beyan ettiği boyuttan sunucuda
 * hesaplanan değere eşit olmalıdır. Güncelleme yetkisi yoktur (yalnızca ekleme/okuma/silme); tamamlama
 * talebinde, iptalde, süre dolunca ve başvuru silme talebinde silinir. Görüntüleme/indirme yolları bu tabloyu
 * HİÇ okumaz. `content` sıkıştırılmadan TOAST'ta tutulur (`STORAGE EXTERNAL`; şifreli metin sıkışmaz).
 */
export const uploadSessionChunks = pgTable(
  "upload_session_chunks",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => uploadSessions.id, { onDelete: "cascade" }),
    chunkIndex: smallint("chunk_index").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    nonce: bytea("nonce").notNull(),
    content: bytea("content").notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "upload_session_chunks_pk", columns: [t.sessionId, t.chunkIndex] }),
    // Aynı anahtarla nonce tekrarı AES-GCM'de felakettir → oturum içinde benzersiz (savunma derinliği).
    uniqueIndex("upload_session_chunks_nonce_unique").on(t.sessionId, t.nonce),
    check(
      "upload_session_chunks_index_check",
      sql`${t.chunkIndex} BETWEEN 0 AND ${sql.raw(String(MAX_UPLOAD_CHUNKS - 1))}`,
    ),
    check(
      "upload_session_chunks_size_check",
      sql`${t.sizeBytes} BETWEEN 1 AND ${sql.raw(String(UPLOAD_CHUNK_PLAINTEXT_BYTES))} AND octet_length(${t.content}) = ${t.sizeBytes} + ${sql.raw(String(UPLOAD_CHUNK_TAG_BYTES))}`,
    ),
    check(
      "upload_session_chunks_nonce_check",
      sql`octet_length(${t.nonce}) = ${sql.raw(String(UPLOAD_CHUNK_NONCE_BYTES))}`,
    ),
    check("upload_session_chunks_sha256_check", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
  ],
);
