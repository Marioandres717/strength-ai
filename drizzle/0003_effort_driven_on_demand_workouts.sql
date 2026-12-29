ALTER TABLE `exercise` ADD `measurement` text DEFAULT 'reps' NOT NULL;--> statement-breakpoint
ALTER TABLE `exercise` ADD `unilateral` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `exercise` ADD `on_demand_only` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `on_demand_workout_exercise` ADD `target` text;--> statement-breakpoint
ALTER TABLE `on_demand_workout_revision` ADD `blocks` text;--> statement-breakpoint
ALTER TABLE `set_log` ADD `duration_seconds` integer;