# 47 — CRM synchronization, field mapping and reconciliation

## Source-of-truth and field ownership
D1 canonical for customer verified identity, consent, vendor ownership, assignment and lifecycle, quotation/repair/order/payment facts. Default outbound sync only after active accepted named-vendor consent. Inbound permitted: scoped contacted timestamp, follow-up date, vendor-reported quote/outcome and reason; never override consent, contact identity, assignment, prices, verified revenue, stock or payment. Vendor-facing data ends on closure/revocation; downstream copy deletion handled by supported provider actions and agreement, not falsely guaranteed. Exclude raw attachments, private diagnostic notes and unrelated history.

## Logical tables
`integration_field_maps(connection_id, entity_type, local_field, remote_field, direction, transform_key, version)`; `external_record_links(connection_id, entity_type, local_id, remote_id, remote_version, local_version, updated_at)` unique both directions within connection; `sync_jobs(id, connection_id, event_id, entity_type, entity_id, mapping_version, state, attempts, due_at, lease_token, last_error)`; `sync_cursors(connection_id, object_type, cursor, checkpoint_at, version)`; `sync_conflicts`, `sync_audit` with redacted details. Reuse canonical outbox and worker lease. Persist event references, not unnecessary full PII. Field transformations allowlisted (enum, dates, currency, normalized contact); validate required fields; never invent values or arbitrary code. Amount conversion paise to provider currency precision, INR only unless approved.

## Algorithm
```text
business mutation -> atomic D1 outbox -> bounded leased job
resolve connection, current owner, mapping version and required permissions
recheck active accepted assignment, named consent, allowed fields
construct minimal DTO -> adapter upsert using stable external ID
record provider result and link; checkpoint only after durable success
on ambiguous write -> reconcile by external ID before retry
on 429/5xx -> bounded backoff; permanent validation -> conflict/dead letter
```
Use provider-supported idempotency/upsert where possible; if no reliable external ID lookup, avoid blind retry and send to review. Pull changes by authenticated provider cursor/webhook inbox; dedup event ID + version, reject stale/out-of-scope changes and loopback origin; echo local write ID when provider supports. Never use last-write-wins for consent or identity. If remote change conflicts with local authority, log and manual review or ignore; do not overwrite canonical record. Re-fetch if version gap. Ensure remote account reconnect cannot inherit previous tenant links. Job fencing/leases in doc 26, no network call inside transaction, no cross-DB atomicity assumption.

## Operations and acceptance
Connection dashboards show pending/succeeded/failed, lag, retry count, mapping version, conflict, quota and last successful reconciliation. Manual resync limited to scoped record and approval; full vendor resync forbidden without reviewed explicit bounded scope. Test duplicate delivery, uncertain timeout after provider create, cursor restart, concurrent writes, consent revoked before send, stale remote version, loop prevention, duplicate external ID, remote required field missing, provider token expiry, rate limits and disconnect. Reconcile sampled sandbox records, no production enable until approved.
