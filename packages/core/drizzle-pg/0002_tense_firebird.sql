CREATE TABLE "gate_runs" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"tenant_id" text COLLATE "C" NOT NULL,
	"project_id" text COLLATE "C" NOT NULL,
	"idempotency_key" text COLLATE "C" NOT NULL,
	"request_fingerprint" text COLLATE "C" DEFAULT '' NOT NULL,
	"mode" text COLLATE "C" NOT NULL,
	"status" text COLLATE "C" DEFAULT 'queued' NOT NULL,
	"verdict" text COLLATE "C",
	"source_ref_json" text COLLATE "C" DEFAULT '{}' NOT NULL,
	"baseline_round_id" text COLLATE "C",
	"candidate_round_id" text COLLATE "C",
	"thresholds_json" text COLLATE "C" DEFAULT '{}' NOT NULL,
	"metrics_json" text COLLATE "C",
	"failed_checks_json" text COLLATE "C" DEFAULT '[]' NOT NULL,
	"regressed_queries_json" text COLLATE "C" DEFAULT '[]' NOT NULL,
	"callback_url" text COLLATE "C",
	"callback_status" text COLLATE "C",
	"error_code" text COLLATE "C",
	"created_at" timestamp (0) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (0) with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp (0) with time zone
);
--> statement-breakpoint
ALTER TABLE "project_webhooks" ADD COLUMN "events_json" text COLLATE "C" DEFAULT '["round.completed"]' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "symptom_tags_config" text COLLATE "C" DEFAULT '{"enabled":false,"require_below_grade":null,"tags":[]}' NOT NULL;--> statement-breakpoint
ALTER TABLE "gold_labels" ADD COLUMN "symptom_tags_json" text COLLATE "C";--> statement-breakpoint
ALTER TABLE "judgments" ADD COLUMN "symptom_tags_json" text COLLATE "C";--> statement-breakpoint
ALTER TABLE "gate_runs" ADD CONSTRAINT "gate_runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gate_runs_project_id_idempotency_key_unique" ON "gate_runs" USING btree ("project_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "gate_runs_tenant_id_project_id_created_at_idx" ON "gate_runs" USING btree ("tenant_id","project_id","created_at");
