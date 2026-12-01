-- Custom reviewed migration: repair timeline and custody history are append-only (docs 08, 57).
CREATE TRIGGER `repair_events_no_update` BEFORE UPDATE ON `repair_events`
BEGIN SELECT RAISE(ABORT, 'repair_events is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `repair_events_no_delete` BEFORE DELETE ON `repair_events`
BEGIN SELECT RAISE(ABORT, 'repair_events is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `asset_custody_events_no_update` BEFORE UPDATE ON `asset_custody_events`
BEGIN SELECT RAISE(ABORT, 'asset_custody_events is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `asset_custody_events_no_delete` BEFORE DELETE ON `asset_custody_events`
BEGIN SELECT RAISE(ABORT, 'asset_custody_events is append-only'); END;
--> statement-breakpoint
-- A hold record is never deleted; release is a state change (doc 57 §4).
CREATE TRIGGER `asset_holds_no_delete` BEFORE DELETE ON `asset_holds`
BEGIN SELECT RAISE(ABORT, 'asset_holds cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `asset_holds_no_reactivate` BEFORE UPDATE OF `state` ON `asset_holds`
WHEN OLD.state = 'released'
BEGIN SELECT RAISE(ABORT, 'a released hold cannot be reactivated'); END;
