CREATE TABLE `asset_custody_events` (
	`id` text PRIMARY KEY NOT NULL,
	`asset_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`event_type` text NOT NULL,
	`from_custodian` text,
	`to_custodian` text,
	`actor_id` text,
	`occurred_at` integer NOT NULL,
	`recorded_at` integer NOT NULL,
	`intake_id` text,
	`hold_id` text,
	`evidence_ref` text,
	`reason` text,
	`idempotency_key` text NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `battery_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`intake_id`) REFERENCES `asset_intakes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`hold_id`) REFERENCES `asset_holds`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "asset_custody_events_seq_ck" CHECK("asset_custody_events"."sequence" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `asset_custody_events_idempotency_key_unique` ON `asset_custody_events` (`idempotency_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `asset_custody_events_seq_uq` ON `asset_custody_events` (`asset_id`,`sequence`);--> statement-breakpoint
CREATE TABLE `asset_holds` (
	`id` text PRIMARY KEY NOT NULL,
	`asset_id` text NOT NULL,
	`type` text NOT NULL,
	`reason_code` text NOT NULL,
	`state` text DEFAULT 'active' NOT NULL,
	`placed_by` text,
	`placed_at` integer NOT NULL,
	`evidence_ref` text,
	`released_by` text,
	`released_at` integer,
	`release_reason` text,
	`release_evidence_ref` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `battery_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`placed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`released_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "asset_holds_type_ck" CHECK("asset_holds"."type" in ('safety','identity','ownership','quality')),
	CONSTRAINT "asset_holds_state_ck" CHECK("asset_holds"."state" in ('active','released')),
	CONSTRAINT "asset_holds_release_ck" CHECK(("asset_holds"."state" = 'active' and "asset_holds"."released_at" is null) or ("asset_holds"."state" = 'released' and "asset_holds"."released_at" is not null and "asset_holds"."released_by" is not null and "asset_holds"."release_reason" is not null))
);
--> statement-breakpoint
CREATE INDEX `asset_holds_asset_state_idx` ON `asset_holds` (`asset_id`,`state`);--> statement-breakpoint
CREATE TABLE `asset_intakes` (
	`id` text PRIMARY KEY NOT NULL,
	`asset_id` text NOT NULL,
	`job_id` text NOT NULL,
	`receiving_branch_id` text NOT NULL,
	`received_by` text NOT NULL,
	`received_at` integer NOT NULL,
	`condition_code` text NOT NULL,
	`condition_summary` text,
	`accessories` text NOT NULL,
	`handed_over_by` text NOT NULL,
	`ownership_evidence_ref` text,
	`acknowledgement_ref` text,
	`idempotency_key` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `battery_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`job_id`) REFERENCES `repair_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`receiving_branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`received_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "asset_intakes_condition_ck" CHECK("asset_intakes"."condition_code" in ('intact','cosmetic_damage','physical_damage','swollen','leaking','burnt','water_exposed')),
	CONSTRAINT "asset_intakes_handover_ck" CHECK("asset_intakes"."handed_over_by" in ('customer','customer_representative','staff_pickup'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `asset_intakes_idempotency_key_unique` ON `asset_intakes` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `asset_intakes_asset_idx` ON `asset_intakes` (`asset_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `asset_intakes_job_asset_uq` ON `asset_intakes` (`job_id`,`asset_id`);--> statement-breakpoint
