-- Custom reviewed migration: FTS5 public search projection (docs 07, 25).
-- Rebuilt by the application from PUBLISHED records only (never drafts or
-- private fields). It is a derived index, not a source of truth.
CREATE VIRTUAL TABLE `catalogue_search` USING fts5(
  `kind` UNINDEXED,
  `ref_id` UNINDEXED,
  `is_demo` UNINDEXED,
  `title`,
  `keywords`,
  tokenize = 'unicode61 remove_diacritics 2'
);
--> statement-breakpoint
-- Real taxonomy (doc 02). Names only — no claim about models, service or stock.
INSERT INTO `vehicle_categories` (`id`, `slug`, `name`, `service_slug`, `sort_order`, `publish_status`, `is_demo`) VALUES
  ('vc-electric-cars', 'electric-cars', 'Electric cars', 'electric-car', 1, 'published', 0),
  ('vc-electric-scooters', 'electric-scooters', 'Electric scooters', 'electric-scooter', 2, 'published', 0),
  ('vc-electric-bikes', 'electric-bikes', 'Electric bikes', 'electric-bike', 3, 'published', 0),
  ('vc-e-rickshaws', 'e-rickshaws', 'E-rickshaws', 'e-rickshaw', 4, 'published', 0),
  ('vc-electric-autos', 'electric-autos', 'Electric autos', 'electric-auto', 5, 'published', 0),
  ('vc-electric-cycles', 'electric-cycles', 'Electric cycles', 'electric-cycle', 6, 'published', 0),
  ('vc-commercial-evs', 'commercial-evs', 'Commercial EVs', 'electric-commercial-vehicle', 7, 'published', 0)
ON CONFLICT(`id`) DO NOTHING;
--> statement-breakpoint
INSERT INTO `product_categories` (`id`, `parent_id`, `slug`, `name`, `section`, `publish_status`, `is_demo`) VALUES
  ('pc-electric-car-batteries', NULL, 'electric-car-batteries', 'Electric car batteries', 'batteries', 'published', 0),
  ('pc-electric-scooter-batteries', NULL, 'electric-scooter-batteries', 'Electric scooter batteries', 'batteries', 'published', 0),
  ('pc-electric-bike-batteries', NULL, 'electric-bike-batteries', 'Electric bike batteries', 'batteries', 'published', 0),
  ('pc-e-rickshaw-batteries', NULL, 'e-rickshaw-batteries', 'E-rickshaw batteries', 'batteries', 'published', 0),
  ('pc-lithium-ion-batteries', NULL, 'lithium-ion-batteries', 'Lithium-ion batteries', 'batteries', 'published', 0),
  ('pc-lifepo4-batteries', NULL, 'lifepo4-batteries', 'LiFePO4 batteries', 'batteries', 'published', 0),
  ('pc-lead-acid-batteries', NULL, 'lead-acid-batteries', 'Lead-acid batteries', 'batteries', 'published', 0),
  ('pc-refurbished-batteries', NULL, 'refurbished-batteries', 'Refurbished batteries', 'batteries', 'published', 0),
  ('pc-battery-management-systems', NULL, 'battery-management-systems', 'Battery management systems', 'spare-parts', 'published', 0),
  ('pc-battery-cells', NULL, 'battery-cells', 'Battery cells', 'spare-parts', 'published', 0),
  ('pc-battery-modules', NULL, 'battery-modules', 'Battery modules', 'spare-parts', 'published', 0),
  ('pc-battery-chargers', NULL, 'battery-chargers', 'Battery chargers', 'spare-parts', 'published', 0),
  ('pc-battery-connectors', NULL, 'battery-connectors', 'Battery connectors', 'spare-parts', 'published', 0),
  ('pc-battery-enclosures', NULL, 'battery-enclosures', 'Battery enclosures', 'spare-parts', 'published', 0),
  ('pc-sensors', NULL, 'sensors', 'Sensors', 'spare-parts', 'published', 0),
  ('pc-contactors', NULL, 'contactors', 'Contactors', 'spare-parts', 'published', 0),
  ('pc-fuses', NULL, 'fuses', 'Fuses', 'spare-parts', 'published', 0),
  ('pc-wiring-harnesses', NULL, 'wiring-harnesses', 'Wiring harnesses', 'spare-parts', 'published', 0),
  ('pc-dc-dc-converters', NULL, 'dc-dc-converters', 'DC-DC converters', 'spare-parts', 'published', 0),
  ('pc-cooling-systems', NULL, 'cooling-systems', 'Cooling systems', 'spare-parts', 'published', 0)
ON CONFLICT(`id`) DO NOTHING;
