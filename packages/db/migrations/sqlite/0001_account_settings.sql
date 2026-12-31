ALTER TABLE `sessions` ADD `stays_signed_in` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- SQLite can't add a column that is required to a table with rows, so the table is made again.
CREATE TABLE `__new_users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`display_name` text NOT NULL,
	`email` text,
	`password_hash` text,
	`password_changed_at` text,
	`role` text NOT NULL,
	`status` text NOT NULL,
	`must_change_password` integer DEFAULT false NOT NULL,
	`temporary_password_expires_at` text,
	`theme` text DEFAULT 'device' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users` (`id`, `username`, `display_name`, `email`, `password_hash`, `role`, `status`, `must_change_password`, `created_at`)
SELECT `id`, `username`, `username`, `email`, `password_hash`, `role`, `status`, `must_change_password`, `created_at` FROM `users`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
ALTER TABLE `__new_users` RENAME TO `users`;--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (lower("username"));--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (lower("email"));
