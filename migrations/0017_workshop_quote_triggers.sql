-- Custom reviewed migration: sent quotes, decisions and published reports are immutable (docs 05, 08).
CREATE TRIGGER `quote_decisions_no_update` BEFORE UPDATE ON `quote_decisions`
BEGIN SELECT RAISE(ABORT, 'quote_decisions is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `quote_decisions_no_delete` BEFORE DELETE ON `quote_decisions`
BEGIN SELECT RAISE(ABORT, 'quote_decisions is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `repair_quotes_no_delete` BEFORE DELETE ON `repair_quotes`
BEGIN SELECT RAISE(ABORT, 'repair_quotes cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `repair_quotes_content_frozen` BEFORE UPDATE OF `total_paise`, `terms_version`, `terms_snapshot`, `customer_note`, `expires_at`, `snapshot_hash`, `quote_version`, `booking_id`, `job_id` ON `repair_quotes`
WHEN OLD.status <> 'draft'
BEGIN SELECT RAISE(ABORT, 'a sent quote cannot be changed; issue a new version'); END;
--> statement-breakpoint
CREATE TRIGGER `quote_items_insert_draft_only` BEFORE INSERT ON `quote_items`
WHEN (SELECT status FROM repair_quotes WHERE id = NEW.quote_id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'items can only change while the quote is a draft'); END;
--> statement-breakpoint
CREATE TRIGGER `quote_items_update_draft_only` BEFORE UPDATE ON `quote_items`
WHEN (SELECT status FROM repair_quotes WHERE id = OLD.quote_id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'items can only change while the quote is a draft'); END;
--> statement-breakpoint
CREATE TRIGGER `quote_items_delete_draft_only` BEFORE DELETE ON `quote_items`
WHEN (SELECT status FROM repair_quotes WHERE id = OLD.quote_id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'items can only change while the quote is a draft'); END;
--> statement-breakpoint
CREATE TRIGGER `diagnostic_reports_published_frozen` BEFORE UPDATE ON `diagnostic_reports`
WHEN OLD.published_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a published diagnostic report cannot be changed; add a new version'); END;
--> statement-breakpoint
CREATE TRIGGER `diagnostic_reports_no_delete` BEFORE DELETE ON `diagnostic_reports`
BEGIN SELECT RAISE(ABORT, 'diagnostic_reports cannot be deleted'); END;
