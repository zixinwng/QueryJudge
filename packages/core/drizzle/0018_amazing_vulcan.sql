CREATE TABLE `gate_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_fingerprint` text DEFAULT '' NOT NULL,
	`mode` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`verdict` text,
	`source_ref_json` text DEFAULT '{}' NOT NULL,
	`baseline_round_id` text,
	`candidate_round_id` text,
	`thresholds_json` text DEFAULT '{}' NOT NULL,
	`metrics_json` text,
	`failed_checks_json` text DEFAULT '[]' NOT NULL,
	`regressed_queries_json` text DEFAULT '[]' NOT NULL,
	`callback_url` text,
	`callback_status` text,
	`error_code` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gate_runs_project_id_idempotency_key_unique` ON `gate_runs` (`project_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `gate_runs_tenant_id_project_id_created_at_idx` ON `gate_runs` (`tenant_id`,`project_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `project_webhooks` ADD `events_json` text DEFAULT '["round.completed"]' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `symptom_tags_config` text DEFAULT '{"enabled":false,"require_below_grade":null,"tags":[]}' NOT NULL;--> statement-breakpoint
ALTER TABLE `gold_labels` ADD `symptom_tags_json` text;--> statement-breakpoint
ALTER TABLE `judgments` ADD `symptom_tags_json` text;