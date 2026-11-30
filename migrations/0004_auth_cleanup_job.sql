-- Register the hourly bounded auth cleanup job (expired rate buckets, expired
-- guest sessions/grants). Idempotent; never overwrites operator state.
INSERT INTO `job_registry` (`job_key`, `enabled`, `schedule`, `fencing_token`, `attempt`, `updated_at`)
VALUES ('auth.cleanup', 1, '17 * * * *', 0, 0, 0)
ON CONFLICT(`job_key`) DO NOTHING;
