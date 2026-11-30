# Claude Code project instructions

@AGENTS.md

Read `README.md`, docs 13, 60 and 61, and the current `BUILD-STATUS.md`/`DECISIONS.md` if present. Preserve the complete 61-specification roadmap; read all domain documents and dependencies relevant to each selected slice before changing it. Use `START-HERE.md` for the initial implementation request. Follow the phase order in `docs/13-implementation-roadmap.md` and preserve the single-seller, private vendor-referral model. Use current official provider docs for version-specific implementation details. Stop at launch gates requiring business verification or real credentials; continue with local/test implementations when safe.

Read the six analytics specifications (docs 16–21) before implementing public layouts, event instrumentation or dashboard features. Use the same consent/permission and free-first rules as AGENTS.md.

Read docs 22–28 for the approved Astro/Cloudflare-native architecture and D1/Better Auth implementation gates.

Read docs 29–50 before implementing V4 authentication, CRM, communications, external API, webhooks or MCP. Follow the updated phase gates in doc 13 and connector release matrix in docs 40 and 49. Never enable a planned provider without tested credentials, permissions, budget and explicit operator approval.

Doc 50 is the V4.1 launch policy. Implement the admin settings and email/password, verification links, recovery, Google sign-in (configured), and guest flows first. Keep all three OTP login methods off and defer their provider integration to a later phase. Never bypass privileged MFA or private resource ownership.

Docs 51–56 specify V4.2 optional monetization. Build settings/policy and fake previews early, leave unapproved channels disabled; initial defaults are off. Later upgrades preserve channels that have separately passed their release gates and current readiness. No live publisher account, provider script, sponsor agreement or affiliate integration is required for core launch. Follow docs 52–53 hard exclusions and consent gates, doc 54 reporting separation, and doc 13 later release gates. Never weaken doc 50 authentication.


V4.3 adds docs 57–61: battery assets/custody, after-sales cases, supplier receiving/costs, operating readiness and future capability expansion. Use doc 13 release profiles and unique gate names, doc 29 first-owner setup, doc 50 assisted customer authorizations and doc 17 canonical metric IDs. Keep future states/cities, branches, catalogue growth, integrations, reports, languages and mobile channels extensible through shared data/services and reviewed versioned contracts. Deferred means Planned, not removed or implemented. Do not require the full advanced BI/provider suite for the first approved local release. Test each actually released workflow and record remaining owner inputs honestly.
