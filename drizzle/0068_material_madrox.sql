ALTER TABLE "project_limits" ALTER COLUMN "run_tokens" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "project_limits" ALTER COLUMN "project_tokens" DROP NOT NULL;--> statement-breakpoint
-- The old defaults were small. A row holding exactly these gets the new ones; other values were chosen.
UPDATE "project_limits" SET "run_tokens" = 10000000 WHERE "run_tokens" = 200000;--> statement-breakpoint
UPDATE "project_limits" SET "project_tokens" = 100000000 WHERE "project_tokens" = 2000000;
--> statement-breakpoint
UPDATE "project_limits" SET "max_steps" = 200 WHERE "max_steps" = 40;--> statement-breakpoint
UPDATE "project_limits" SET "max_subagent_calls" = 40 WHERE "max_subagent_calls" = 12;
