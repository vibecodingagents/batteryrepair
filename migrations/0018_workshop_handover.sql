CREATE TABLE `asset_handovers` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`outcome` text NOT NULL,
	`status` text DEFAULT 'prepared' NOT NULL,
	`items_snapshot` text NOT NULL,
	`snapshot_hash` text NOT NULL,
	`payment_policy_confirmed` integer NOT NULL,
	`prepared_by` text NOT NULL,
	`prepared_at` integer NOT NULL,
	`recipient_mode` text,
	`customer_user_id` text,
	`assisted_authorization_id` text,
	`completed_by` text,
	`completed_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `repair_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`prepared_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assisted_authorization_id`) REFERENCES `assisted_customer_authorizations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`completed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "asset_handovers_outcome_ck" CHECK("asset_handovers"."outcome" in ('repaired','returned_unrepaired')),
	CONSTRAINT "asset_handovers_status_ck" CHECK("asset_handovers"."status" in ('prepared','completed','cancelled')),
	CONSTRAINT "asset_handovers_completed_ck" CHECK("asset_handovers"."status" <> 'completed' or ("asset_handovers"."completed_at" is not null and "asset_handovers"."recipient_mode" is not null and (("asset_handovers"."recipient_mode" = 'account_customer' and "asset_handovers"."customer_user_id" is not null) or ("asset_handovers"."recipient_mode" = 'assisted' and "asset_handovers"."assisted_authorization_id" is not null and "asset_handovers"."completed_by" is not null)))),
	CONSTRAINT "asset_handovers_payment_ck" CHECK("asset_handovers"."payment_policy_confirmed" in (0,1) and ("asset_handovers"."outcome" <> 'repaired' or "asset_handovers"."payment_policy_confirmed" = 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `asset_handovers_assisted_authorization_id_unique` ON `asset_handovers` (`assisted_authorization_id`);--> statement-breakpoint
CREATE INDEX `asset_handovers_job_idx` ON `asset_handovers` (`job_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `asset_handovers_open_uq` ON `asset_handovers` (`job_id`) WHERE status = 'prepared';--> statement-breakpoint
CREATE UNIQUE INDEX `asset_handovers_completed_uq` ON `asset_handovers` (`job_id`) WHERE status = 'completed';--> statement-breakpoint
CREATE TABLE `job_parts` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`product_id` text,
	`description` text NOT NULL,
	`quantity` integer NOT NULL,
	`status` text DEFAULT 'requested' NOT NULL,
	`stock_movement_id` text,
	`requested_by` text NOT NULL,
	`requested_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `repair_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "job_parts_status_ck" CHECK("job_parts"."status" in ('requested','issued','returned','cancelled')),
	CONSTRAINT "job_parts_qty_ck" CHECK("job_parts"."quantity" between 1 and 1000),
	CONSTRAINT "job_parts_movement_ck" CHECK("job_parts"."status" not in ('issued','returned') or "job_parts"."stock_movement_id" is not null)
);
--> statement-breakpoint
CREATE INDEX `job_parts_job_idx` ON `job_parts` (`job_id`,`status`);--> statement-breakpoint
CREATE TABLE `job_work_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`summary` text NOT NULL,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `repair_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `job_work_logs_job_idx` ON `job_work_logs` (`job_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `qa_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`attempt` integer NOT NULL,
	`result` text NOT NULL,
	`checklist` text NOT NULL,
	`notes` text,
	`reviewer_id` text NOT NULL,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `repair_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewer_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "qa_checks_result_ck" CHECK("qa_checks"."result" in ('pass','fail')),
	CONSTRAINT "qa_checks_fail_notes_ck" CHECK("qa_checks"."result" = 'pass' or "qa_checks"."notes" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `qa_checks_job_attempt_uq` ON `qa_checks` (`job_id`,`attempt`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_assisted_customer_authorizations` (
	`id` text PRIMARY KEY NOT NULL,
	`resource_type` text NOT NULL,
	`resource_id` text NOT NULL,
	`action` text NOT NULL,
	`owner_user_id` text,
	`owner_lead_id` text,
	`expected_resource_version` integer NOT NULL,
	`snapshot_hash` text NOT NULL,
	`acknowledgement_method` text NOT NULL,
	`acknowledged_at` integer NOT NULL,
	`ownership_check` text NOT NULL,
	`evidence_ref` text NOT NULL,
	`recorded_by` text NOT NULL,
	`reviewed_by` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`created_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "assisted_auth_resource_ck" CHECK("__new_assisted_customer_authorizations"."resource_type" in ('repair_quote','asset_handover')),
	CONSTRAINT "assisted_auth_action_ck" CHECK("__new_assisted_customer_authorizations"."action" in ('quote_approve','quote_reject','asset_handover')),
	CONSTRAINT "assisted_auth_owner_ck" CHECK(("__new_assisted_customer_authorizations"."owner_user_id" is null) <> ("__new_assisted_customer_authorizations"."owner_lead_id" is null)),
	CONSTRAINT "assisted_auth_status_ck" CHECK("__new_assisted_customer_authorizations"."status" in ('pending','consumed','rejected','revoked','expired')),
	CONSTRAINT "assisted_auth_consumed_ck" CHECK(("__new_assisted_customer_authorizations"."status" = 'consumed') = ("__new_assisted_customer_authorizations"."consumed_at" is not null and "__new_assisted_customer_authorizations"."reviewed_by" is not null)),
	CONSTRAINT "assisted_auth_reviewer_ck" CHECK("__new_assisted_customer_authorizations"."reviewed_by" is null or "__new_assisted_customer_authorizations"."reviewed_by" <> "__new_assisted_customer_authorizations"."recorded_by")
);
--> statement-breakpoint
INSERT INTO `__new_assisted_customer_authorizations`("id", "resource_type", "resource_id", "action", "owner_user_id", "owner_lead_id", "expected_resource_version", "snapshot_hash", "acknowledgement_method", "acknowledged_at", "ownership_check", "evidence_ref", "recorded_by", "reviewed_by", "status", "expires_at", "consumed_at", "created_at", "version") SELECT "id", "resource_type", "resource_id", "action", "owner_user_id", "owner_lead_id", "expected_resource_version", "snapshot_hash", "acknowledgement_method", "acknowledged_at", "ownership_check", "evidence_ref", "recorded_by", "reviewed_by", "status", "expires_at", "consumed_at", "created_at", "version" FROM `assisted_customer_authorizations`;--> statement-breakpoint
DROP TABLE `assisted_customer_authorizations`;--> statement-breakpoint
ALTER TABLE `__new_assisted_customer_authorizations` RENAME TO `assisted_customer_authorizations`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `assisted_auth_resource_idx` ON `assisted_customer_authorizations` (`resource_type`,`resource_id`,`status`);