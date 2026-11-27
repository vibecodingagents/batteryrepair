#!/usr/bin/env node
/**
 * Seed SYNTHETIC fixtures into the LOCAL D1 database only.
 * Refuses --remote, non-local --env and any non-local APP_ENV. Idempotent.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import * as f from "../seeds/fixtures.mjs";

const args = process.argv.slice(2);
const persistArg = args.find((a) => a.startsWith("--persist-to="));
if (args.some((a) => a === "--remote" || a.startsWith("--env"))) {
  console.error("Refusing: seeds are local-only. Never seed staging or production.");
  process.exit(1);
}
const wranglerCfg = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
if (!/"APP_ENV":\s*"local"/.test(wranglerCfg)) {
  console.error("Refusing: wrangler.jsonc APP_ENV is not 'local'.");
  process.exit(1);
}

// Deterministic UUID-shaped IDs so re-seeding is idempotent.
const id = (ns, key) => {
  const h = createHash("sha256").update(`br-demo:${ns}:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const q = (v) =>
  v === null || v === undefined
    ? "NULL"
    : typeof v === "number"
      ? String(v)
      : `'${String(v).replace(/'/g, "''")}'`;
const now = Date.now();
const sql = [
  "-- GENERATED synthetic local seed. Do not edit or apply remotely.",
  "PRAGMA foreign_keys = ON;",
];

for (const s of f.states) {
  sql.push(
    `INSERT INTO states (id,name,slug,type,publish_status,is_demo,created_at,updated_at) VALUES (${q(id("state", s.key))},${q(s.name)},${q(s.slug)},${q(s.type)},'draft',1,${now},${now}) ON CONFLICT(slug) DO NOTHING;`,
  );
}
for (const c of f.cities) {
  sql.push(
    `INSERT INTO cities (id,state_id,name,slug,publish_status,is_demo,created_at,updated_at) VALUES (${q(id("city", c.key))},${q(id("state", c.state))},${q(c.name)},${q(c.slug)},'draft',1,${now},${now}) ON CONFLICT(state_id,slug) DO NOTHING;`,
  );
}
for (const a of f.areas) {
  sql.push(
    `INSERT INTO service_areas (id,city_id,name,slug,publish_status,is_demo,created_at,updated_at) VALUES (${q(id("area", a.slug))},${q(id("city", a.city))},${q(a.name)},${q(a.slug)},'draft',1,${now},${now}) ON CONFLICT(city_id,slug) DO NOTHING;`,
  );
}
for (const b of f.branches) {
  sql.push(
    `INSERT INTO branches (id,city_id,name,address,hours,contact,active,readiness_verified_at,is_demo,created_at,updated_at) VALUES (${q(id("branch", b.key))},${q(id("city", b.city))},${q(b.name)},NULL,NULL,NULL,0,NULL,1,${now},${now}) ON CONFLICT(id) DO NOTHING;`,
  );
}

const passwordHash = await hashPassword(f.DEMO_PASSWORD);
for (const u of f.users) {
  const uid = id("user", u.key);
  sql.push(
    `INSERT INTO user (id,name,email,email_verified,image,two_factor_enabled,created_at,updated_at) VALUES (${q(uid)},${q(u.name)},${q(u.email)},1,NULL,0,${now},${now}) ON CONFLICT(id) DO NOTHING;`,
  );
  sql.push(
    `INSERT INTO account (id,account_id,provider_id,user_id,password,created_at,updated_at) VALUES (${q(id("account", u.key))},${q(uid)},'credential',${q(uid)},${q(passwordHash)},${now},${now}) ON CONFLICT(id) DO NOTHING;`,
  );
  sql.push(
    `INSERT INTO profiles (id,display_name,status,is_demo,created_at,updated_at) VALUES (${q(uid)},${q(u.name)},${q(u.status ?? "active")},1,${now},${now}) ON CONFLICT(id) DO NOTHING;`,
  );
  for (const r of u.roles) {
    const branchId = r.branch ? id("branch", r.branch) : null;
    sql.push(
      `INSERT INTO role_memberships (id,user_id,role,branch_scope,branch_id,active,granted_by,created_at,updated_at) VALUES (${q(id("membership", `${u.key}:${r.role}`))},${q(uid)},${q(r.role)},${q(branchId ?? "")},${q(branchId)},1,'seed',${now},${now}) ON CONFLICT(user_id,role,branch_scope) DO NOTHING;`,
    );
  }
}

mkdirSync(new URL("../seeds/.generated/", import.meta.url), { recursive: true });
const file = new URL("../seeds/.generated/local-seed.sql", import.meta.url);
writeFileSync(file, sql.join("\n") + "\n");
const persist = persistArg ? ["--persist-to", persistArg.split("=")[1]] : [];
execFileSync(
  "npx",
  ["wrangler", "d1", "execute", "DB", "--local", ...persist, "--file", file.pathname],
  { stdio: "inherit" },
);
console.log(
  `\nSeeded synthetic fixtures. Local-only demo password for all demo users: ${f.DEMO_PASSWORD}`,
);
