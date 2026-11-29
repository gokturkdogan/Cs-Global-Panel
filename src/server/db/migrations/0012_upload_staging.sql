CREATE TABLE "upload_session_chunks" (
	"session_id" uuid NOT NULL,
	"chunk_index" smallint NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"nonce" "bytea" NOT NULL,
	"content" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "upload_session_chunks_pk" PRIMARY KEY("session_id","chunk_index"),
	CONSTRAINT "upload_session_chunks_index_check" CHECK ("upload_session_chunks"."chunk_index" BETWEEN 0 AND 2),
	CONSTRAINT "upload_session_chunks_size_check" CHECK ("upload_session_chunks"."size_bytes" BETWEEN 1 AND 3999972 AND octet_length("upload_session_chunks"."content") = "upload_session_chunks"."size_bytes" + 16),
	CONSTRAINT "upload_session_chunks_nonce_check" CHECK (octet_length("upload_session_chunks"."nonce") = 12),
	CONSTRAINT "upload_session_chunks_sha256_check" CHECK ("upload_session_chunks"."sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "upload_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"requirement_id" uuid NOT NULL,
	"actor_type" text NOT NULL,
	"actor_user_id" text,
	"actor_access_token_id" uuid,
	"state" text DEFAULT 'OPEN' NOT NULL,
	"expected_version" integer NOT NULL,
	"filename" text,
	"declared_size_bytes" integer NOT NULL,
	"chunk_count" smallint NOT NULL,
	"sha256" text NOT NULL,
	"file_id" uuid,
	"result_code" text,
	"result_pdf_reason" text,
	"expires_at" timestamp with time zone NOT NULL,
	"claimed_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "upload_sessions_state_check" CHECK ("upload_sessions"."state" IN ('OPEN', 'FINALIZING', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED')),
	CONSTRAINT "upload_sessions_result_code_check" CHECK ("upload_sessions"."result_code" IN ('NOT_FOUND', 'NOT_ALLOWED', 'CONFLICT', 'UPLOAD_IN_PROGRESS', 'QUOTA_EXCEEDED', 'INVALID_PDF', 'ACCESS_ENDED', 'STATE_CHANGED', 'STORAGE_LIMIT', 'STORAGE_UNAVAILABLE', 'INTERNAL', 'TRANSFER_MISMATCH', 'FINALIZE_ABANDONED', 'USER_CANCELLED', 'SUPERSEDED', 'APPLICATION_DELETION', 'ACCESS_REVOKED', 'EXPIRED')),
	CONSTRAINT "upload_sessions_pdf_reason_check" CHECK ("upload_sessions"."result_pdf_reason" IN ('NOT_PDF', 'ACTIVE_CONTENT', 'EMBEDDED_FILE', 'ENCRYPTED', 'MALFORMED', 'TOO_LARGE', 'RESOURCE_LIMIT')),
	CONSTRAINT "upload_sessions_actor_check" CHECK (("upload_sessions"."actor_type" = 'USER' AND "upload_sessions"."actor_user_id" IS NOT NULL AND "upload_sessions"."actor_access_token_id" IS NULL) OR ("upload_sessions"."actor_type" = 'CUSTOMER' AND "upload_sessions"."actor_access_token_id" IS NOT NULL AND "upload_sessions"."actor_user_id" IS NULL)),
	CONSTRAINT "upload_sessions_size_check" CHECK ("upload_sessions"."declared_size_bytes" > 4000000 AND "upload_sessions"."declared_size_bytes" <= 10485760),
	CONSTRAINT "upload_sessions_chunk_count_check" CHECK ("upload_sessions"."chunk_count" = ("upload_sessions"."declared_size_bytes" + 3999971) / 3999972 AND "upload_sessions"."chunk_count" BETWEEN 2 AND 3),
	CONSTRAINT "upload_sessions_sha256_check" CHECK ("upload_sessions"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "upload_sessions_version_check" CHECK ("upload_sessions"."expected_version" >= 1),
	CONSTRAINT "upload_sessions_filename_check" CHECK ((("upload_sessions"."state" IN ('OPEN', 'FINALIZING')) = ("upload_sessions"."filename" IS NOT NULL)) AND ("upload_sessions"."filename" IS NULL OR char_length("upload_sessions"."filename") BETWEEN 1 AND 200)),
	CONSTRAINT "upload_sessions_claim_check" CHECK (("upload_sessions"."state" = 'OPEN' AND "upload_sessions"."claimed_at" IS NULL AND "upload_sessions"."file_id" IS NULL) OR ("upload_sessions"."state" IN ('FINALIZING', 'COMPLETED') AND "upload_sessions"."claimed_at" IS NOT NULL AND "upload_sessions"."file_id" IS NOT NULL) OR "upload_sessions"."state" IN ('FAILED', 'CANCELLED', 'EXPIRED')),
	CONSTRAINT "upload_sessions_finished_check" CHECK (("upload_sessions"."state" IN ('COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED')) = ("upload_sessions"."finished_at" IS NOT NULL)),
	CONSTRAINT "upload_sessions_result_check" CHECK ((("upload_sessions"."state" IN ('FAILED', 'CANCELLED', 'EXPIRED')) = ("upload_sessions"."result_code" IS NOT NULL)) AND ("upload_sessions"."result_pdf_reason" IS NULL OR "upload_sessions"."result_code" = 'INVALID_PDF')),
	CONSTRAINT "upload_sessions_expiry_check" CHECK ("upload_sessions"."expires_at" > "upload_sessions"."created_at")
);
--> statement-breakpoint
ALTER TABLE "upload_session_chunks" ADD CONSTRAINT "upload_session_chunks_session_id_upload_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."upload_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload_sessions" ADD CONSTRAINT "upload_sessions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload_sessions" ADD CONSTRAINT "upload_sessions_application_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload_sessions" ADD CONSTRAINT "upload_sessions_requirement_fk" FOREIGN KEY ("requirement_id","application_id") REFERENCES "public"."application_document_requirements"("id","application_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload_sessions" ADD CONSTRAINT "upload_sessions_access_token_fk" FOREIGN KEY ("actor_access_token_id","application_id") REFERENCES "public"."application_access_tokens"("id","application_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "upload_session_chunks_nonce_unique" ON "upload_session_chunks" USING btree ("session_id","nonce");--> statement-breakpoint
CREATE UNIQUE INDEX "upload_sessions_one_active_per_actor" ON "upload_sessions" USING btree ("application_id",coalesce("actor_user_id", "actor_access_token_id"::text)) WHERE "upload_sessions"."state" IN ('OPEN', 'FINALIZING');--> statement-breakpoint
CREATE INDEX "upload_sessions_state_expires_idx" ON "upload_sessions" USING btree ("state","expires_at");--> statement-breakpoint
CREATE INDEX "upload_sessions_application_idx" ON "upload_sessions" USING btree ("application_id");--> statement-breakpoint
-- PHASE 12.2 (D-152…D-156): serverless gövde sınırı için geçici parça staging'i. İçerik istemcide oturuma
-- özgü geçici anahtarla AES-256-GCM ile ŞİFRELENİR (D-153); anahtar veritabanına hiç yazılmaz. Şifreli metin
-- sıkışmaz → sıkıştırma denemesi yapılmadan TOAST'ta tutulur (CPU israfı yok).
ALTER TABLE "upload_session_chunks" ALTER COLUMN "content" SET STORAGE EXTERNAL;--> statement-breakpoint
-- Oturum durum makinesi + kimlik değişmezliği (tüm roller): OPEN → FINALIZING|FAILED|CANCELLED|EXPIRED,
-- FINALIZING → COMPLETED|FAILED. Sonlanmış oturum değiştirilemez; ayrılan dosya kimliği değiştirilemez.
CREATE FUNCTION upload_sessions_guard_update() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.application_id <> OLD.application_id
     OR NEW.requirement_id <> OLD.requirement_id OR NEW.actor_type <> OLD.actor_type
     OR NEW.actor_user_id IS DISTINCT FROM OLD.actor_user_id
     OR NEW.actor_access_token_id IS DISTINCT FROM OLD.actor_access_token_id
     OR NEW.expected_version <> OLD.expected_version
     OR NEW.declared_size_bytes <> OLD.declared_size_bytes OR NEW.chunk_count <> OLD.chunk_count
     OR NEW.sha256 <> OLD.sha256 OR NEW.expires_at <> OLD.expires_at
     OR NEW.created_at <> OLD.created_at
     OR (OLD.file_id IS NOT NULL AND NEW.file_id IS DISTINCT FROM OLD.file_id) THEN
    RAISE EXCEPTION 'upload session identity is immutable' USING ERRCODE = '55000';
  END IF;
  IF NOT ((OLD.state = 'OPEN' AND NEW.state IN ('FINALIZING', 'FAILED', 'CANCELLED', 'EXPIRED'))
       OR (OLD.state = 'FINALIZING' AND NEW.state IN ('COMPLETED', 'FAILED'))) THEN
    RAISE EXCEPTION 'upload session transition % -> % not allowed', OLD.state, NEW.state
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER upload_sessions_guard_update BEFORE UPDATE ON upload_sessions
  FOR EACH ROW EXECUTE FUNCTION upload_sessions_guard_update();--> statement-breakpoint
-- Parça yalnızca süresi dolmamış OPEN oturuma eklenebilir; indeks < parça sayısı ve düz metin boyutu sunucunun
-- beyan edilen boyuttan hesapladığı değere eşit (3 999 972 baytlık dilimler, son parça kalan bayt; şifreli
-- içerik = boyut + 16 baytlık etiket — tablo CHECK'i). Oturum satırı paylaşımlı kilitlenir
-- → eşzamanlı tamamlama/iptal/süre dolumu ile sıralanır.
CREATE FUNCTION upload_session_chunks_guard_insert() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  s record;
BEGIN
  SELECT state, declared_size_bytes, chunk_count, expires_at INTO s
    FROM upload_sessions WHERE id = NEW.session_id FOR SHARE;
  IF NOT FOUND OR s.state <> 'OPEN' OR s.expires_at <= now() THEN
    RAISE EXCEPTION 'upload session is not open' USING ERRCODE = '55000';
  END IF;
  IF NEW.chunk_index >= s.chunk_count
     OR NEW.size_bytes <> LEAST(3999972, s.declared_size_bytes - NEW.chunk_index * 3999972) THEN
    RAISE EXCEPTION 'upload chunk does not match session layout' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER upload_session_chunks_guard_insert BEFORE INSERT ON upload_session_chunks
  FOR EACH ROW EXECUTE FUNCTION upload_session_chunks_guard_insert();--> statement-breakpoint
-- En az yetki: parça içeriği güncellenemez (yalnızca ekle/oku/sil); oturum metadata'sı sonlanınca silinebilir.
-- Geri alma (yalnızca ayrı onayla; DATABASE_SCHEMA §9.16): iki tablo ve iki trigger fonksiyonu kaldırılır —
-- staging geçicidir, kalıcı veri kaybı olmaz (açık oturumlar iptal sayılır).
GRANT SELECT, INSERT, UPDATE, DELETE ON upload_sessions TO cs_app_runtime;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON upload_session_chunks TO cs_app_runtime;
