-- D-178 (Product Owner, 2026-12-05): personelin müşteri adına oluşturduğu randevu hesabının bilgileri
-- (başvuru başına tek satır). Şifre ve güvenlik cevapları yalnızca AES-256-GCM şifreli
-- (secrets_ciphertext); başvuru silinince CASCADE. Runtime GRANT aynı migration'da (DELETE yok —
-- yalnızca başvuruyla CASCADE).
CREATE TABLE "application_appointment_accounts" (
	"application_id" uuid PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"email" text NOT NULL,
	"given_name" text NOT NULL,
	"surname" text NOT NULL,
	"security_question_1" text NOT NULL,
	"security_question_2" text NOT NULL,
	"security_question_3" text NOT NULL,
	"secrets_ciphertext" text NOT NULL,
	"updated_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_appointment_accounts_text_check" CHECK (char_length("application_appointment_accounts"."username") BETWEEN 1 AND 100 AND char_length("application_appointment_accounts"."email") BETWEEN 3 AND 254 AND char_length("application_appointment_accounts"."given_name") BETWEEN 1 AND 100 AND char_length("application_appointment_accounts"."surname") BETWEEN 1 AND 100 AND char_length("application_appointment_accounts"."security_question_1") BETWEEN 1 AND 200 AND char_length("application_appointment_accounts"."security_question_2") BETWEEN 1 AND 200 AND char_length("application_appointment_accounts"."security_question_3") BETWEEN 1 AND 200),
	CONSTRAINT "app_appointment_accounts_secrets_check" CHECK ("application_appointment_accounts"."secrets_ciphertext" ~ '^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$')
);
--> statement-breakpoint
ALTER TABLE "application_appointment_accounts" ADD CONSTRAINT "application_appointment_accounts_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_appointment_accounts" ADD CONSTRAINT "application_appointment_accounts_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON application_appointment_accounts TO cs_app_runtime;
