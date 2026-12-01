import { z } from "zod";
import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import type { Actor } from "../identity/actor";
import { authorize, CatalogueAdminError, loadPermissions } from "./admin";
import { rebuildSearchIndex } from "./search";
import { SLUG_RE } from "./visibility";

/**
 * Admin field editing and draft creation (docs 05, 06).
 * - catalogue.edit may edit draft/review records; editing a PUBLISHED record
 *   changes live content, so it also requires catalogue.publish.
 * - Optimistic concurrency: the form carries the record's updated_at; a
 *   stale form cannot overwrite a newer change.
 * - Display units are converted to scaled integers (V→mV, Ah→mAh, kWh→Wh,
 *   ₹→paise). Empty means unknown (NULL), never zero.
 * - New records are always created as drafts.
 */
const text = (max: number) => z.string().trim().max(max);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));
const decimal = (scale: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      if (!/^\d{1,9}(\.\d{1,3})?$/.test(v)) {
        ctx.addIssue({ code: "custom", message: "must be a positive number" });
        return z.NEVER;
      }
      const n = Math.round(Number(v) * scale);
      if (n <= 0 || n > max) {
        ctx.addIssue({ code: "custom", message: "out of range" });
        return z.NEVER;
      }
      return n;
    });
const year = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1990 || n > new Date().getUTCFullYear() + 1) {
      ctx.addIssue({ code: "custom", message: "invalid year" });
      return z.NEVER;
    }
    return n;
  });
const slug = z.string().trim().max(80).regex(SLUG_RE, "lowercase letters, numbers and hyphens");

export const EDIT_SCHEMAS = {
  model: z.strictObject({
    name: text(100).min(1),
    summary: optText(1000),
    lifecycle_status: z.enum(["current", "discontinued", "unknown"]),
  }),
  variant: z
    .strictObject({
      name: text(100).min(1),
      year_from: year,
      year_to: year,
      oem_variant_code: optText(60),
    })
    .refine((v) => v.year_from === null || v.year_to === null || v.year_from <= v.year_to, {
      message: "year_from must not be after year_to",
    }),
  product: z
    .strictObject({
      name: text(150).min(1),
      summary: optText(1000),
      manufacturer: optText(100),
      oem_part_number: optText(60),
      condition: z.enum(["new", "refurbished"]),
      risk_class: z.enum(["low", "medium", "high_voltage"]),
      sale_mode: z.enum(["checkout", "quote", "installation_only"]),
      price_inr: decimal(100, 9_000_000_000_00),
      voltage_v: decimal(1000, 2_000_000),
      capacity_ah: decimal(1000, 10_000_000),
      energy_kwh: decimal(1000, 1_000_000),
      chemistry: optText(40),
      connector: optText(60),
    })
    .refine((v) => !(v.risk_class === "high_voltage" && v.sale_mode === "checkout"), {
      message: "High-voltage products cannot be sold by checkout",
    }),
  service: z.strictObject({
    name: text(100).min(1),
    summary: text(1000).min(20),
    hazard_class: z.enum(["standard", "high_voltage"]),
  }),
} as const;
export type EditableEntity = keyof typeof EDIT_SCHEMAS;

export async function loadForEdit(db: D1Database, entity: EditableEntity, id: string) {
  const sql: Record<EditableEntity, string> = {
    model:
      "SELECT id, name, summary, lifecycle_status, publish_status, updated_at FROM vehicle_models WHERE id = ?",
    variant:
      "SELECT id, name, year_from, year_to, oem_variant_code, publish_status, updated_at FROM vehicle_variants WHERE id = ?",
    product:
      "SELECT id, sku, name, summary, manufacturer, oem_part_number, condition, risk_class, sale_mode, price_paise, voltage_mv, capacity_mah, energy_wh, chemistry, connector, publish_status, updated_at FROM products WHERE id = ?",
    service:
      "SELECT id, slug, name, summary, hazard_class, publish_status, updated_at FROM services WHERE id = ?",
  };
  return db.prepare(sql[entity]).bind(id).first<Record<string, string | number | null>>();
}

export type FieldErrors = Record<string, string>;
export class ValidationFailed extends Error {
  constructor(readonly fields: FieldErrors) {
    super("validation_failed");
    this.name = "ValidationFailed";
  }
}

function fieldErrors(err: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const i of err.issues) out[i.path.join(".") || "_form"] = i.message;
  return out;
}

