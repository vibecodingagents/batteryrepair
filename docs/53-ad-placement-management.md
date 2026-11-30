# 53 — Ad placement management and content eligibility

## Page policy
Use the existing router/content registry (doc 02) with explicit trusted page kinds; do not allow arbitrary wildcard paths. Monetization is a privilege granted to a published content revision after editor review. Unknown, mixed-intent, personalized, preview, redirected, non-indexable or unpublished pages are denied. An eligible URL alone is not sufficient. All exclusions apply to AdSense, direct sponsors and affiliate monetization; ordinary first-party service/product CTAs are unaffected.

| Page kind / example | Policy |
|---|---|
| Original public blog article `/blog/[slug]` | Eligible after review |
| Educational battery guide / battery lifespan or maintenance article | Eligible after review |
| Editorial EV news and comparisons with substantial original content | Eligible after review |
| Informational vehicle model article | Eligible only if explicitly educational, no transactional intent; not all vehicle catalogue pages |
| Homepage, services, repair booking, quote request, fleet service | Hard deny |
| State/city/locality repair pages, service coverage | Hard deny |
| Vehicle finder, compatibility results, catalogue with sales CTAs, product listing/detail | Hard deny |
| Cart, checkout, payment confirmation, guest record tracking, order details | Hard deny |
| Login, registration, verification, reset, MFA, all private portals, downloads | Hard deny |
| Developer/API/MCP docs and endpoints, search/filter results, legal/contact forms, errors/404, preview/staging | Hard deny |

Use canonical public content ID + revision, page kind and approved eligibility in a central registry. Reject aliases, alternate encodings, accidental route inheritance, sensitive query parameters and non-GET navigation. Never send registration, vehicle registration number, diagnostic detail, search text, account ID, contact info, location finer than allowed coarse geography, or order identifiers to an advertiser. Do not add new SEO pages solely to create ad inventory; follow doc 12 editorial and safety review. A mixed educational + sales catalogue page remains ad-free.

## Slot registry and responsive layout
Initial max two ads per article view; this is an internal conservative limit, not a Google policy limit. Select at most two of the following three positions, prioritize in-article and optional desktop sidebar. No above-the-fold ad before the article's title/intro; no mobile sticky ads or interstitials initially. A content editor may disable any approved slot; may not increase caps or opt excluded pages in.
| Placement key | Desktop | Mobile | Rules |
|---|---|---|---|
| `article_intro_banner` | Responsive horizontal, reference 728x90 | Responsive supported size | After intro and before next section; not within navigation |
| `article_inline_1` | Responsive/in-article | Responsive/in-article | Between complete substantive sections; never mid-sentence or beside interactive form |
| `article_sidebar_1` | Reference 300x250 responsive | Hidden, no ad request | Separate from booking CTA and navigation |

Reference sizes are layout targets, not promises of filled creative dimensions. Use provider-supported responsive sizing; reserve suitable responsive space and avoid clipping or overlap. Explicitly label display ads `Advertisements` and direct paid placements `Advertisement` or `Sponsored` as appropriate; confirm current provider labeling rules. Do not style ads like navigation, downloads, quote buttons, system messages or recommended repair providers. Never place near action buttons in a manner that causes accidental clicks. Avoid deceptive sticky controls, fake close buttons, automatic refresh, hidden units or pushing content below ads. No ads that interfere with emergency/safety guidance. Keep content more prominent than ads and use original editorial material.

## Rendering and admin flow
Admin placements screen lists template, device rules, slot ID, status, allowed content types, preview and exclusions. Use safe local placeholder previews and approved R2 sponsor asset references only. Save draft; enforce revision and per-page caps on server. On public page render use stable inert slot IDs; request current policy after page is eligible and consent flow complete (doc 51–52). One loader and one initialization per slot per actual page view. Prevent duplicated requests during React hydration, resize, tab visibility or back/forward cache. Lazy load only using supported behavior. Collapse unfilled/reserved space only in a safe way that avoids layout shifts; ensure useful content works even if script blocked. Auto ads/anchor/vignette are deferred; their dashboard switches remain blocked until separate integration/review and provider exclusions are confirmed. Manual allowlist is the primary protection, never rely on Auto ads exclusion settings alone.

## Test matrix and rollout
Playwright desktop/mobile, small viewport, orientation, keyboard navigation, reduced motion, slow network, no JS, ad blocker, missing consent, consent withdrawal, loader failure, cache, excluded routes, preview, unapproved revisions, unsupported formats and duplicate hydration. Assert no provider requests on hard-denied pages or before consent; assert no ads next to critical CTAs; verify max slots and no horizontal scroll. Maintain public Core Web Vitals targets (doc 25; LCP <=2.5s, INP <=200ms, CLS <=0.1 mobile p75 when sufficient field data). Compare ad-eligible article cohorts with ad-free holdout; monitor lead conversion and UX. Start small and pause if conversion or performance degrades beyond agreed guardrail (doc 54). No paid traffic to manufacture ad views; no clicks on real ads in QA.
