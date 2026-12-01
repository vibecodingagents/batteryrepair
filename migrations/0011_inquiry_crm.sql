CREATE TABLE `crm_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`lead_id` text NOT NULL,
	`kind` text NOT NULL,
	`assigned_user_id` text,
	`due_at` integer NOT NULL,
	`state` text DEFAULT 'open' NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	`completed_at` integer,
	`completed_by` text,
	`dedupe_key` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "crm_tasks_kind_ck" CHECK("crm_tasks"."kind" in ('first_contact','follow_up','info_request')),
	CONSTRAINT "crm_tasks_state_ck" CHECK("crm_tasks"."state" in ('open','done','cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `crm_tasks_dedupe_key_unique` ON `crm_tasks` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `crm_tasks_state_due_idx` ON `crm_tasks` (`state`,`due_at`);--> statement-breakpoint
CREATE INDEX `crm_tasks_lead_idx` ON `crm_tasks` (`lead_id`);--> statement-breakpoint
CREATE TABLE `in_app_notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`link_path` text,
	`outbox_id` text,
	`created_at` integer NOT NULL,
	`read_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `in_app_notifications_outbox_id_unique` ON `in_app_notifications` (`outbox_id`);--> statement-breakpoint
CREATE INDEX `in_app_notifications_user_idx` ON `in_app_notifications` (`user_id`,`read_at`);--> statement-breakpoint
CREATE TABLE `lead_consents` (
	`id` text PRIMARY KEY NOT NULL,
	`lead_id` text NOT NULL,
	`scope` text NOT NULL,
	`notice_version` text NOT NULL,
	`status` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`evidence_ref` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "lead_consents_scope_ck" CHECK("lead_consents"."scope" in ('service_notice','marketing','referral_interest')),
	CONSTRAINT "lead_consents_status_ck" CHECK("lead_consents"."status" in ('granted','declined','revoked'))
);
--> statement-breakpoint
CREATE INDEX `lead_consents_lead_idx` ON `lead_consents` (`lead_id`,`scope`);--> statement-breakpoint
CREATE TABLE `lead_contact_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`lead_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`channel` text NOT NULL,
	`outcome` text NOT NULL,
	`note` text,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "lead_contact_attempts_channel_ck" CHECK("lead_contact_attempts"."channel" in ('phone','email','whatsapp_manual','in_person')),
	CONSTRAINT "lead_contact_attempts_outcome_ck" CHECK("lead_contact_attempts"."outcome" in ('connected','no_answer','voicemail','wrong_number','message_sent'))
);
--> statement-breakpoint
CREATE INDEX `lead_contact_attempts_lead_idx` ON `lead_contact_attempts` (`lead_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `lead_contacts` (
	`lead_id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`phone_e164` text NOT NULL,
	`phone_confirmed_at` integer,
	`email` text,
	`company_name` text,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "lead_contacts_phone_ck" CHECK(length("lead_contacts"."phone_e164") = 13 and substr("lead_contacts"."phone_e164", 1, 4) in ('+916', '+917', '+918', '+919') and substr("lead_contacts"."phone_e164", 4) not glob '*[^0-9]*')
);
--> statement-breakpoint
CREATE INDEX `lead_contacts_phone_idx` ON `lead_contacts` (`phone_e164`);--> statement-breakpoint
CREATE TABLE `lead_events` (
	`id` text PRIMARY KEY NOT NULL,
	`lead_id` text NOT NULL,
	`actor_id` text,
	`type` text NOT NULL,
	`from_status` text,
	`to_status` text,
	`reason` text,
	`details` text,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `lead_events_lead_idx` ON `lead_events` (`lead_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `lead_private_notes` (
	`lead_id` text PRIMARY KEY NOT NULL,
	`customer_description` text,
	`vehicle_description` text,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `leads` (
	`id` text PRIMARY KEY NOT NULL,
	`reference` text NOT NULL,
	`kind` text NOT NULL,
	`source` text NOT NULL,
	`service_id` text,
	`vehicle_category_id` text,
	`variant_id` text,
	`product_id` text,
	`symptom` text NOT NULL,
	`urgent_safety` integer DEFAULT 0 NOT NULL,
	`state_id` text,
	`city_id` text,
	`area_id` text,
	`pin` text,
	`service_mode` text NOT NULL,
	`preferred_window` text NOT NULL,
	`eligible_at_intake` integer NOT NULL,
	`fleet_size` integer,
	`status` text DEFAULT 'new' NOT NULL,
	`priority` text DEFAULT 'normal' NOT NULL,
	`score` integer DEFAULT 0 NOT NULL,
	`owner_user_id` text,
	`customer_user_id` text,
	`duplicate_of` text,
	`lost_reason` text,
	`version` integer DEFAULT 1 NOT NULL,
	`lead_received_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`idempotency_key` text NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_category_id`) REFERENCES `vehicle_categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `vehicle_variants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`state_id`) REFERENCES `states`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`city_id`) REFERENCES `cities`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`area_id`) REFERENCES `service_areas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "leads_status_ck" CHECK("leads"."status" in ('new','needs_info','qualified','in_house','referral_pending','referred','won','lost','closed','duplicate','spam')),
	CONSTRAINT "leads_kind_ck" CHECK("leads"."kind" in ('repair','quote','fleet','unserved')),
	CONSTRAINT "leads_source_ck" CHECK("leads"."source" in ('web_form','staff_entry')),
	CONSTRAINT "leads_symptom_ck" CHECK("leads"."symptom" in ('not_charging','reduced_range','warning_light','physical_damage','water_exposure','replacement_need','parts_need','fleet_maintenance','other')),
	CONSTRAINT "leads_mode_ck" CHECK("leads"."service_mode" in ('workshop','pickup','unsure')),
	CONSTRAINT "leads_window_ck" CHECK("leads"."preferred_window" in ('asap','this_week','flexible')),
	CONSTRAINT "leads_priority_ck" CHECK("leads"."priority" in ('urgent','normal')),
	CONSTRAINT "leads_flags_ck" CHECK("leads"."urgent_safety" in (0,1) and "leads"."eligible_at_intake" in (0,1) and "leads"."is_demo" in (0,1)),
	CONSTRAINT "leads_pin_ck" CHECK("leads"."pin" is null or (length("leads"."pin") = 6 and "leads"."pin" not glob '*[^0-9]*')),
	CONSTRAINT "leads_score_ck" CHECK("leads"."score" between 0 and 100),
	CONSTRAINT "leads_lost_ck" CHECK("leads"."status" <> 'lost' or "leads"."lost_reason" is not null),
	CONSTRAINT "leads_duplicate_ck" CHECK("leads"."status" <> 'duplicate' or "leads"."duplicate_of" is not null),
	CONSTRAINT "leads_urgent_pickup_ck" CHECK("leads"."urgent_safety" = 0 or "leads"."service_mode" <> 'pickup'),
	CONSTRAINT "leads_fleet_ck" CHECK("leads"."fleet_size" is null or "leads"."fleet_size" between 1 and 100000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `leads_reference_unique` ON `leads` (`reference`);--> statement-breakpoint
CREATE UNIQUE INDEX `leads_idempotency_key_unique` ON `leads` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `leads_status_received_idx` ON `leads` (`status`,`lead_received_at`);--> statement-breakpoint
CREATE INDEX `leads_owner_status_idx` ON `leads` (`owner_user_id`,`status`);--> statement-breakpoint
CREATE INDEX `leads_customer_idx` ON `leads` (`customer_user_id`);--> statement-breakpoint
CREATE INDEX `leads_city_idx` ON `leads` (`city_id`);--> statement-breakpoint
CREATE TABLE `notification_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`event_type` text NOT NULL,
	`channel` text NOT NULL,
	`recipient_ref` text NOT NULL,
	`template_id` text NOT NULL,
	`payload` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` integer NOT NULL,
	`lease_until` integer,
	`created_at` integer NOT NULL,
	`last_error_category` text,
	CONSTRAINT "notification_outbox_channel_ck" CHECK("notification_outbox"."channel" in ('in_app','email','sms','whatsapp')),
	CONSTRAINT "notification_outbox_status_ck" CHECK("notification_outbox"."status" in ('pending','delivered','suppressed','failed','dead'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_outbox_dedupe_key_unique` ON `notification_outbox` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `notification_outbox_status_idx` ON `notification_outbox` (`status`,`next_attempt_at`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_guest_resource_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`resource_type` text NOT NULL,
	`resource_id` text NOT NULL,
	`permitted_action` text NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `guest_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "guest_resource_grants_type_ck" CHECK("__new_guest_resource_grants"."resource_type" in ('lead','booking','cart','order')),
	CONSTRAINT "guest_resource_grants_action_ck" CHECK("__new_guest_resource_grants"."permitted_action" in ('view_confirmation','update_cart','create_payment'))
);
--> statement-breakpoint
INSERT INTO `__new_guest_resource_grants`("id", "session_id", "resource_type", "resource_id", "permitted_action", "expires_at", "revoked_at", "created_at") SELECT "id", "session_id", "resource_type", "resource_id", "permitted_action", "expires_at", "revoked_at", "created_at" FROM `guest_resource_grants`;--> statement-breakpoint
DROP TABLE `guest_resource_grants`;--> statement-breakpoint
ALTER TABLE `__new_guest_resource_grants` RENAME TO `guest_resource_grants`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `guest_resource_grants_scope_uq` ON `guest_resource_grants` (`session_id`,`resource_type`,`resource_id`,`permitted_action`);--> statement-breakpoint
CREATE INDEX `guest_resource_grants_expires_idx` ON `guest_resource_grants` (`expires_at`);--> statement-breakpoint
CREATE TABLE `__new_user_permissions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`permission` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`granted_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "user_permissions_permission_ck" CHECK("__new_user_permissions"."permission" in ('catalogue.edit','catalogue.publish','fitment.review','coverage.edit','analytics.read','leads.intake')),
	CONSTRAINT "user_permissions_active_ck" CHECK("__new_user_permissions"."active" in (0,1))
);
--> statement-breakpoint
INSERT INTO `__new_user_permissions`("id", "user_id", "permission", "active", "granted_by", "created_at") SELECT "id", "user_id", "permission", "active", "granted_by", "created_at" FROM `user_permissions`;--> statement-breakpoint
DROP TABLE `user_permissions`;--> statement-breakpoint
ALTER TABLE `__new_user_permissions` RENAME TO `user_permissions`;--> statement-breakpoint
CREATE UNIQUE INDEX `user_permissions_uq` ON `user_permissions` (`user_id`,`permission`);