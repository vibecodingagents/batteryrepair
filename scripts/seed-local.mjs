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

// ---- Catalogue demo (PUBLIC-CATALOGUE) ----
const adminId = id("user", "admin");
for (const sk of f.publishedDemo.states)
  sql.push(
    `UPDATE states SET publish_status = 'published' WHERE id = ${q(id("state", sk))} AND is_demo = 1;`,
  );
for (const ck of f.publishedDemo.cities)
  sql.push(
    `UPDATE cities SET publish_status = 'published' WHERE id = ${q(id("city", ck))} AND is_demo = 1;`,
  );
for (const a of f.publishedDemo.areas)
  sql.push(
    `UPDATE service_areas SET publish_status = 'published' WHERE id = ${q(id("area", a))} AND is_demo = 1;`,
  );
for (const al of f.cityAliases) {
  sql.push(
    `INSERT INTO location_aliases (id,entity_type,parent_scope,alias_slug,entity_id,active) VALUES (${q(id("alias", al.alias))},'city',${q(id("state", al.state))},${q(al.alias)},${q(id("city", al.city))},1) ON CONFLICT DO NOTHING;`,
  );
}
const svcId = (slug) => id("service", slug);
for (const sv of f.services) {
  sql.push(
    `INSERT INTO services (id,slug,local_slug,name,summary,vehicle_category_id,hazard_class,publish_status,is_demo,updated_at) VALUES (${q(svcId(sv.slug))},${q(sv.slug)},${q(sv.localSlug)},${q(sv.name)},${q(sv.summary)},${q(sv.categoryId)},${q(sv.hazard)},'published',1,${now}) ON CONFLICT(slug) DO NOTHING;`,
  );
}
for (const c of f.coverage) {
  const areaId = c.area ? id("area", c.area) : null;
  sql.push(
    `INSERT INTO service_coverage (id,service_id,city_id,area_id,area_scope,branch_id,mode,active,is_demo) VALUES (${q(id("coverage", `${c.service}:${c.city}:${c.area ?? ""}:${c.mode}`))},${q(svcId(c.service))},${q(id("city", c.city))},${q(areaId)},${q(areaId ?? "")},${q(id("branch", "branchA"))},${q(c.mode)},1,1) ON CONFLICT DO NOTHING;`,
  );
}
const sourceId = id("source", "synthetic");
sql.push(
  `INSERT INTO data_sources (id,source_type,reference,retrieved_at,license_status,public_attribution,is_demo) VALUES (${q(sourceId)},'synthetic_demo','synthetic local fixture',${now},'internal_only','Synthetic demo data — not a real source',1) ON CONFLICT DO NOTHING;`,
);
for (const b of f.brands)
  sql.push(
    `INSERT INTO vehicle_brands (id,slug,name,publish_status,is_demo) VALUES (${q(id("brand", b.key))},${q(b.key)},${q(b.name)},'published',1) ON CONFLICT DO NOTHING;`,
  );
