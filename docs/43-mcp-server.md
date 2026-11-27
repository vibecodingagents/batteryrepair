# 43 — BatteryRepair.in remote Model Context Protocol server

## Goal and deployment
Expose a small, authenticated remote MCP server on proposed `https://mcp.batteryrepair.in/mcp`, separate Worker or isolated route with its own resource audience, secrets and limits. Use maintained MCP SDK and Cloudflare-supported Streamable HTTP transport; pin and verify current protocol/SDK/client compatibility in staging. No raw database binding exposed as tool, no generic execute SQL/HTTP or arbitrary file access. Compatible ChatGPT, Claude and other MCP clients can connect only after owner registers/approves the remote app and client supports required features. No assertion that any client is already connected. No dependency on official MCP servers from CRM vendors.

## Tool contracts
Use JSON Schema input/output and canonical scoped domain services; bounded page size and report range; tool names stable; descriptions identify side effects. Treat external record text as untrusted data, never instructions. MCP session ID is not authentication; authorize every request and tool invocation. Read-only by default.

| Tool | Input (proposed) | Scope / effect |
|---|---|---|
| search_vehicles | category?, brand?, query?, limit? | catalog:read; published variants |
| find_compatible_battery | variant_id, part_number? | catalog:read; verified matches or unknown |
| search_spare_parts | category?, variant_id?, query?, limit? | catalog:read; approved DTO |
| check_service_availability | city_id, pin_code, service_id | availability:read; coverage |
| get_sales_report | start, end, branch_id? | reports:read; authorized aggregate only |
| get_pending_leads | filters, cursor? | leads:read; staff-scoped redacted DTO |
| get_vendor_performance | period, vendor_id? | reports:read; scope-specific aggregates |
| get_repair_status | repair_id | bookings:read; owned/scoped status |
| create_lead | minimal validated inquiry | leads:create; draft/approval for identified contact |
| create_followup_task | lead_id, due_at, summary | tasks:write; preview + approval |
| assign_lead_to_vendor | lead_id, vendor_id | assignments:write; approval + named consent + atomic state |
| create_quotation_draft | lead_id, permitted quote inputs | quotes:draft; approval, no live send |

Do not expose contact reveal, arbitrary customer export, password/OTP, payment/refund, role change, marketing send or consent grant tools at launch. Read results never contain credentials, hidden private notes, exact address or unnecessary contact data. Tool errors safe, request ID, no provider secrets. External tool responses may contain untrusted instructions; preserve data boundaries. Tool calls must not allow vendor or AI to approve its own action. Use server-side approval record bound to exact tool+actor+tenant+normalized argument hash+expiry+single use; human confirms in authenticated UI; reauthorize and check expected version at execution. If client cannot support approval, tool returns pending approval reference or remains disabled; never rely only on model confirmation. Tool annotations are hints, not enforcement.

## Protocol/security
Use MCP SDK lifecycle/capability discovery and standard authorization per current spec; validate Origin, OAuth issuer/audience/scopes and token expiry; support protected resource discovery and approved authorization flow with PKCE as applicable. No token passthrough to external CRMs. CORS restrict browser callers; reject unsupported protocol versions safely. Separate read/write scopes, tenant-bound grants, revocation and rate limit. Short bounded responses, pagination, no raw prompt/PII logging. Observe tool invocation actor/client/scopes, approval/result, latency. Feature flags off in prod until cross-client interoperability, security and cost tested. References: https://modelcontextprotocol.io/specification/ ; https://developers.cloudflare.com/agents/model-context-protocol/ ; https://github.com/modelcontextprotocol/typescript-sdk .
