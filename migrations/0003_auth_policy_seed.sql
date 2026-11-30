-- Custom reviewed migration (doc 50 §2). Seeds the DESIRED launch defaults
-- exactly once. ON CONFLICT DO NOTHING guarantees a later migration or
-- re-run never overwrites an operator's saved policy. Effective state is
-- computed in code from desired + implementation + readiness + release.
INSERT INTO `auth_policy` (`id`, `schema_version`, `version`, `flags_json`, `updated_by`, `updated_at`)
VALUES ('singleton', 1, 1,
  '{"auth_email_password":true,"auth_google":true,"auth_verify_email":true,"auth_password_reset":true,"auth_guest_booking":true,"auth_guest_checkout":true,"auth_email_otp":false,"auth_sms":false,"auth_whatsapp_otp":false,"privileged_mfa":true,"turnstile_protection":true}',
  'migration:0003', 0)
ON CONFLICT(`id`) DO NOTHING;
--> statement-breakpoint
CREATE TRIGGER `auth_policy_audit_no_update` BEFORE UPDATE ON `auth_policy_audit`
BEGIN SELECT RAISE(ABORT, 'auth_policy_audit is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `auth_policy_audit_no_delete` BEFORE DELETE ON `auth_policy_audit`
BEGIN SELECT RAISE(ABORT, 'auth_policy_audit is append-only'); END;
--> statement-breakpoint
-- The environment initialization record is immutable once written.
CREATE TRIGGER `environment_initialization_no_update` BEFORE UPDATE ON `environment_initialization`
BEGIN SELECT RAISE(ABORT, 'environment_initialization is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `environment_initialization_no_delete` BEFORE DELETE ON `environment_initialization`
BEGIN SELECT RAISE(ABORT, 'environment_initialization is immutable'); END;