export async function updateRecord(
  db: D1Database,
  actor: Actor | null,
  input: {
    entity: EditableEntity;
    id: string;
    expectedUpdatedAt: number;
    values: Record<string, string>;
  },
  requestId: string,
) {
  const a = await authorize(db, actor, "catalogue.edit");
  const current = await loadForEdit(db, input.entity, input.id);
  if (!current) throw new CatalogueAdminError("not_found");
  const published = current.publish_status === "published";
  if (published && !(await loadPermissions(db, a.userId)).has("catalogue.publish")) {
    throw new CatalogueAdminError("forbidden");
  }
  const parsed = EDIT_SCHEMAS[input.entity].safeParse(input.values);
  if (!parsed.success) throw new ValidationFailed(fieldErrors(parsed.error));
  const v = parsed.data as Record<string, string | number | null>;
  const now = Date.now();
  let stmt: D1PreparedStatement;
  switch (input.entity) {
    case "model":
      stmt = db
        .prepare(
          "UPDATE vehicle_models SET name = ?1, summary = ?2, lifecycle_status = ?3, updated_at = ?4 WHERE id = ?5 AND updated_at = ?6",
        )
        .bind(v.name, v.summary, v.lifecycle_status, now, input.id, input.expectedUpdatedAt);
      break;
    case "variant":
      stmt = db
        .prepare(
          "UPDATE vehicle_variants SET name = ?1, year_from = ?2, year_to = ?3, oem_variant_code = ?4, updated_at = ?5 WHERE id = ?6 AND updated_at = ?7",
        )
        .bind(
          v.name,
          v.year_from,
          v.year_to,
          v.oem_variant_code,
          now,
          input.id,
          input.expectedUpdatedAt,
        );
      break;
    case "product":
      stmt = db
        .prepare(
          `UPDATE products SET name = ?1, summary = ?2, manufacturer = ?3, oem_part_number = ?4, condition = ?5, risk_class = ?6, sale_mode = ?7,
                  price_paise = ?8, voltage_mv = ?9, capacity_mah = ?10, energy_wh = ?11, chemistry = ?12, connector = ?13, updated_at = ?14
            WHERE id = ?15 AND updated_at = ?16`,
        )
        .bind(
          v.name,
          v.summary,
          v.manufacturer,
          v.oem_part_number,
          v.condition,
          v.risk_class,
          v.sale_mode,
          v.price_inr,
          v.voltage_v,
          v.capacity_ah,
          v.energy_kwh,
          v.chemistry,
          v.connector,
          now,
          input.id,
          input.expectedUpdatedAt,
        );
      break;
    case "service":
      stmt = db
        .prepare(
          "UPDATE services SET name = ?1, summary = ?2, hazard_class = ?3, updated_at = ?4 WHERE id = ?5 AND updated_at = ?6",
        )
        .bind(v.name, v.summary, v.hazard_class, now, input.id, input.expectedUpdatedAt);
      break;
  }
  const changed = Object.keys(v).filter((k) => {
    const map: Record<string, string> = {
      price_inr: "price_paise",
      voltage_v: "voltage_mv",
      capacity_ah: "capacity_mah",
      energy_kwh: "energy_wh",
    };
    return current[map[k] ?? k] !== v[k];
  });
  try {
    await new GuardedBatch(db)
      .guarded(stmt)
      .add(
        db
          .prepare(
            "INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, request_id, outcome, metadata, occurred_at) VALUES (?, ?, 'catalogue.edited', ?, ?, ?, 'success', ?, ?)",
          )
          .bind(
            crypto.randomUUID(),
            a.userId,
            input.entity,
            input.id,
            requestId,
            JSON.stringify({ fields: changed, livePublished: published }),
            now,
          ),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new CatalogueAdminError("stale");
    throw err;
  }
  if (published) await rebuildSearchIndex(db);
  return { changed };
}

export const CREATE_SCHEMAS = {
  product: z
    .strictObject({
      sku: z
        .string()
        .trim()
        .max(40)
        .regex(/^[A-Z0-9][A-Z0-9-]{1,39}$/, "uppercase letters, numbers and hyphens"),
      slug,
      name: text(150).min(1),
      primary_category_id: z.string().trim().min(1).max(80),
      condition: z.enum(["new", "refurbished"]),
      risk_class: z.enum(["low", "medium", "high_voltage"]),
      sale_mode: z.enum(["checkout", "quote", "installation_only"]),
    })
    .refine((v) => !(v.risk_class === "high_voltage" && v.sale_mode === "checkout"), {
      message: "High-voltage products cannot be sold by checkout",
    }),
  service: z.strictObject({
    slug,
    local_slug: slug,
    name: text(100).min(1),
    summary: text(1000).min(20),
    vehicle_category_id: optText(80),
    hazard_class: z.enum(["standard", "high_voltage"]),
  }),
  coverage: z.strictObject({
    service_id: z.string().trim().min(1).max(80),
    city_id: z.string().trim().min(1).max(80),
    area_id: optText(80),
    mode: z.enum(["workshop", "pickup"]),
  }),
} as const;
export type CreatableKind = keyof typeof CREATE_SCHEMAS;

/** Create a DRAFT product/service, or an INACTIVE coverage row. Returns the new id. */
export async function createDraft(
  db: D1Database,
  actor: Actor | null,
  kind: CreatableKind,
  values: Record<string, string>,
  requestId: string,
) {
  const a = await authorize(db, actor, kind === "coverage" ? "coverage.edit" : "catalogue.edit");
  const parsed = CREATE_SCHEMAS[kind].safeParse(values);
  if (!parsed.success) throw new ValidationFailed(fieldErrors(parsed.error));
  const v = parsed.data as Record<string, string | null>;
  const id = crypto.randomUUID();
  const now = Date.now();
  let stmt: D1PreparedStatement;
  if (kind === "product") {
    const cat = await db
      .prepare("SELECT 1 FROM product_categories WHERE id = ?")
      .bind(v.primary_category_id)
      .first();
    if (!cat) throw new ValidationFailed({ primary_category_id: "unknown category" });
    stmt = db
      .prepare(
        "INSERT INTO products (id, slug, name, sku, primary_category_id, condition, risk_class, sale_mode, price_paise, currency, publish_status, is_demo, updated_at) VALUES (?,?,?,?,?,?,?,?,NULL,'INR','draft',0,?)",
      )
      .bind(
        id,
        v.slug,
        v.name,
        v.sku,
        v.primary_category_id,
        v.condition,
        v.risk_class,
        v.sale_mode,
        now,
      );
  } else if (kind === "service") {
    if (
      v.vehicle_category_id &&
      !(await db
        .prepare("SELECT 1 FROM vehicle_categories WHERE id = ?")
        .bind(v.vehicle_category_id)
        .first())
    ) {
      throw new ValidationFailed({ vehicle_category_id: "unknown category" });
    }
    stmt = db
      .prepare(
        "INSERT INTO services (id, slug, local_slug, name, summary, vehicle_category_id, hazard_class, publish_status, is_demo, updated_at) VALUES (?,?,?,?,?,?,?,'draft',0,?)",
      )
      .bind(
        id,
        v.slug,
        v.local_slug,
        v.name,
        v.summary,
        v.vehicle_category_id,
        v.hazard_class,
        now,
      );
  } else {
    const ok = await db
      .prepare(
        `SELECT 1 FROM services s, cities c WHERE s.id = ?1 AND c.id = ?2
           AND (?3 IS NULL OR EXISTS (SELECT 1 FROM service_areas a WHERE a.id = ?3 AND a.city_id = c.id))`,
      )
      .bind(v.service_id, v.city_id, v.area_id)
      .first();
    if (!ok)
      throw new ValidationFailed({ _form: "Unknown service, city, or an area outside that city" });
    stmt = db
      .prepare(
        "INSERT INTO service_coverage (id, service_id, city_id, area_id, area_scope, branch_id, mode, active, is_demo) VALUES (?,?,?,?,?,NULL,?,0,0)",
      )
      .bind(id, v.service_id, v.city_id, v.area_id, v.area_id ?? "", v.mode);
  }
  try {
    await db.batch([
      stmt,
      db
        .prepare(
          "INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, request_id, outcome, metadata, occurred_at) VALUES (?, ?, 'catalogue.created', ?, ?, ?, 'success', NULL, ?)",
        )
        .bind(crypto.randomUUID(), a.userId, kind, id, requestId, now),
    ]);
  } catch (err) {
    if (err instanceof Error && /UNIQUE/i.test(err.message))
      throw new ValidationFailed({ _form: "A record with this SKU, slug or scope already exists" });
    throw err;
  }
  return id;
}
