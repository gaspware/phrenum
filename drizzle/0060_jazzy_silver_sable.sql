CREATE TABLE "goal_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"goal_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"report" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"objective" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"reason" text,
	"max_steps" integer NOT NULL,
	"max_tokens" integer NOT NULL,
	"max_usd" double precision,
	"deadline" timestamp with time zone NOT NULL,
	"open_pull_request" boolean DEFAULT false NOT NULL,
	"conversation_id" uuid,
	"busy" boolean DEFAULT false NOT NULL,
	"note" text,
	"pull_request" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "model_usage" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "goal_steps" ADD CONSTRAINT "goal_steps_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goal_steps_goal_id_index" ON "goal_steps" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "goals_project_id_index" ON "goals" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "goals_status_index" ON "goals" USING btree ("status");