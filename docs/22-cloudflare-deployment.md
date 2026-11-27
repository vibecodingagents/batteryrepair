# 22 — Astro / Cloudflare deployment

## Target
One Astro app on Workers Paid, with a separate scheduled Worker sharing the environment-specific D1 and necessary R2 bindings. Public URLs and all four protected portals remain in one application. Use official Astro Cloudflare adapter, not a custom Next compatibility adapter. Use stable compatible versions, pin lockfile and record the exact Astro/adapter/Wrangler/Drizzle/Better Auth versions. Do not enable paid optional services by default.

## Phase 0: compatibility spike
1. Inspect repo, package manager, existing environment and git changes. Initialize Astro if empty. Add official React and Cloudflare integrations, TypeScript strict mode, Tailwind, validation, unit/integration tests.
2. Configure server rendering, canonical site URL and explicit `prerender` choices. Public stable content can be prerendered; protected and data-changing routes must run on demand. Use passthrough or pre-generated image variants, rather than automatically enabling paid image transformations. Verify exact adapter options for installed version.
3. Establish `wrangler.jsonc` from the current adapter's generated configuration, keeping required entry/assets fields. Explicitly configure compatibility date, required flags (including Node compatibility only if needed and supported), environment-specific bindings and Worker CPU limit. Run production-like preview in workerd, not only a Node dev server. Use the current documented binding access API (new adapter versions use `cloudflare:workers` `env`; do not blindly copy older `Astro.locals.runtime.env` examples).
4. Prove D1 migration, prepared query, Drizzle mapping, Better Auth login/logout and session lookup, private R2 authorized stream and scheduled-job test. Prove SSR, static assets, API responses and cookie behavior. Record results in BUILD-STATUS.md. If a package fails in Workers, replace with documented runtime-compatible option, never silently switch providers.

## Resources (proposed names)
| Binding | Development / staging | Production |
|---|---|---|
| DB | local D1 or br-staging-db | br-prod-db |
| PUBLIC_MEDIA | local / br-staging-public | br-prod-public |
| PRIVATE_FILES | local / br-staging-private | br-prod-private |
| PUBLIC_CACHE (optional) | local / br-staging-cache | br-prod-cache |
| APP_BASE_URL | local / protected staging origin | https://batteryrepair.in |

Create real resources only after approval; do not invent resource IDs. Wrangler environment bindings are not all inherited: explicitly set each environment and verify the resolved IDs. Disable remote bindings in ordinary local tests. Production DB must never be used for PR previews, prerendering of private data or demo seeds. For prerender data, use reviewed sanitized public snapshot export instead of granting production DB credentials to build processes. Keep staging noindex and access-controlled.

## Commands and CI
Representative commands; confirm flags with installed Wrangler and adapter docs. Document actual working commands in README. Only run remote provisioning/deployment on approved resources.
```sh
npm ci
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run build
# apply migrations to LOCAL database binding
npx wrangler d1 migrations apply DB --local
# run integration/browser tests against production-like worker preview
npm run test:e2e
# after operator approval and reviewed staging bindings
# npx wrangler d1 migrations apply DB --remote --env staging
# npx wrangler deploy --env staging
```
Use the adapter-documented deploy command if build output uses a generated Wrangler config. Define one reproducible deployment path, not conflicting scripts. Separate staging and production workflows, protected GitHub branch, manual production approval, least-privilege scoped Cloudflare token, secret scanner. Ensure scheduled worker has its own correct config and environment. Never deploy secrets as build-time PUBLIC variables. Do not put account tokens or credentials into wrangler checked-in vars.

## Domain and release
Review existing DNS/MX/TXT records before changing nameservers. Verify zone ownership, TLS, canonical apex and www redirect, legacy paths, no redirect loops. Preserve existing email. Configure auth trusted origins and Google OAuth callbacks, Razorpay webhook URL, CSP, permitted public media origin. No DNS switch or payments before acceptance. Additive D1 migrations, compatibility between old/new code during deploy, backup/export and restore rehearsal first. Roll back application only when database schema compatible; otherwise use tested forward fix. Keep a release manifest of commit, migration version, binding identifiers (not secrets), flags, smoke tests, rollback and operator.

## References (verify versions before coding)
- https://docs.astro.build/en/guides/integrations-guide/cloudflare/
- https://developers.cloudflare.com/workers/framework-guides/web-apps/astro/
- https://developers.cloudflare.com/workers/wrangler/configuration/
- https://developers.cloudflare.com/d1/reference/migrations/
