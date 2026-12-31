CREATE TABLE `workout_exercise_swap` (
	`workout_log_id` text NOT NULL,
	`prescription_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`details` text NOT NULL,
	PRIMARY KEY(`workout_log_id`, `prescription_id`),
	FOREIGN KEY (`workout_log_id`) REFERENCES `workout_log`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`exercise_id`) REFERENCES `exercise`(`id`) ON UPDATE no action ON DELETE no action
);
