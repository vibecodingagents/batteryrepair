DROP INDEX `in_app_notifications_outbox_id_unique`;--> statement-breakpoint
CREATE UNIQUE INDEX `in_app_notifications_outbox_user_uq` ON `in_app_notifications` (`outbox_id`,`user_id`);