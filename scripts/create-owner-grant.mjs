#!/usr/bin/env node
/**
 * Operator command (doc 29): create the ONE-TIME first-owner setup grant.
 * Usage: node scripts/create-owner-grant.mjs --email owner@example.com [--origin http://localhost:4321]
 *
 * LOCAL ONLY for now. Staging/production use the same SQL through an
 * operator-approved, least-privilege procedure once those environments exist
 * (see DECISIONS.md D-019). The grant carries no secret and grants nothing by
 * itself: the owner must sign up, verify the email, enroll TOTP and then
 * activate at /setup. Refuses if the environment is already initialized or a
 * live grant exists.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, "").split("=");
    return [k, v.join("=") || true];
  }),
);
if (args.remote || args.env) {
  console.error(
    "Refusing: remote owner setup requires the approved operator procedure (not yet defined).",
  );
  process.exit(1);
}
const email = String(args.email ?? "")
  .trim()
  .toLowerCase();
if (!/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 254) {
  console.error("Provide --email=<owner email>");
  process.exit(1);
}
const origin = new URL(String(args.origin ?? "http://localhost:4321")).origin;
const now = Date.now();
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
const sql = `INSERT INTO owner_setup_grants (id, target_email, environment_origin, purpose, status, expires_at, created_at, created_by_ref)
SELECT ${q(randomUUID())}, ${q(email)}, ${q(origin)}, 'first_owner', 'pending', ${now + 72 * 3600_000}, ${now}, 'operator-cli:local'
 WHERE NOT EXISTS (SELECT 1 FROM environment_initialization)
   AND NOT EXISTS (SELECT 1 FROM owner_setup_grants WHERE status = 'pending' AND expires_at > ${now});
SELECT changes() AS created;`;
const out = execFileSync(
  "npx",
  ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", sql],
  { encoding: "utf8" },
);
const created = JSON.parse(out).at(-1)?.results?.[0]?.created ?? 0;
if (created !== 1) {
  console.error("No grant created: the environment is already initialized or a live grant exists.");
  process.exit(1);
}
console.log(
  `Owner setup grant created for ${email} at ${origin} (expires in 72h). Next: sign up at /register?next=/setup, verify email, enroll TOTP, then activate at /setup.`,
);
