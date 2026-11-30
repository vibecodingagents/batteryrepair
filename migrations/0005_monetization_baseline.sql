CREATE TABLE `monetization_content_policy` (
	`id` text PRIMARY KEY NOT NULL,
	`content_type` text NOT NULL,
	`content_id` text NOT NULL,
	`editorial_class` text NOT NULL,
	`approved_for_ads` integer DEFAULT 0 NOT NULL,
	`approved_by` text,
	`approved_at` integer,
	`reviewed_revision` integer NOT NULL,
	FOREIGN KEY (`approved_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "monetization_content_policy_approved_ck" CHECK("monetization_content_policy"."approved_for_ads" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `monetization_content_policy_identity_uq` ON `monetization_content_policy` (`content_type`,`content_id`);--> statement-breakpoint
CREATE TABLE `monetization_placements` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`page_kind` text NOT NULL,
	`format` text NOT NULL,
	`enabled` integer DEFAULT 0 NOT NULL,
	`desktop` integer NOT NULL,
	`mobile` integer NOT NULL,
	`provider_slot_id` text,
	`revision` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "monetization_placements_enabled_ck" CHECK("monetization_placements"."enabled" in (0,1) and "monetization_placements"."desktop" in (0,1) and "monetization_placements"."mobile" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `monetization_placements_key_unique` ON `monetization_placements` (`key`);--> statement-breakpoint
CREATE TABLE `monetization_policy_history` (
	`id` text PRIMARY KEY NOT NULL,
	`prior_revision` integer NOT NULL,
	`new_revision` integer NOT NULL,
	`action` text NOT NULL,
	`changed_json` text NOT NULL,
	`actor_id` text,
	`reason` text NOT NULL,
	`request_id` text,
	`occurred_at` integer NOT NULL,
	CONSTRAINT "monetization_history_action_ck" CHECK("monetization_policy_history"."action" in ('save','pause','resume','activate'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `monetization_policy_history_new_revision_unique` ON `monetization_policy_history` (`new_revision`);--> statement-breakpoint
CREATE INDEX `monetization_history_occurred_idx` ON `monetization_policy_history` (`occurred_at`);--> statement-breakpoint
CREATE TABLE `monetization_provider_readiness` (
	`channel` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`config_revision` integer NOT NULL,
	`evidence_ref` text,
	`checked_at` integer NOT NULL,
	`expires_at` integer,
	`approved_by` text,
	`approved_at` integer,
	CONSTRAINT "monetization_readiness_channel_ck" CHECK("monetization_provider_readiness"."channel" in ('adsense','sponsors','affiliates','adsense_reporting')),
	CONSTRAINT "monetization_readiness_state_ck" CHECK("monetization_provider_readiness"."state" in ('unconfigured','pending','ready','blocked','revoked'))
);
--> statement-breakpoint
CREATE TABLE `monetization_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`schema_version` integer NOT NULL,
	`revision` integer NOT NULL,
	`desired_flags_json` text NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	CONSTRAINT "monetization_settings_singleton_ck" CHECK("monetization_settings"."id" = 'singleton'),
	CONSTRAINT "monetization_settings_revision_ck" CHECK("monetization_settings"."revision" >= 1)
);
