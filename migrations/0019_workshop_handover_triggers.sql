-- Custom reviewed migration: work and QA history are append-only; handovers are never deleted (docs 08, 57).
CREATE TRIGGER `job_work_logs_no_update` BEFORE UPDATE ON `job_work_logs`
BEGIN SELECT RAISE(ABORT, 'job_work_logs is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `job_work_logs_no_delete` BEFORE DELETE ON `job_work_logs`
BEGIN SELECT RAISE(ABORT, 'job_work_logs is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `qa_checks_no_update` BEFORE UPDATE ON `qa_checks`
BEGIN SELECT RAISE(ABORT, 'qa_checks is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `qa_checks_no_delete` BEFORE DELETE ON `qa_checks`
BEGIN SELECT RAISE(ABORT, 'qa_checks is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `asset_handovers_no_delete` BEFORE DELETE ON `asset_handovers`
BEGIN SELECT RAISE(ABORT, 'asset_handovers cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `asset_handovers_completed_frozen` BEFORE UPDATE ON `asset_handovers`
WHEN OLD.status <> 'prepared'
BEGIN SELECT RAISE(ABORT, 'a completed or cancelled handover cannot be changed'); END;
--> statement-breakpoint
CREATE TRIGGER `job_parts_no_delete` BEFORE DELETE ON `job_parts`
BEGIN SELECT RAISE(ABORT, 'job_parts cannot be deleted'); END;
