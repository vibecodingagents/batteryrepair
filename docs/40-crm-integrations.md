# 40 — External CRM connector architecture and rollout

## Scope
Offer optional connectors for business admin and approved vendors. D1 remains canonical for identities, consent, lead ownership, stock, quotes, orders, payment and repair status. External CRM is a downstream view plus explicitly allowed inbound activity updates. A vendor connector can sync only that vendor's active, accepted, specifically authorized assignments and necessary fields, never the central customer database. No lead broadcast or public vendor marketplace.

| Connector | Phase | Target objects / method to verify |
|---|---|---|
| Zoho CRM | P1 | Leads, Contacts, Deals, Tasks; OAuth REST, regional domain, notifications |
| HubSpot | P1 | Contacts, Deals, activities, associations; OAuth CRM APIs and webhooks |
| LeadSquared | P1 | Lead/activity APIs, tenant-specific endpoint and auth |
| Freshsales | P1 | Contacts, deals, tasks, account-specific APIs |
| Salesforce | P2 | Lead, Contact, Opportunity, Task; OAuth REST, external ID |
| Pipedrive | P2 | Person, Deal, Activity; OAuth REST |
| Microsoft Dynamics 365 | P2 | Dataverse lead/contact/opportunity; Entra OAuth |
| Odoo | P3 | crm.lead/res.partner; version/edition-supported external API |
| Bitrix24 | P3 | CRM lead/deal/contact REST |
| monday CRM | P3 | Boards/items/columns via GraphQL |
| GoHighLevel | P3 | Contacts/opportunities via official API |
| SuiteCRM | P3 | Leads/contacts/opportunities via supported API |
| SAP Sales Cloud | Future | Tenant/version-specific supported API |
| Oracle CX Sales | Future | REST sales objects |
| Custom CRM | P1 | Signed outgoing webhooks and scoped REST API |

These are planned adapters, not verified working integrations. Check provider current API, region, plan, permissions, marketplace approval, quotas and costs. Do not assume a provider exposes a compatible MCP server; BatteryRepair.in REST/webhooks work independently of provider MCP. No CRM subscription bundled. Implement P1 incrementally after sandbox proof; P2/P3 are backlog until demand and approval.

## Adapter contract (illustrative TypeScript)
```ts
interface CrmAdapter {
  testConnection(ctx: ConnectionContext): Promise<HealthResult>;
  discoverFields(ctx: ConnectionContext): Promise<FieldSchema[]>;
  upsertContact(ctx: ConnectionContext, dto: AllowedContact): Promise<ExternalRef>;
  upsertLead(ctx: ConnectionContext, dto: AllowedLead): Promise<ExternalRef>;
  upsertOpportunity(ctx: ConnectionContext, dto: AllowedOpportunity): Promise<ExternalRef>;
  pullChanges(ctx: ConnectionContext, cursor?: string): Promise<ChangePage>;
  revoke?(ctx: ConnectionContext): Promise<void>;
}
```
Implement typed capability flags (contact/lead/deal/activity, read/write, webhook/polling, external ID, delete). Unsupported operation is explicit, not silent success. Connection context includes environment, actor tenant, authorized scopes and server-only credential handle. Shared adapter layer calls doc 47 mapping/retry; never exposes provider tokens to UI. Use region allowlists, least privilege, provider-specific rate limits and supported refresh strategy. Connector source files under `src/server/integrations/crm/` or repository's approved domain layout.

## Provider mapping and validation
Start with outbound accepted referral, masked preview excluded; use stable external reference, map only allowed fields and label origin BatteryRepair.in. Zoho uses Leads/Contacts/Deals mapping per discovered schema; account-specific mandatory fields must be configured (never fake surname/company). HubSpot uses appropriate contacts/deals with explicit pipeline/stage mapping and associations; do not assume lead object available on every plan. LeadSquared/Freshsales field schemas and auth checked with tenant sandbox. Inbound updates allowed only for assigned lead contact status, vendor follow-up and reported outcome, validated state machine; cannot modify consent, assignment, identity, order/payment or verified revenue. See docs 42, 44, 47, 49.

Official starting points: https://www.zoho.com/crm/developer/docs/ ; https://developers.hubspot.com/ ; https://docs.leadsquared.com/ ; https://developers.freshworks.com/ ; https://developer.salesforce.com/docs/ ; https://developers.pipedrive.com/ ; https://learn.microsoft.com/power-apps/developer/data-platform/ ; https://www.odoo.com/documentation/ . Verify exact version and endpoints before coding.
