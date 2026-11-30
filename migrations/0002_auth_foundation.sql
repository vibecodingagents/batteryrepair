CREATE TABLE `auth_policy` (
	`id` text PRIMARY KEY NOT NULL,
	`schema_version` integer NOT NULL,
	`version` integer NOT NULL,
	`flags_json` text NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	CONSTRAINT "auth_policy_singleton_ck" CHECK("auth_policy"."id" = 'singleton'),
	CONSTRAINT "auth_policy_version_ck" CHECK("auth_policy"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE `auth_policy_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`actor_id` text,
	`reason` text NOT NULL,
	`before_json` text NOT NULL,
	`after_json` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`request_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_policy_audit_version_unique` ON `auth_policy_audit` (`version`);--> statement-breakpoint
CREATE INDEX `auth_policy_audit_occurred_idx` ON `auth_policy_audit` (`occurred_at`);--> statement-breakpoint
CREATE TABLE `auth_provider_readiness` (
	`provider` text PRIMARY KEY NOT NULL,
	`implementation_version` text NOT NULL,
	`config_fingerprint` text NOT NULL,
	`status` text NOT NULL,
	`checked_at` integer NOT NULL,
	`approved_by` text,
	`approved_at` integer,
	`approval_expiry` integer,
	`failure_category` text,
	CONSTRAINT "auth_provider_readiness_provider_ck" CHECK("auth_provider_readiness"."provider" in ('email_sender','google','turnstile')),
	CONSTRAINT "auth_provider_readiness_status_ck" CHECK("auth_provider_readiness"."status" in ('ready','needs_review','error'))
);
--> statement-breakpoint
CREATE TABLE `auth_rate_buckets` (
	`scope_key_hash` text NOT NULL,
	`window_start` integer NOT NULL,
	`count` integer NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT "auth_rate_buckets_count_ck" CHECK("auth_rate_buckets"."count" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_rate_buckets_pk` ON `auth_rate_buckets` (`scope_key_hash`,`window_start`);--> statement-breakpoint
CREATE INDEX `auth_rate_buckets_expires_idx` ON `auth_rate_buckets` (`expires_at`);--> statement-breakpoint
CREATE TABLE `environment_initialization` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_user_id` text NOT NULL,
	`grant_id` text NOT NULL,
	`completed_at` integer NOT NULL,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`grant_id`) REFERENCES `owner_setup_grants`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "environment_initialization_singleton_ck" CHECK("environment_initialization"."id" = 'singleton')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `environment_initialization_grant_id_unique` ON `environment_initialization` (`grant_id`);--> statement-breakpoint
CREATE TABLE `guest_resource_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`resource_type` text NOT NULL,
	`resource_id` text NOT NULL,
	`permitted_action` text NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `guest_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "guest_resource_grants_type_ck" CHECK("guest_resource_grants"."resource_type" in ('booking','cart','order')),
	CONSTRAINT "guest_resource_grants_action_ck" CHECK("guest_resource_grants"."permitted_action" in ('view_confirmation','update_cart','create_payment'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guest_resource_grants_scope_uq` ON `guest_resource_grants` (`session_id`,`resource_type`,`resource_id`,`permitted_action`);--> statement-breakpoint
CREATE INDEX `guest_resource_grants_expires_idx` ON `guest_resource_grants` (`expires_at`);--> statement-breakpoint
CREATE TABLE `guest_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guest_sessions_token_hash_unique` ON `guest_sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `guest_sessions_expires_idx` ON `guest_sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `owner_setup_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`target_email` text NOT NULL,
	`environment_origin` text NOT NULL,
	`purpose` text NOT NULL,
	`status` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`created_by_ref` text NOT NULL,
	`consumed_at` integer,
	`consumed_user_id` text,
	FOREIGN KEY (`consumed_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "owner_setup_grants_purpose_ck" CHECK("owner_setup_grants"."purpose" in ('first_owner')),
	CONSTRAINT "owner_setup_grants_status_ck" CHECK("owner_setup_grants"."status" in ('pending','consumed','expired','revoked')),
	CONSTRAINT "owner_setup_grants_consumed_ck" CHECK(("owner_setup_grants"."status" = 'consumed') = ("owner_setup_grants"."consumed_at" is not null and "owner_setup_grants"."consumed_user_id" is not null))
);
--> statement-breakpoint
CREATE INDEX `owner_setup_grants_email_idx` ON `owner_setup_grants` (`target_email`,`status`);--> statement-breakpoint
CREATE TABLE `privileged_invites` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`branch_scope` text DEFAULT '' NOT NULL,
	`branch_id` text,
	`status` text NOT NULL,
	`invited_by` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`consumed_at` integer,
	`consumed_user_id` text,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`invited_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`consumed_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "privileged_invites_role_ck" CHECK("privileged_invites"."role" in ('admin','staff','technician')),
	CONSTRAINT "privileged_invites_status_ck" CHECK("privileged_invites"."status" in ('pending','consumed','expired','revoked')),
	CONSTRAINT "privileged_invites_scope_ck" CHECK(("privileged_invites"."branch_id" is null and "privileged_invites"."branch_scope" = '') or ("privileged_invites"."branch_id" is not null and "privileged_invites"."branch_scope" = "privileged_invites"."branch_id"))
);
--> statement-breakpoint
CREATE INDEX `privileged_invites_email_idx` ON `privileged_invites` (`email`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `privileged_invites_one_pending_uq` ON `privileged_invites` (`email`,`role`,`branch_scope`) WHERE "privileged_invites"."status" = 'pending';