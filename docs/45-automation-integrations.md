# 45 — Zapier, Make, n8n and custom workflow integrations

## Strategy
Do not require a paid middleware subscription. Start with signed webhook delivery and scoped REST API; users can configure compatible webhook/HTTP nodes in Zapier, Make or n8n if their account supports them. Native marketplace apps are future work requiring provider approval and tests. n8n self-hosting needs separate supported runtime and licence review; do not deploy it inside the $5 Worker as if it were a long-running server. No claimed free unlimited workflow execution.

## Templates (sandbox first)
| Workflow | Trigger | Action | Safeguard |
|---|---|---|---|
| Vendor lead notification | assignment.offered | Create redacted task in external CRM | No contact fields |
| Accepted referral sync | assignment.accepted | Authorized connector fetch/upsert | Named consent and exact assignment |
| Vendor follow-up | CRM status changed | POST permitted outcome | Scope/version/idempotency |
| Internal reminder | task overdue | Notify assigned staff | No private lead text in alert |
| Booking report | Scheduled approved run | Pull scoped aggregated data | Bounded range/no PII |

Use API credentials scoped to exact operations, never admin password or all-data key. Outbound webhook event reference and signature; automation can call contact endpoint only if specifically permitted active vendor connector, never generic webhook payload includes PII. Third-party processor approval and privacy terms required before data transfer. External workflow must not override source-of-truth or trigger loops; event origin/causation ID and idempotency documented. Incoming webhook verification, secret rotation and revocation per docs 42/44. Do not create remote execution of arbitrary URLs or scripts.

## Developer deliverables
Document examples for generic HTTP/webhook nodes: environment-specific base URL, header placeholders, signature verification, pagination, error/retry, idempotency, allowed field mapping and consent checks. Include synthetic test event and sample success/error response, no real keys or contacts. Admin integration page shows workflow enable state, last delivery, errors and quota; disable/revoke immediately. Test with each supported platform sandbox or mark untested. Reference: https://docs.n8n.io/ ; https://help.zapier.com/ ; https://developers.make.com/ .
