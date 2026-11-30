-- Custom reviewed migration (doc 52). Seeds DESIRED monetization intent once:
-- every serving/reporting channel false; subordinate preferences per doc 52
-- (preferences are never serving authorization). ON CONFLICT DO NOTHING so a
-- re-run or later migration never overwrites an operator's saved policy.
INSERT INTO `monetization_settings` (`id`, `schema_version`, `revision`, `desired_flags_json`, `updated_by`, `updated_at`)
VALUES ('singleton', 1, 1,
  '{"monetization_paused":false,"adsense_enabled":false,"blog_ads":true,"vehicle_info_ads":true,"battery_guide_ads":true,"top_banner":true,"sidebar_banner":true,"in_article_ads":true,"mobile_anchor_ads":false,"vignette_ads":false,"auto_ads":false,"direct_sponsors_enabled":false,"affiliate_enabled":false,"adsense_reporting_enabled":false}',
  'migration:0006', 0)
ON CONFLICT(`id`) DO NOTHING;
--> statement-breakpoint
-- Doc 53 slot registry. All disabled; no provider slot IDs (never fabricated).
INSERT INTO `monetization_placements` (`id`, `key`, `page_kind`, `format`, `enabled`, `desktop`, `mobile`, `provider_slot_id`, `revision`) VALUES
  ('placement-article-intro-banner', 'article_intro_banner', 'blog_article', 'responsive_display', 0, 1, 1, NULL, 1),
  ('placement-article-inline-1', 'article_inline_1', 'blog_article', 'in_article', 0, 1, 1, NULL, 1),
  ('placement-article-sidebar-1', 'article_sidebar_1', 'blog_article', 'responsive_display', 0, 1, 0, NULL, 1)
ON CONFLICT(`key`) DO NOTHING;
--> statement-breakpoint
CREATE TRIGGER `monetization_policy_history_no_update` BEFORE UPDATE ON `monetization_policy_history`
BEGIN SELECT RAISE(ABORT, 'monetization_policy_history is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `monetization_policy_history_no_delete` BEFORE DELETE ON `monetization_policy_history`
BEGIN SELECT RAISE(ABORT, 'monetization_policy_history is append-only'); END;
