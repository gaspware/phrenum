ALTER TABLE "projects" ADD COLUMN "coolify_test_app" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "domain" jsonb;--> statement-breakpoint
ALTER TABLE "sftp_targets" ADD COLUMN "test_dir" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sftp_targets" ADD COLUMN "tested_digest" text;