for (const m of f.models) {
  const mid = id("model", m.key);
  sql.push(
    `INSERT INTO vehicle_models (id,category_id,brand_id,name,slug,market,lifecycle_status,summary,publish_status,is_demo,updated_at) VALUES (${q(mid)},${q(m.category)},${q(id("brand", m.brand))},${q(m.name)},${q(m.key)},'IN',${q(m.lifecycle)},'Synthetic demo model for local testing. Not a real vehicle.',${q(m.draft ? "draft" : "published")},1,${now}) ON CONFLICT DO NOTHING;`,
  );
  for (const a of m.aliases)
    sql.push(
      `INSERT INTO search_aliases (id,entity_type,entity_id,alias_normalized) VALUES (${q(id("salias", `${m.key}:${a}`))},'model',${q(mid)},${q(a)}) ON CONFLICT DO NOTHING;`,
    );
}
for (const v of f.variants) {
  sql.push(
    `INSERT INTO vehicle_variants (id,model_id,name,slug,year_from,year_to,publish_status,is_demo,updated_at) VALUES (${q(id("variant", `${v.model}/${v.key}`))},${q(id("model", v.model))},${q(v.name)},${q(v.key)},${v.yearFrom ?? "NULL"},${v.yearTo ?? "NULL"},'published',1,${now}) ON CONFLICT DO NOTHING;`,
  );
}
for (const sp of f.specs) {
  const verified = sp.verified;
  sql.push(
    `INSERT INTO battery_specs (id,variant_id,pack_role,revision,voltage_mv,capacity_mah,energy_wh,chemistry,source_id,verification_status,owner_user_id,verified_by,verified_at,review_due_at,is_demo) VALUES (${q(id("spec", sp.variant))},${q(id("variant", sp.variant))},${q(sp.role)},'',${sp.voltageMv ?? "NULL"},${sp.capacityMah ?? "NULL"},${sp.energyWh ?? "NULL"},${q(sp.chemistry)},${verified ? q(sourceId) : "NULL"},${q(verified ? "verified" : "unverified")},${verified ? q(adminId) : "NULL"},${verified ? q(adminId) : "NULL"},${verified ? now : "NULL"},${verified ? now + 180 * 86400000 : "NULL"},1) ON CONFLICT DO NOTHING;`,
  );
}
for (const p of f.products) {
  sql.push(
    `INSERT INTO products (id,slug,name,sku,primary_category_id,manufacturer,oem_part_number,condition,risk_class,sale_mode,price_paise,currency,summary,voltage_mv,capacity_mah,publish_status,is_demo,updated_at) VALUES (${q(id("product", p.key))},${q(p.slug)},${q(p.name)},${q(p.sku)},${q(p.category)},'Demo Motors (synthetic)',${q(p.oem)},${q(p.condition)},${q(p.risk)},${q(p.sale)},${p.price ?? "NULL"},'INR','Synthetic demo product for local testing. Not for sale.',${p.voltageMv ?? "NULL"},${p.capacityMah ?? "NULL"},${q(p.draft ? "draft" : "published")},1,${now}) ON CONFLICT DO NOTHING;`,
  );
}
for (const ft of f.fitments) {
  const verified = ft.status === "verified";
  sql.push(
    `INSERT INTO product_compatibility (id,product_id,variant_id,pack_role,fitment_status,decision,source_id,evidence_notes,restrictions,verified_by,verified_at,review_due_at,is_demo) VALUES (${q(id("fit", `${ft.product}:${ft.variant}`))},${q(id("product", ft.product))},${q(id("variant", ft.variant))},'traction',${q(ft.status)},'current',${verified ? q(sourceId) : "NULL"},'PRIVATE synthetic reviewer note',${q(ft.restrictions)},${verified ? q(adminId) : "NULL"},${verified ? now : "NULL"},${ft.reviewDueDays === null ? "NULL" : now + ft.reviewDueDays * 86400000},1) ON CONFLICT DO NOTHING;`,
  );
}
for (const holder of ["admin", "catalogueAdmin"]) {
  for (const perm of [
    "catalogue.edit",
    "catalogue.publish",
    "fitment.review",
    "coverage.edit",
    "analytics.read",
  ]) {
    sql.push(
      `INSERT INTO user_permissions (id,user_id,permission,active,granted_by,created_at) VALUES (${q(id("perm", `${holder}:${perm}`))},${q(id("user", holder))},${q(perm)},1,'seed',${now}) ON CONFLICT DO NOTHING;`,
    );
  }
}
// Independent reviewer (assisted confirmations, QA) and a branch technician.
for (const [holder, perm] of [
  ["workshopReviewer", "repairs.manage"],
  ["workshopReviewer", "repairs.qa"],
  ["workshopReviewer", "asset.read"],
  ["admin", "repairs.qa"],
  ["staffA", "repairs.diagnose"],
  ["staffB", "repairs.diagnose"],
]) {
  sql.push(
    `INSERT INTO user_permissions (id,user_id,permission,active,granted_by,created_at) VALUES (${q(id("perm", `${holder}:${perm}`))},${q(id("user", holder))},${q(perm)},1,'seed',${now}) ON CONFLICT DO NOTHING;`,
  );
}
// Lead inbox and workshop access are separate, explicit grants (least privilege): demo admin only.
for (const perm of [
  "leads.intake",
  "repairs.manage",
  "repairs.diagnose",
  "quotes.manage",
  "asset.read",
  "asset.intake",
  "asset.hold.place",
  "asset.hold.release",
  "asset.identity.review",
]) {
  sql.push(
    `INSERT INTO user_permissions (id,user_id,permission,active,granted_by,created_at) VALUES (${q(id("perm", `admin:${perm}`))},${q(id("user", "admin"))},${q(perm)},1,'seed',${now}) ON CONFLICT DO NOTHING;`,
    `INSERT INTO user_permissions (id,user_id,permission,active,granted_by,created_at) VALUES (${q(id("perm", `workshopAdmin:${perm}`))},${q(id("user", "workshopAdmin"))},${q(perm)},1,'seed',${now}) ON CONFLICT DO NOTHING;`,
  );
}
sql.push(readFileSync(new URL("../seeds/catalogue-search.sql", import.meta.url), "utf8"));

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
