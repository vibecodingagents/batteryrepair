# Claude Code project instructions

@AGENTS.md

Read `README.md`, all numbered documents in `docs/`, and the current `BUILD-STATUS.md`/`DECISIONS.md` if present. Use `START-HERE.md` for the initial implementation request. Follow the phase order in `docs/13-implementation-roadmap.md` and preserve the single-seller, private vendor-referral model. Use current official provider docs for version-specific implementation details. Stop at launch gates requiring business verification or real credentials; continue with local/test implementations when safe.

Read the six analytics specifications (docs 16–21) before implementing public layouts, event instrumentation or dashboard features. Use the same consent/permission and free-first rules as AGENTS.md.

Read docs 22–28 for the approved Astro/Cloudflare-native architecture and D1/Better Auth implementation gates.

Read docs 29–49 before implementing V4 authentication, CRM, communications, external API, webhooks or MCP. Follow the updated phase gates in doc 13 and connector release matrix in docs 40 and 49. Never enable a planned provider without tested credentials, permissions, budget and explicit operator approval.
