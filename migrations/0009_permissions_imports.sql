CREATE TABLE `catalogue_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`checksum` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`status` text NOT NULL,
	`row_count` integer NOT NULL,
	`error_count` integer NOT NULL,
	`created_at` integer NOT NULL,
	`committed_at` integer,
	FOREIGN KEY (`uploaded_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "catalogue_imports_kind_ck" CHECK("catalogue_imports"."kind" in ('models')),
	CONSTRAINT "catalogue_imports_status_ck" CHECK("catalogue_imports"."status" in ('previewed','committed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `catalogue_imports_checksum_unique` ON `catalogue_imports` (`checksum`);--> statement-breakpoint
CREATE TABLE `user_permissions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`permission` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`granted_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "user_permissions_permission_ck" CHECK("user_permissions"."permission" in ('catalogue.edit','catalogue.publish','fitment.review','coverage.edit')),
	CONSTRAINT "user_permissions_active_ck" CHECK("user_permissions"."active" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_permissions_uq` ON `user_permissions` (`user_id`,`permission`);