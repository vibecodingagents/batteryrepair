-- Custom reviewed migration: lead timeline and consent evidence are append-only.
CREATE TRIGGER `lead_events_no_update` BEFORE UPDATE ON `lead_events`
BEGIN SELECT RAISE(ABORT, 'lead_events is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `lead_events_no_delete` BEFORE DELETE ON `lead_events`
BEGIN SELECT RAISE(ABORT, 'lead_events is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `lead_consents_no_update` BEFORE UPDATE ON `lead_consents`
BEGIN SELECT RAISE(ABORT, 'lead_consents is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `lead_consents_no_delete` BEFORE DELETE ON `lead_consents`
BEGIN SELECT RAISE(ABORT, 'lead_consents is append-only'); END;
--> statement-breakpoint
-- Notification delivery job (in-app only until live channels are approved).
INSERT INTO `job_registry` (`job_key`, `enabled`, `schedule`, `fencing_token`, `attempt`, `updated_at`)
VALUES ('notifications.deliver', 1, '*/5 * * * *', 0, 0, 0)
ON CONFLICT(`job_key`) DO NOTHING;
