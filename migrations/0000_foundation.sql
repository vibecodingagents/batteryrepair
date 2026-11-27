CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `account_provider_account_uq` ON `account` (`provider_id`,`account_id`);--> statement-breakpoint
CREATE TABLE `analytics_domain_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`event_key` text NOT NULL,
	`event_type` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`dimensions` text,
	`occurred_at` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` integer,
	`lease_until` integer,
	CONSTRAINT "analytics_domain_outbox_status_ck" CHECK("analytics_domain_outbox"."status" in ('pending','processed','dead'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `analytics_domain_outbox_event_key_unique` ON `analytics_domain_outbox` (`event_key`);--> statement-breakpoint
CREATE INDEX `analytics_domain_outbox_status_idx` ON `analytics_domain_outbox` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `analytics_events` (
	`event_id` text PRIMARY KEY NOT NULL,
	`event_name` text NOT NULL,
	`schema_version` integer NOT NULL,
	`occurred_at` integer NOT NULL,
	`received_at` integer NOT NULL,
	`session_key` text,
	`route_group` text NOT NULL,
	`dimensions` text,
	`result_bucket` text,
	`source_group` text,
	`is_demo` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "analytics_events_is_demo_ck" CHECK("analytics_events"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE INDEX `analytics_events_name_time_idx` ON `analytics_events` (`event_name`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `analytics_events_received_idx` ON `analytics_events` (`received_at`);--> statement-breakpoint
CREATE TABLE `analytics_sync_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`report_key` text NOT NULL,
	`range_start` text NOT NULL,
	`range_end` text NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`status` text NOT NULL,
	`row_count` integer,
	`error_code` text,
	`next_retry_at` integer,
	CONSTRAINT "analytics_sync_runs_provider_ck" CHECK("analytics_sync_runs"."provider" in ('ga4','gsc','google_ads','clarity','internal')),
	CONSTRAINT "analytics_sync_runs_status_ck" CHECK("analytics_sync_runs"."status" in ('running','succeeded','failed','skipped_unconfigured'))
);
--> statement-breakpoint
CREATE INDEX `analytics_sync_runs_provider_idx` ON `analytics_sync_runs` (`provider`,`report_key`,`started_at`);--> statement-breakpoint
CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text,
	`action` text NOT NULL,
	`resource_type` text NOT NULL,
	`resource_id` text,
	`request_id` text,
	`outcome` text NOT NULL,
	`metadata` text,
	`occurred_at` integer NOT NULL,
	CONSTRAINT "audit_events_outcome_ck" CHECK("audit_events"."outcome" in ('success','failure','denied'))
);
--> statement-breakpoint
CREATE INDEX `audit_events_resource_idx` ON `audit_events` (`resource_type`,`resource_id`);--> statement-breakpoint
CREATE INDEX `audit_events_occurred_idx` ON `audit_events` (`occurred_at`);--> statement-breakpoint
CREATE TABLE `auth_audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text,
	`event_type` text NOT NULL,
	`outcome` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`request_id` text,
	CONSTRAINT "auth_audit_events_outcome_ck" CHECK("auth_audit_events"."outcome" in ('success','failure','denied'))
);
--> statement-breakpoint
CREATE INDEX `auth_audit_events_occurred_idx` ON `auth_audit_events` (`occurred_at`);--> statement-breakpoint
CREATE TABLE `branches` (
	`id` text PRIMARY KEY NOT NULL,
	`city_id` text NOT NULL,
	`name` text NOT NULL,
	`address` text,
	`hours` text,
	`contact` text,
	`active` integer DEFAULT 0 NOT NULL,
	`readiness_verified_at` integer,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`city_id`) REFERENCES `cities`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "branches_active_ck" CHECK("branches"."active" in (0,1)),
	CONSTRAINT "branches_is_demo_ck" CHECK("branches"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE INDEX `branches_city_idx` ON `branches` (`city_id`);--> statement-breakpoint
CREATE TABLE `cities` (
	`id` text PRIMARY KEY NOT NULL,
	`state_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`publish_status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`state_id`) REFERENCES `states`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cities_publish_ck" CHECK("cities"."publish_status" in ('draft','review','published','archived')),
	CONSTRAINT "cities_slug_ck" CHECK("cities"."slug" glob '[a-z0-9]*' and "cities"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "cities_is_demo_ck" CHECK("cities"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cities_state_slug_uq` ON `cities` (`state_id`,`slug`);--> statement-breakpoint
CREATE TABLE `file_objects` (
	`id` text PRIMARY KEY NOT NULL,
	`storage_key` text NOT NULL,
	`bucket` text NOT NULL,
	`owner_user_id` text,
	`classification` text NOT NULL,
	`mime_type` text NOT NULL,
	`byte_size` integer NOT NULL,
	`sha256` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`download_name` text,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "file_objects_bucket_ck" CHECK("file_objects"."bucket" in ('private','public')),
	CONSTRAINT "file_objects_status_ck" CHECK("file_objects"."status" in ('pending','quarantined','ready','rejected','deleted')),
	CONSTRAINT "file_objects_size_ck" CHECK("file_objects"."byte_size" >= 0),
	CONSTRAINT "file_objects_is_demo_ck" CHECK("file_objects"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `file_objects_storage_key_unique` ON `file_objects` (`storage_key`);--> statement-breakpoint
CREATE INDEX `file_objects_owner_idx` ON `file_objects` (`owner_user_id`);--> statement-breakpoint
CREATE TABLE `idempotency_keys` (
	`key` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`result_ref` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idempotency_keys_expires_idx` ON `idempotency_keys` (`expires_at`);--> statement-breakpoint
CREATE TABLE `job_registry` (
	`job_key` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT 0 NOT NULL,
	`schedule` text NOT NULL,
	`lease_owner` text,
	`lease_until` integer,
	`fencing_token` integer DEFAULT 0 NOT NULL,
	`cursor` text,
	`attempt` integer DEFAULT 0 NOT NULL,
	`last_run_id` text,
	`last_success_at` integer,
	`last_error_category` text,
	`updated_at` integer NOT NULL,
	CONSTRAINT "job_registry_enabled_ck" CHECK("job_registry"."enabled" in (0,1))
);
--> statement-breakpoint
CREATE TABLE `job_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`job_key` text NOT NULL,
	`fencing_token` integer NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`status` text NOT NULL,
	`items_processed` integer DEFAULT 0 NOT NULL,
	`error_category` text,
	FOREIGN KEY (`job_key`) REFERENCES `job_registry`(`job_key`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "job_runs_status_ck" CHECK("job_runs"."status" in ('running','succeeded','failed','lost'))
);
--> statement-breakpoint
CREATE INDEX `job_runs_job_started_idx` ON `job_runs` (`job_key`,`started_at`);--> statement-breakpoint
CREATE TABLE `mutation_guards` (
	`mutation_id` text PRIMARY KEY NOT NULL,
	`ok` integer NOT NULL,
	CONSTRAINT "mutation_guards_ok_ck" CHECK("mutation_guards"."ok" = 1)
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`display_name` text,
	`status` text DEFAULT 'active' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "profiles_status_ck" CHECK("profiles"."status" in ('active','suspended','closed')),
	CONSTRAINT "profiles_is_demo_ck" CHECK("profiles"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE TABLE `rate_limit` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`count` integer NOT NULL,
	`last_request` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rate_limit_key_unique` ON `rate_limit` (`key`);--> statement-breakpoint
CREATE TABLE `role_memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`branch_scope` text DEFAULT '' NOT NULL,
	`branch_id` text,
	`active` integer DEFAULT 1 NOT NULL,
	`granted_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "role_memberships_active_ck" CHECK("role_memberships"."active" in (0,1)),
	CONSTRAINT "role_memberships_role_ck" CHECK("role_memberships"."role" in ('customer','super_admin','admin','staff','technician','vendor_owner','vendor_agent')),
	CONSTRAINT "role_memberships_scope_ck" CHECK(("role_memberships"."branch_id" is null and "role_memberships"."branch_scope" = '') or ("role_memberships"."branch_id" is not null and "role_memberships"."branch_scope" = "role_memberships"."branch_id"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `role_memberships_scope_uq` ON `role_memberships` (`user_id`,`role`,`branch_scope`);--> statement-breakpoint
CREATE INDEX `role_memberships_user_active_idx` ON `role_memberships` (`user_id`,`active`);--> statement-breakpoint
CREATE TABLE `service_areas` (
	`id` text PRIMARY KEY NOT NULL,
	`city_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`publish_status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`city_id`) REFERENCES `cities`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "service_areas_publish_ck" CHECK("service_areas"."publish_status" in ('draft','review','published','archived')),
	CONSTRAINT "service_areas_slug_ck" CHECK("service_areas"."slug" glob '[a-z0-9]*' and "service_areas"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "service_areas_is_demo_ck" CHECK("service_areas"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_areas_city_slug_uq` ON `service_areas` (`city_id`,`slug`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `session_assurance` (
	`session_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`method` text NOT NULL,
	`verified_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "session_assurance_method_ck" CHECK("session_assurance"."method" in ('totp'))
);
--> statement-breakpoint
CREATE INDEX `session_assurance_user_idx` ON `session_assurance` (`user_id`);--> statement-breakpoint
CREATE TABLE `states` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`type` text NOT NULL,
	`publish_status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "states_type_ck" CHECK("states"."type" in ('state','ut')),
	CONSTRAINT "states_publish_ck" CHECK("states"."publish_status" in ('draft','review','published','archived')),
	CONSTRAINT "states_slug_ck" CHECK("states"."slug" glob '[a-z0-9]*' and "states"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "states_is_demo_ck" CHECK("states"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `states_slug_unique` ON `states` (`slug`);--> statement-breakpoint
CREATE TABLE `two_factor` (
	`id` text PRIMARY KEY NOT NULL,
	`secret` text NOT NULL,
	`backup_codes` text NOT NULL,
	`user_id` text NOT NULL,
	`verified` integer DEFAULT true,
	`failed_verification_count` integer DEFAULT 0,
	`locked_until` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `two_factor_secret_idx` ON `two_factor` (`secret`);--> statement-breakpoint
CREATE INDEX `two_factor_user_id_idx` ON `two_factor` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`two_factor_enabled` integer DEFAULT false,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);