CREATE TABLE `asset_job_links` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`role` text NOT NULL,
	`linked_at` integer NOT NULL,
	`actor_id` text,
	`event_key` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `repair_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`asset_id`) REFERENCES `battery_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "asset_job_links_role_ck" CHECK("asset_job_links"."role" in ('received','repaired','removed','installed','returned'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `asset_job_links_event_key_unique` ON `asset_job_links` (`event_key`);--> statement-breakpoint
CREATE INDEX `asset_job_links_job_idx` ON `asset_job_links` (`job_id`);--> statement-breakpoint
CREATE INDEX `asset_job_links_asset_idx` ON `asset_job_links` (`asset_id`);--> statement-breakpoint
CREATE TABLE `battery_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`internal_tag` text NOT NULL,
	`kind` text NOT NULL,
	`product_id` text,
	`variant_id` text,
	`manufacturer` text,
	`serial` text,
	`serial_normalized` text,
	`identification_status` text NOT NULL,
	`owner_kind` text NOT NULL,
	`owner_user_id` text,
	`owner_lead_id` text,
	`custody_state` text NOT NULL,
	`current_branch_id` text,
	`storage_location` text,
	`active_transfer_id` text,
	`active_disposition_id` text,
	`custody_sequence` integer DEFAULT 0 NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `vehicle_variants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`current_branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "battery_assets_kind_ck" CHECK("battery_assets"."kind" in ('pack','module','serialized_component')),
	CONSTRAINT "battery_assets_ident_ck" CHECK("battery_assets"."identification_status" in ('unknown','recorded','reviewed','disputed')),
	CONSTRAINT "battery_assets_serial_ck" CHECK(("battery_assets"."serial" is null) = ("battery_assets"."serial_normalized" is null) and ("battery_assets"."serial" is not null or "battery_assets"."identification_status" in ('unknown','disputed'))),
	CONSTRAINT "battery_assets_owner_ck" CHECK(("battery_assets"."owner_kind" = 'customer' and (("battery_assets"."owner_user_id" is null) <> ("battery_assets"."owner_lead_id" is null))) or ("battery_assets"."owner_kind" <> 'customer' and "battery_assets"."owner_user_id" is null and "battery_assets"."owner_lead_id" is null)),
	CONSTRAINT "battery_assets_custody_ck" CHECK("battery_assets"."custody_state" in ('in_custody','in_transfer','released','unknown')),
	CONSTRAINT "battery_assets_movement_ck" CHECK("battery_assets"."active_transfer_id" is null or "battery_assets"."active_disposition_id" is null),
	CONSTRAINT "battery_assets_demo_ck" CHECK("battery_assets"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `battery_assets_internal_tag_unique` ON `battery_assets` (`internal_tag`);--> statement-breakpoint
CREATE INDEX `battery_assets_branch_custody_idx` ON `battery_assets` (`current_branch_id`,`custody_state`);--> statement-breakpoint
CREATE INDEX `battery_assets_serial_idx` ON `battery_assets` (`serial_normalized`);--> statement-breakpoint
CREATE INDEX `battery_assets_owner_user_idx` ON `battery_assets` (`owner_user_id`);--> statement-breakpoint
CREATE INDEX `battery_assets_owner_lead_idx` ON `battery_assets` (`owner_lead_id`);--> statement-breakpoint
CREATE TABLE `repair_bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`reference` text NOT NULL,
	`lead_id` text,
	`customer_user_id` text,
	`branch_id` text NOT NULL,
	`service_id` text,
	`variant_id` text,
	`status` text DEFAULT 'triage' NOT NULL,
	`scheduled_at` integer,
	`close_reason` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `vehicle_variants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "repair_bookings_status_ck" CHECK("repair_bookings"."status" in ('triage','needs_info','scheduled','checked_in','cancelled','declined','no_show')),
	CONSTRAINT "repair_bookings_scheduled_ck" CHECK("repair_bookings"."status" <> 'scheduled' or "repair_bookings"."scheduled_at" is not null),
	CONSTRAINT "repair_bookings_close_ck" CHECK("repair_bookings"."status" not in ('cancelled','declined','no_show') or "repair_bookings"."close_reason" is not null),
	CONSTRAINT "repair_bookings_demo_ck" CHECK("repair_bookings"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `repair_bookings_reference_unique` ON `repair_bookings` (`reference`);--> statement-breakpoint
CREATE UNIQUE INDEX `repair_bookings_lead_id_unique` ON `repair_bookings` (`lead_id`);--> statement-breakpoint
CREATE INDEX `repair_bookings_branch_status_idx` ON `repair_bookings` (`branch_id`,`status`);--> statement-breakpoint
CREATE INDEX `repair_bookings_customer_idx` ON `repair_bookings` (`customer_user_id`);--> statement-breakpoint
CREATE TABLE `repair_events` (
	`id` text PRIMARY KEY NOT NULL,
	`booking_id` text NOT NULL,
	`job_id` text,
	`event_type` text NOT NULL,
	`from_status` text,
	`to_status` text,
	`actor_id` text,
	`public_message` text,
	`internal_note` text,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `repair_bookings`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`job_id`) REFERENCES `repair_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `repair_events_booking_idx` ON `repair_events` (`booking_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `repair_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`booking_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`assigned_technician_id` text,
	`safety_class` text DEFAULT 'unknown' NOT NULL,
	`status` text DEFAULT 'checked_in' NOT NULL,
	`hold_return_status` text,
	`job_kind` text DEFAULT 'original' NOT NULL,
	`parent_job_id` text,
	`close_reason` text,
	`version` integer DEFAULT 1 NOT NULL,
	`checked_in_at` integer NOT NULL,
	`completed_at` integer,
	`updated_at` integer NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `repair_bookings`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_technician_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "repair_jobs_status_ck" CHECK("repair_jobs"."status" in ('checked_in','diagnosing','quote_pending','awaiting_approval','approved','parts_pending','repair_in_progress','quality_check','ready','safety_hold','completed','cancelled','declined','rejected','expired')),
	CONSTRAINT "repair_jobs_hold_ck" CHECK(("repair_jobs"."status" = 'safety_hold') = ("repair_jobs"."hold_return_status" is not null)),
	CONSTRAINT "repair_jobs_kind_ck" CHECK("repair_jobs"."job_kind" in ('original','rework')),
	CONSTRAINT "repair_jobs_lineage_ck" CHECK(("repair_jobs"."job_kind" = 'original' and "repair_jobs"."parent_job_id" is null) or ("repair_jobs"."job_kind" = 'rework' and "repair_jobs"."parent_job_id" is not null and "repair_jobs"."parent_job_id" <> "repair_jobs"."id")),
	CONSTRAINT "repair_jobs_safety_ck" CHECK("repair_jobs"."safety_class" in ('high_voltage','low_voltage','unknown')),
	CONSTRAINT "repair_jobs_close_ck" CHECK("repair_jobs"."status" not in ('cancelled','declined','rejected','expired') or "repair_jobs"."close_reason" is not null),
	CONSTRAINT "repair_jobs_demo_ck" CHECK("repair_jobs"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `repair_jobs_booking_id_unique` ON `repair_jobs` (`booking_id`);--> statement-breakpoint
CREATE INDEX `repair_jobs_branch_status_idx` ON `repair_jobs` (`branch_id`,`status`);--> statement-breakpoint
CREATE INDEX `repair_jobs_technician_idx` ON `repair_jobs` (`assigned_technician_id`,`status`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_user_permissions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`permission` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`granted_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "user_permissions_permission_ck" CHECK("__new_user_permissions"."permission" in ('catalogue.edit','catalogue.publish','fitment.review','coverage.edit','analytics.read','leads.intake','repairs.manage','repairs.diagnose','repairs.qa','quotes.manage','asset.read','asset.intake','asset.identity.review','asset.hold.place','asset.hold.release','asset.transfer','asset.disposition.approve','cases.manage','cases.remedy.approve')),
	CONSTRAINT "user_permissions_active_ck" CHECK("__new_user_permissions"."active" in (0,1))
);
--> statement-breakpoint
INSERT INTO `__new_user_permissions`("id", "user_id", "permission", "active", "granted_by", "created_at") SELECT "id", "user_id", "permission", "active", "granted_by", "created_at" FROM `user_permissions`;--> statement-breakpoint
DROP TABLE `user_permissions`;--> statement-breakpoint
ALTER TABLE `__new_user_permissions` RENAME TO `user_permissions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `user_permissions_uq` ON `user_permissions` (`user_id`,`permission`);