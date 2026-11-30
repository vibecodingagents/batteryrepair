CREATE TABLE `battery_specs` (
	`id` text PRIMARY KEY NOT NULL,
	`variant_id` text NOT NULL,
	`pack_role` text NOT NULL,
	`revision` text DEFAULT '' NOT NULL,
	`oem_pack_number` text,
	`voltage_mv` integer,
	`capacity_mah` integer,
	`energy_wh` integer,
	`chemistry` text,
	`connector_protocol` text,
	`source_id` text,
	`verification_status` text DEFAULT 'unverified' NOT NULL,
	`owner_user_id` text,
	`verified_by` text,
	`verified_at` integer,
	`review_due_at` integer,
	`is_demo` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`variant_id`) REFERENCES `vehicle_variants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `data_sources`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`verified_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "battery_specs_role_ck" CHECK("battery_specs"."pack_role" in ('traction','auxiliary')),
	CONSTRAINT "battery_specs_status_ck" CHECK("battery_specs"."verification_status" in ('unverified','verified','withdrawn')),
	CONSTRAINT "battery_specs_values_ck" CHECK(coalesce("battery_specs"."voltage_mv",1) > 0 and coalesce("battery_specs"."capacity_mah",1) > 0 and coalesce("battery_specs"."energy_wh",1) > 0),
	CONSTRAINT "battery_specs_verified_ck" CHECK("battery_specs"."verification_status" <> 'verified' or ("battery_specs"."source_id" is not null and "battery_specs"."verified_by" is not null and "battery_specs"."verified_at" is not null and "battery_specs"."review_due_at" is not null and "battery_specs"."owner_user_id" is not null)),
	CONSTRAINT "battery_specs_demo_ck" CHECK("battery_specs"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `battery_specs_scope_uq` ON `battery_specs` (`variant_id`,`pack_role`,`revision`);--> statement-breakpoint
CREATE TABLE `data_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`source_type` text NOT NULL,
	`reference` text NOT NULL,
	`retrieved_at` integer NOT NULL,
	`license_status` text NOT NULL,
	`public_attribution` text,
	`is_demo` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "data_sources_demo_ck" CHECK("data_sources"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE TABLE `location_aliases` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`parent_scope` text DEFAULT '' NOT NULL,
	`alias_slug` text NOT NULL,
	`entity_id` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "location_aliases_type_ck" CHECK("location_aliases"."entity_type" in ('state','city')),
	CONSTRAINT "location_aliases_slug_ck" CHECK("location_aliases"."alias_slug" glob '[a-z0-9]*' and "location_aliases"."alias_slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "location_aliases_active_ck" CHECK("location_aliases"."active" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `location_aliases_scope_uq` ON `location_aliases` (`entity_type`,`parent_scope`,`alias_slug`);--> statement-breakpoint
CREATE TABLE `product_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_id` text,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`section` text NOT NULL,
	`publish_status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "product_categories_slug_ck" CHECK("product_categories"."slug" glob '[a-z0-9]*' and "product_categories"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "product_categories_section_ck" CHECK("product_categories"."section" in ('batteries','spare-parts')),
	CONSTRAINT "product_categories_publish_ck" CHECK("product_categories"."publish_status" in ('draft','review','published','archived')),
	CONSTRAINT "product_categories_demo_ck" CHECK("product_categories"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_categories_slug_unique` ON `product_categories` (`slug`);--> statement-breakpoint
CREATE TABLE `product_compatibility` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`variant_id` text NOT NULL,
	`pack_role` text NOT NULL,
	`fitment_status` text DEFAULT 'pending' NOT NULL,
	`decision` text DEFAULT 'current' NOT NULL,
	`source_id` text,
	`evidence_notes` text,
	`restrictions` text,
	`verified_by` text,
	`verified_at` integer,
	`review_due_at` integer,
	`is_demo` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `vehicle_variants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `data_sources`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`verified_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "product_compatibility_status_ck" CHECK("product_compatibility"."fitment_status" in ('unknown','pending','verified','rejected')),
	CONSTRAINT "product_compatibility_decision_ck" CHECK("product_compatibility"."decision" in ('current','withdrawn','superseded')),
	CONSTRAINT "product_compatibility_verified_ck" CHECK("product_compatibility"."fitment_status" <> 'verified' or ("product_compatibility"."source_id" is not null and "product_compatibility"."verified_by" is not null and "product_compatibility"."verified_at" is not null and "product_compatibility"."review_due_at" is not null)),
	CONSTRAINT "product_compatibility_demo_ck" CHECK("product_compatibility"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_compatibility_scope_uq` ON `product_compatibility` (`product_id`,`variant_id`,`pack_role`);--> statement-breakpoint
CREATE INDEX `product_compatibility_variant_idx` ON `product_compatibility` (`variant_id`,`fitment_status`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`sku` text NOT NULL,
	`primary_category_id` text NOT NULL,
	`manufacturer` text,
	`oem_part_number` text,
	`condition` text NOT NULL,
	`risk_class` text NOT NULL,
	`sale_mode` text NOT NULL,
	`price_paise` integer,
	`currency` text DEFAULT 'INR' NOT NULL,
	`summary` text,
	`voltage_mv` integer,
	`capacity_mah` integer,
	`energy_wh` integer,
	`chemistry` text,
	`connector` text,
	`publish_status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`primary_category_id`) REFERENCES `product_categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "products_slug_ck" CHECK("products"."slug" glob '[a-z0-9]*' and "products"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "products_condition_ck" CHECK("products"."condition" in ('new','refurbished')),
	CONSTRAINT "products_risk_ck" CHECK("products"."risk_class" in ('low','medium','high_voltage')),
	CONSTRAINT "products_sale_mode_ck" CHECK("products"."sale_mode" in ('checkout','quote','installation_only')),
	CONSTRAINT "products_hv_sale_ck" CHECK("products"."risk_class" <> 'high_voltage' or "products"."sale_mode" <> 'checkout'),
	CONSTRAINT "products_price_ck" CHECK("products"."price_paise" is null or ("products"."price_paise" > 0 and "products"."price_paise" <= 9007199254740991)),
	CONSTRAINT "products_currency_ck" CHECK("products"."currency" = 'INR'),
	CONSTRAINT "products_publish_ck" CHECK("products"."publish_status" in ('draft','review','published','archived')),
	CONSTRAINT "products_demo_ck" CHECK("products"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_slug_unique` ON `products` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `products_sku_unique` ON `products` (`sku`);--> statement-breakpoint
CREATE INDEX `products_category_idx` ON `products` (`primary_category_id`,`publish_status`);--> statement-breakpoint
CREATE INDEX `products_oem_idx` ON `products` (`oem_part_number`);--> statement-breakpoint
CREATE TABLE `search_aliases` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`alias_normalized` text NOT NULL,
	CONSTRAINT "search_aliases_type_ck" CHECK("search_aliases"."entity_type" in ('model','product','service','city'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `search_aliases_uq` ON `search_aliases` (`entity_type`,`entity_id`,`alias_normalized`);--> statement-breakpoint
CREATE INDEX `search_aliases_alias_idx` ON `search_aliases` (`alias_normalized`);--> statement-breakpoint
CREATE TABLE `service_coverage` (
	`id` text PRIMARY KEY NOT NULL,
	`service_id` text NOT NULL,
	`city_id` text NOT NULL,
	`area_id` text,
	`area_scope` text DEFAULT '' NOT NULL,
	`branch_id` text,
	`mode` text NOT NULL,
	`active` integer DEFAULT 0 NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`city_id`) REFERENCES `cities`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`area_id`) REFERENCES `service_areas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "service_coverage_mode_ck" CHECK("service_coverage"."mode" in ('workshop','pickup')),
	CONSTRAINT "service_coverage_area_ck" CHECK(("service_coverage"."area_id" is null and "service_coverage"."area_scope" = '') or ("service_coverage"."area_id" is not null and "service_coverage"."area_scope" = "service_coverage"."area_id")),
	CONSTRAINT "service_coverage_active_ck" CHECK("service_coverage"."active" in (0,1)),
	CONSTRAINT "service_coverage_demo_ck" CHECK("service_coverage"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_coverage_scope_uq` ON `service_coverage` (`service_id`,`city_id`,`area_scope`,`mode`);--> statement-breakpoint
CREATE INDEX `service_coverage_city_idx` ON `service_coverage` (`city_id`,`active`);--> statement-breakpoint
CREATE TABLE `services` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`local_slug` text NOT NULL,
	`name` text NOT NULL,
	`summary` text NOT NULL,
	`vehicle_category_id` text,
	`hazard_class` text NOT NULL,
	`publish_status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`vehicle_category_id`) REFERENCES `vehicle_categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "services_slug_ck" CHECK("services"."slug" glob '[a-z0-9]*' and "services"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "services_local_slug_ck" CHECK("services"."local_slug" glob '[a-z0-9]*' and "services"."local_slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "services_publish_ck" CHECK("services"."publish_status" in ('draft','review','published','archived')),
	CONSTRAINT "services_hazard_ck" CHECK("services"."hazard_class" in ('standard','high_voltage')),
	CONSTRAINT "services_demo_ck" CHECK("services"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `services_slug_unique` ON `services` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `services_local_slug_unique` ON `services` (`local_slug`);--> statement-breakpoint
CREATE TABLE `vehicle_brands` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`publish_status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "vehicle_brands_slug_ck" CHECK("vehicle_brands"."slug" glob '[a-z0-9]*' and "vehicle_brands"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "vehicle_brands_publish_ck" CHECK("vehicle_brands"."publish_status" in ('draft','review','published','archived')),
	CONSTRAINT "vehicle_brands_demo_ck" CHECK("vehicle_brands"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vehicle_brands_slug_unique` ON `vehicle_brands` (`slug`);--> statement-breakpoint
CREATE TABLE `vehicle_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`service_slug` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`publish_status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "vehicle_categories_slug_ck" CHECK("vehicle_categories"."slug" glob '[a-z0-9]*' and "vehicle_categories"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "vehicle_categories_publish_ck" CHECK("vehicle_categories"."publish_status" in ('draft','review','published','archived')),
	CONSTRAINT "vehicle_categories_demo_ck" CHECK("vehicle_categories"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vehicle_categories_slug_unique` ON `vehicle_categories` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `vehicle_categories_service_slug_unique` ON `vehicle_categories` (`service_slug`);--> statement-breakpoint
CREATE TABLE `vehicle_models` (
	`id` text PRIMARY KEY NOT NULL,
	`category_id` text NOT NULL,
	`brand_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`market` text DEFAULT 'IN' NOT NULL,
	`lifecycle_status` text DEFAULT 'unknown' NOT NULL,
	`summary` text,
	`publish_status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `vehicle_categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`brand_id`) REFERENCES `vehicle_brands`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "vehicle_models_slug_ck" CHECK("vehicle_models"."slug" glob '[a-z0-9]*' and "vehicle_models"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "vehicle_models_publish_ck" CHECK("vehicle_models"."publish_status" in ('draft','review','published','archived')),
	CONSTRAINT "vehicle_models_lifecycle_ck" CHECK("vehicle_models"."lifecycle_status" in ('current','discontinued','unknown')),
	CONSTRAINT "vehicle_models_demo_ck" CHECK("vehicle_models"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vehicle_models_scope_uq` ON `vehicle_models` (`category_id`,`brand_id`,`slug`);--> statement-breakpoint
CREATE INDEX `vehicle_models_brand_idx` ON `vehicle_models` (`brand_id`,`publish_status`);--> statement-breakpoint
CREATE TABLE `vehicle_variants` (
	`id` text PRIMARY KEY NOT NULL,
	`model_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`year_from` integer,
	`year_to` integer,
	`generation` text,
	`oem_variant_code` text,
	`publish_status` text DEFAULT 'draft' NOT NULL,
	`is_demo` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`model_id`) REFERENCES `vehicle_models`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "vehicle_variants_slug_ck" CHECK("vehicle_variants"."slug" glob '[a-z0-9]*' and "vehicle_variants"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "vehicle_variants_publish_ck" CHECK("vehicle_variants"."publish_status" in ('draft','review','published','archived')),
	CONSTRAINT "vehicle_variants_years_ck" CHECK(("vehicle_variants"."year_from" is null or "vehicle_variants"."year_from" between 1990 and 2100) and ("vehicle_variants"."year_to" is null or "vehicle_variants"."year_to" between 1990 and 2100) and ("vehicle_variants"."year_from" is null or "vehicle_variants"."year_to" is null or "vehicle_variants"."year_from" <= "vehicle_variants"."year_to")),
	CONSTRAINT "vehicle_variants_demo_ck" CHECK("vehicle_variants"."is_demo" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vehicle_variants_scope_uq` ON `vehicle_variants` (`model_id`,`slug`);