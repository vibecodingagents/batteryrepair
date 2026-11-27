-- Custom reviewed migration: audit tables are append-only (docs 05, 14).
-- Corrections are recorded as new events; rows are never edited or deleted by
-- the application. Retention/anonymization will use a separately reviewed,
-- operator-approved migration or maintenance procedure.
CREATE TRIGGER `audit_events_no_update` BEFORE UPDATE ON `audit_events`
BEGIN SELECT RAISE(ABORT, 'audit_events is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `audit_events_no_delete` BEFORE DELETE ON `audit_events`
BEGIN SELECT RAISE(ABORT, 'audit_events is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `auth_audit_events_no_update` BEFORE UPDATE ON `auth_audit_events`
BEGIN SELECT RAISE(ABORT, 'auth_audit_events is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `auth_audit_events_no_delete` BEFORE DELETE ON `auth_audit_events`
BEGIN SELECT RAISE(ABORT, 'auth_audit_events is append-only'); END;
--> statement-breakpoint
-- Registered scheduled jobs. All disabled except the Phase 0 heartbeat smoke job.
INSERT INTO `job_registry` (`job_key`, `enabled`, `schedule`, `fencing_token`, `attempt`, `updated_at`)
VALUES ('system.heartbeat', 1, '*/5 * * * *', 0, 0, 0);
