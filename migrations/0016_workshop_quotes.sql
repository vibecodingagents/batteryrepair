CREATE TABLE `assisted_customer_authorizations` (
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
	CONSTRAINT "assisted_auth_resource_ck" CHECK("assisted_customer_authorizations"."resource_type" in ('repair_quote')),
	CONSTRAINT "assisted_auth_action_ck" CHECK("assisted_customer_authorizations"."action" in ('quote_approve','quote_reject')),
	CONSTRAINT "assisted_auth_owner_ck" CHECK(("assisted_customer_authorizations"."owner_user_id" is null) <> ("assisted_customer_authorizations"."owner_lead_id" is null)),
	CONSTRAINT "assisted_auth_status_ck" CHECK("assisted_customer_authorizations"."status" in ('pending','consumed','rejected','revoked','expired')),
	CONSTRAINT "assisted_auth_consumed_ck" CHECK(("assisted_customer_authorizations"."status" = 'consumed') = ("assisted_customer_authorizations"."consumed_at" is not null and "assisted_customer_authorizations"."reviewed_by" is not null)),
	CONSTRAINT "assisted_auth_reviewer_ck" CHECK("assisted_customer_authorizations"."reviewed_by" is null or "assisted_customer_authorizations"."reviewed_by" <> "assisted_customer_authorizations"."recorded_by")
);
--> statement-breakpoint
CREATE INDEX `assisted_auth_resource_idx` ON `assisted_customer_authorizations` (`resource_type`,`resource_id`,`status`);--> statement-breakpoint
CREATE TABLE `diagnostic_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`version` integer NOT NULL,
	`findings` text NOT NULL,
	`measurements` text,
	`suspected_cause` text,
	`recommendation` text NOT NULL,
	`safety_decision` text NOT NULL,
	`customer_summary` text NOT NULL,
	`author_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`published_at` integer,
	`published_by` text,
	FOREIGN KEY (`job_id`) REFERENCES `repair_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`published_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "diagnostic_reports_recommendation_ck" CHECK("diagnostic_reports"."recommendation" in ('repair','replace_component','replace_pack','not_economical','not_repairable','no_fault_found')),
	CONSTRAINT "diagnostic_reports_safety_ck" CHECK("diagnostic_reports"."safety_decision" in ('safe_to_proceed','restricted_handling','unsafe_do_not_proceed')),
	CONSTRAINT "diagnostic_reports_publish_ck" CHECK(("diagnostic_reports"."published_at" is null) = ("diagnostic_reports"."published_by" is null)),
	CONSTRAINT "diagnostic_reports_version_ck" CHECK("diagnostic_reports"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `diagnostic_reports_job_version_uq` ON `diagnostic_reports` (`job_id`,`version`);--> statement-breakpoint
CREATE TABLE `quote_decisions` (
	`id` text PRIMARY KEY NOT NULL,
	`quote_id` text NOT NULL,
	`decision` text NOT NULL,
	`decided_at` integer NOT NULL,
	`approved_snapshot_hash` text NOT NULL,
	`approval_mode` text NOT NULL,
	`customer_user_id` text,
	`owner_lead_id` text,
	`assisted_authorization_id` text,
	`staff_recorder_id` text,
	`staff_reviewer_id` text,
	FOREIGN KEY (`quote_id`) REFERENCES `repair_quotes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assisted_authorization_id`) REFERENCES `assisted_customer_authorizations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_recorder_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_reviewer_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "quote_decisions_decision_ck" CHECK("quote_decisions"."decision" in ('approved','rejected')),
	CONSTRAINT "quote_decisions_mode_ck" CHECK(("quote_decisions"."approval_mode" = 'self_service' and "quote_decisions"."customer_user_id" is not null and "quote_decisions"."assisted_authorization_id" is null and "quote_decisions"."staff_recorder_id" is null)
          or ("quote_decisions"."approval_mode" = 'assisted' and "quote_decisions"."assisted_authorization_id" is not null and "quote_decisions"."staff_recorder_id" is not null and "quote_decisions"."staff_reviewer_id" is not null and "quote_decisions"."staff_reviewer_id" <> "quote_decisions"."staff_recorder_id")),
	CONSTRAINT "quote_decisions_owner_ck" CHECK("quote_decisions"."customer_user_id" is not null or "quote_decisions"."owner_lead_id" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quote_decisions_quote_id_unique` ON `quote_decisions` (`quote_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `quote_decisions_assisted_authorization_id_unique` ON `quote_decisions` (`assisted_authorization_id`);--> statement-breakpoint
CREATE TABLE `quote_items` (
	`id` text PRIMARY KEY NOT NULL,
	`quote_id` text NOT NULL,
	`line_no` integer NOT NULL,
	`kind` text NOT NULL,
	`product_id` text,
	`description` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_paise` integer NOT NULL,
	`amount_paise` integer NOT NULL,
	FOREIGN KEY (`quote_id`) REFERENCES `repair_quotes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "quote_items_kind_ck" CHECK("quote_items"."kind" in ('labour','part','diagnostic','other')),
	CONSTRAINT "quote_items_qty_ck" CHECK("quote_items"."quantity" between 1 and 1000),
	CONSTRAINT "quote_items_unit_ck" CHECK("quote_items"."unit_paise" between 0 and 100000000000),
	CONSTRAINT "quote_items_amount_ck" CHECK("quote_items"."amount_paise" = "quote_items"."quantity" * "quote_items"."unit_paise")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quote_items_line_uq` ON `quote_items` (`quote_id`,`line_no`);--> statement-breakpoint
CREATE TABLE `repair_quotes` (
	`id` text PRIMARY KEY NOT NULL,
	`booking_id` text NOT NULL,
	`job_id` text NOT NULL,
	`quote_version` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`total_paise` integer NOT NULL,
	`terms_version` text NOT NULL,
	`terms_snapshot` text NOT NULL,
	`customer_note` text,
	`expires_at` integer,
	`snapshot_hash` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`sent_at` integer,
	`sent_by` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `repair_bookings`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`job_id`) REFERENCES `repair_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sent_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "repair_quotes_status_ck" CHECK("repair_quotes"."status" in ('draft','sent','approved','rejected','expired','superseded')),
	CONSTRAINT "repair_quotes_total_ck" CHECK("repair_quotes"."total_paise" between 0 and 1000000000000),
	CONSTRAINT "repair_quotes_sent_ck" CHECK("repair_quotes"."status" = 'draft' or ("repair_quotes"."sent_at" is not null and "repair_quotes"."expires_at" is not null and "repair_quotes"."snapshot_hash" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `repair_quotes_booking_version_uq` ON `repair_quotes` (`booking_id`,`quote_version`);--> statement-breakpoint
CREATE INDEX `repair_quotes_job_status_idx` ON `repair_quotes` (`job_id`,`status`);