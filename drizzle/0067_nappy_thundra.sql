CREATE TABLE "feedback_ideas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"title" text NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"votes" integer DEFAULT 0 NOT NULL,
	"conversation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedback_votes" (
	"idea_id" uuid NOT NULL,
	"voter" text NOT NULL,
	CONSTRAINT "feedback_votes_idea_id_voter_pk" PRIMARY KEY("idea_id","voter")
);
--> statement-breakpoint
CREATE TABLE "visit_counts" (
	"project_id" uuid NOT NULL,
	"day" text NOT NULL,
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "visit_counts_project_id_day_kind_value_pk" PRIMARY KEY("project_id","day","kind","value")
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "feedback_key" text;--> statement-breakpoint
ALTER TABLE "feedback_ideas" ADD CONSTRAINT "feedback_ideas_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_ideas" ADD CONSTRAINT "feedback_ideas_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_votes" ADD CONSTRAINT "feedback_votes_idea_id_feedback_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."feedback_ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_counts" ADD CONSTRAINT "visit_counts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_ideas_project_id_created_at_index" ON "feedback_ideas" USING btree ("project_id","created_at");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_feedbackKey_unique" UNIQUE("feedback_key");