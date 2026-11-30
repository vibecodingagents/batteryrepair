# 46 — Admin and vendor integration settings

## UI routes
`/admin/integrations` and `/admin/integrations/[provider]`, `/vendor/settings/integrations` with vendor-specific capability subset, `/admin/settings/api-clients`, `/admin/settings/webhooks`, `/admin/settings/mcp`, `/developers`. Marketplace is a private settings catalogue, not a vendor service marketplace. Search/filter by CRM, automation, analytics, payment, messaging, AI/API. Each card shows provider, capability, rollout status (planned, available in sandbox, connected, degraded, revoked), required account/plan, cost note, docs and last sync. No fake connected state or logo endorsement.

## Connection wizard
1. Select provider and account/region; show exactly what records/fields and purposes can be shared; external terms and owner approval required.
2. OAuth redirect or secure provider credential form server-side; no token in URL/log. Current privileged session/MFA. Validate account identity and tenant match.
3. Discover schema/capabilities; map required fields and stages, choose allowed direction and frequency; no unrestricted sync.
4. Preview synthetic data/test connection (no live writes); show validation results, quota and estimated external cost. Enable only after explicit approval.
5. Status view: scope, connection owner, credential expiry, sync state, last success, backlog/dead letters, webhook subscriptions, usage; pause, reconnect, rotate and disconnect/revoke. Confirm downstream data cannot always be deleted automatically, show deletion request flow.

## Vendor UX
Approved vendor admin may connect its own CRM for only its own active accepted consented assignments; cannot browse other connections, grant itself scopes, override named consent or export whole customer master. External vendor billing optional later and disabled. Staff permission separate from integration admin. UI never returns decrypted tokens or contact values in logs. API settings show key prefix and expiry, one-time creation reveal; MCP approvals/history and read/write toggle off by default. Failed provider setup leaves feature off, preserves internal workflow.

## Acceptance
Planned connector cannot connect; missing provider config state clear; admin vs vendor controls tested; revoke cancels queued actions, reconnect maps same remote account only after verification; mapping preview synthetic, no silent live sync, all logs redacted. Accessible UI with keyboard and mobile support. Maintain per-provider help and rollout matrix from doc 40.

## V4.2 monetization connections
Optional AdSense reporting connection may be listed under admin monetization integrations as planned/unconfigured. Serving and reporting switches independent. Do not expose to vendor connection settings or enable by connecting a Google account. Provider approval and consent/readiness required, doc 52. Direct sponsor/affiliate records manually configured, not a public marketplace.
