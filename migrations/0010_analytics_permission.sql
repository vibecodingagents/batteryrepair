PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_user_permissions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`permission` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`granted_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "user_permissions_permission_ck" CHECK("__new_user_permissions"."permission" in ('catalogue.edit','catalogue.publish','fitment.review','coverage.edit','analytics.read')),
	CONSTRAINT "user_permissions_active_ck" CHECK("__new_user_permissions"."active" in (0,1))
);
--> statement-breakpoint
INSERT INTO `__new_user_permissions`("id", "user_id", "permission", "active", "granted_by", "created_at") SELECT "id", "user_id", "permission", "active", "granted_by", "created_at" FROM `user_permissions`;--> statement-breakpoint
DROP TABLE `user_permissions`;--> statement-breakpoint
ALTER TABLE `__new_user_permissions` RENAME TO `user_permissions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `user_permissions_uq` ON `user_permissions` (`user_id`,`permission`);