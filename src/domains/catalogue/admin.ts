import type { Permission } from "../../db/schema";
import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import type { Actor } from "../identity/actor";
import { decidePortalAccess } from "../identity/policy";
import { rebuildSearchIndex } from "./search";

/**
 * Admin catalogue and coverage management (docs 05, 06, 09, 13).
 * Every mutation: MFA-assured admin portal access + an explicit permission
 * grant, guarded conditional UPDATE (expected current state), audit row in
 * the same D1 batch. Publish gates run server-side.
 */
export class CatalogueAdminError extends Error {
  constructor(
    readonly code:
      "forbidden" | "invalid" | "not_found" | "transition_not_allowed" | "publish_gate" | "stale",
    readonly detail = "",
  ) {
    super(code);
    this.name = "CatalogueAdminError";
  }
}

export async function loadPermissions(db: D1Database, userId: string): Promise<Set<Permission>> {
  const { results } = await db
    .prepare("SELECT permission FROM user_permissions WHERE user_id = ? AND active = 1")
    .bind(userId)
    .all<{ permission: Permission }>();
  return new Set(results.map((r) => r.permission));
}

export async function authorize(
  db: D1Database,
  actor: Actor | null,
  permission: Permission,
): Promise<Actor> {
  if (!decidePortalAccess(actor, "admin").allow) throw new CatalogueAdminError("forbidden");
  if (!(await loadPermissions(db, actor!.userId)).has(permission))
    throw new CatalogueAdminError("forbidden");
  return actor!;
}

export const ENTITY_TABLE = {
  model: "vehicle_models",
  variant: "vehicle_variants",
  product: "products",
  service: "services",
  state: "states",
  city: "cities",
  area: "service_areas",
} as const;
export type Entity = keyof typeof ENTITY_TABLE;
export type Status = "draft" | "review" | "published" | "archived";

const ALLOWED: Record<Status, Status[]> = {
  draft: ["review"],
  review: ["published", "draft"],
  published: ["archived"],
  archived: ["draft"],
};

export const GATE_MESSAGES = [
  "Model needs a published brand and category and a summary of at least 20 characters.",
  "Publish the model first.",
  "Product needs a published category, a summary of at least 20 characters, and a price if sold by checkout.",
  "Service needs a summary.",
  "Publish the state first.",
  "Publish the city first.",
  "Verification needs an evidence source and a review date within 2 years.",
  "Unknown evidence source.",
] as const;

/** Server-side publish gates. Returns an error message or null. */
async function publishGate(db: D1Database, entity: Entity, id: string): Promise<string | null> {
  const one = (sql: string) => db.prepare(sql).bind(id).first<{ ok: number }>();
  switch (entity) {
    case "model":
      return (await one(
        `SELECT 1 AS ok FROM vehicle_models m JOIN vehicle_brands b ON b.id = m.brand_id JOIN vehicle_categories c ON c.id = m.category_id
          WHERE m.id = ? AND b.publish_status = 'published' AND c.publish_status = 'published' AND length(trim(coalesce(m.summary, ''))) >= 20`,
      ))
        ? null
        : "Model needs a published brand and category and a summary of at least 20 characters.";
    case "variant":
      return (await one(
        "SELECT 1 AS ok FROM vehicle_variants v JOIN vehicle_models m ON m.id = v.model_id WHERE v.id = ? AND m.publish_status = 'published'",
      ))
        ? null
        : "Publish the model first.";
    case "product":
      return (await one(
        `SELECT 1 AS ok FROM products p JOIN product_categories pc ON pc.id = p.primary_category_id
          WHERE p.id = ? AND pc.publish_status = 'published' AND length(trim(coalesce(p.summary, ''))) >= 20
            AND (p.sale_mode <> 'checkout' OR p.price_paise IS NOT NULL)`,
      ))
        ? null
        : "Product needs a published category, a summary of at least 20 characters, and a price if sold by checkout.";
    case "service":
      return (await one(
        "SELECT 1 AS ok FROM services WHERE id = ? AND length(trim(summary)) >= 20",
      ))
        ? null
        : "Service needs a summary.";
    case "state":
      return null;
    case "city":
      return (await one(
        "SELECT 1 AS ok FROM cities c JOIN states s ON s.id = c.state_id WHERE c.id = ? AND s.publish_status = 'published'",
      ))
        ? null
        : "Publish the state first.";
    case "area":
      return (await one(
        "SELECT 1 AS ok FROM service_areas a JOIN cities c ON c.id = a.city_id WHERE a.id = ? AND c.publish_status = 'published'",
      ))
        ? null
        : "Publish the city first.";
  }
}

function audit(
  db: D1Database,
  actorId: string,
  action: string,
  resourceType: string,
  resourceId: string,
  requestId: string,
  metadata: Record<string, unknown>,
) {
  return db
    .prepare(
      "INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, request_id, outcome, metadata, occurred_at) VALUES (?, ?, ?, ?, ?, ?, 'success', ?, ?)",
    )
    .bind(
      crypto.randomUUID(),
      actorId,
      action,
      resourceType,
      resourceId,
      requestId,
      JSON.stringify(metadata),
      Date.now(),
    );
}

const STATUS_SQL: Record<Entity, string> = {
  model:
    "UPDATE vehicle_models SET publish_status = ?1, updated_at = ?4 WHERE id = ?2 AND publish_status = ?3",
  variant:
    "UPDATE vehicle_variants SET publish_status = ?1, updated_at = ?4 WHERE id = ?2 AND publish_status = ?3",
  product:
    "UPDATE products SET publish_status = ?1, updated_at = ?4 WHERE id = ?2 AND publish_status = ?3",
  service:
    "UPDATE services SET publish_status = ?1, updated_at = ?4 WHERE id = ?2 AND publish_status = ?3",
  state:
    "UPDATE states SET publish_status = ?1, updated_at = ?4 WHERE id = ?2 AND publish_status = ?3",
  city: "UPDATE cities SET publish_status = ?1, updated_at = ?4 WHERE id = ?2 AND publish_status = ?3",
  area: "UPDATE service_areas SET publish_status = ?1, updated_at = ?4 WHERE id = ?2 AND publish_status = ?3",
};
const CURRENT_SQL: Record<Entity, string> = {
  model: "SELECT publish_status AS s FROM vehicle_models WHERE id = ?",
  variant: "SELECT publish_status AS s FROM vehicle_variants WHERE id = ?",
  product: "SELECT publish_status AS s FROM products WHERE id = ?",
  service: "SELECT publish_status AS s FROM services WHERE id = ?",
  state: "SELECT publish_status AS s FROM states WHERE id = ?",
  city: "SELECT publish_status AS s FROM cities WHERE id = ?",
  area: "SELECT publish_status AS s FROM service_areas WHERE id = ?",
};

export async function transitionStatus(
  db: D1Database,
  actor: Actor | null,
  input: { entity: Entity; id: string; to: Status },
  requestId: string,
) {
  const isLocation = input.entity === "state" || input.entity === "city" || input.entity === "area";
  const a = await authorize(
    db,
    actor,
    input.to === "published"
      ? "catalogue.publish"
      : isLocation
        ? "coverage.edit"
        : "catalogue.edit",
  );
  if (isLocation) await authorize(db, actor, "coverage.edit");
  const current = await db.prepare(CURRENT_SQL[input.entity]).bind(input.id).first<{ s: Status }>();
  if (!current) throw new CatalogueAdminError("not_found");
  if (!ALLOWED[current.s].includes(input.to))
    throw new CatalogueAdminError("transition_not_allowed", `${current.s} → ${input.to}`);
  if (input.to === "published") {
    const gate = await publishGate(db, input.entity, input.id);
    if (gate) throw new CatalogueAdminError("publish_gate", gate);
  }
  try {
    await new GuardedBatch(db)
      .guarded(db.prepare(STATUS_SQL[input.entity]).bind(input.to, input.id, current.s, Date.now()))
      .add(
        audit(db, a.userId, "catalogue.status_changed", input.entity, input.id, requestId, {
          from: current.s,
          to: input.to,
        }),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new CatalogueAdminError("stale");
    throw err;
  }
  if (current.s === "published" || input.to === "published") await rebuildSearchIndex(db);
}

export const MAX_REVIEW_DAYS = 730;

/** Fitment review (doc 06): only fitment.review; verify needs a source and a future review date. */
export async function reviewFitment(
  db: D1Database,
  actor: Actor | null,
  input: {
    id: string;
    decision: "verify" | "reject" | "withdraw";
    sourceId?: string;
    reviewDueDays?: number;
    restrictions?: string;
  },
  requestId: string,
) {
  const a = await authorize(db, actor, "fitment.review");
  const now = Date.now();
  let stmt: D1PreparedStatement;
  if (input.decision === "verify") {
    if (
      !input.sourceId ||
      !input.reviewDueDays ||
      input.reviewDueDays < 1 ||
      input.reviewDueDays > MAX_REVIEW_DAYS
    ) {
      throw new CatalogueAdminError(
        "invalid",
        "Verification needs an evidence source and a review date within 2 years.",
      );
    }
    const src = await db
      .prepare("SELECT 1 FROM data_sources WHERE id = ?")
      .bind(input.sourceId)
      .first();
    if (!src) throw new CatalogueAdminError("invalid", "Unknown evidence source.");
    stmt = db
      .prepare(
        `UPDATE product_compatibility SET fitment_status = 'verified', decision = 'current', source_id = ?1, verified_by = ?2, verified_at = ?3,
                review_due_at = ?4, restrictions = ?5 WHERE id = ?6`,
      )
      .bind(
        input.sourceId,
        a.userId,
        now,
        now + input.reviewDueDays * 86400000,
        input.restrictions?.trim().slice(0, 300) || null,
        input.id,
      );
  } else if (input.decision === "reject") {
    stmt = db
      .prepare(
        "UPDATE product_compatibility SET fitment_status = 'rejected', decision = 'current', verified_by = NULL, verified_at = NULL, review_due_at = NULL WHERE id = ?1",
      )
      .bind(input.id);
  } else {
    stmt = db
      .prepare(
        "UPDATE product_compatibility SET decision = 'withdrawn' WHERE id = ?1 AND decision = 'current'",
      )
      .bind(input.id);
  }
  try {
    await new GuardedBatch(db)
      .guarded(stmt)
      .add(
        audit(
          db,
          a.userId,
          `fitment.${input.decision}`,
          "product_compatibility",
          input.id,
          requestId,
          {},
        ),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new CatalogueAdminError("not_found");
    throw err;
  }
}

export async function setCoverageActive(
  db: D1Database,
  actor: Actor | null,
  input: { id: string; active: boolean },
  requestId: string,
) {
  const a = await authorize(db, actor, "coverage.edit");
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare("UPDATE service_coverage SET active = ?1 WHERE id = ?2 AND active <> ?1")
          .bind(input.active ? 1 : 0, input.id),
      )
      .add(
        audit(
          db,
          a.userId,
          input.active ? "coverage.activated" : "coverage.deactivated",
          "service_coverage",
          input.id,
          requestId,
          {},
        ),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new CatalogueAdminError("stale");
    throw err;
  }
}

// ---- Admin read models ------------------------------------------------------
export async function adminCatalogue(db: D1Database) {
  const [models, variants, products, services] = await db.batch([
    db.prepare(
      "SELECT m.id, b.name || ' ' || m.name AS name, c.name AS category, m.publish_status AS status, m.is_demo AS demo FROM vehicle_models m JOIN vehicle_brands b ON b.id = m.brand_id JOIN vehicle_categories c ON c.id = m.category_id ORDER BY c.sort_order, b.name, m.name LIMIT 500",
    ),
    db.prepare(
      "SELECT v.id, b.name || ' ' || m.name || ' ' || v.name AS name, v.publish_status AS status, v.is_demo AS demo FROM vehicle_variants v JOIN vehicle_models m ON m.id = v.model_id JOIN vehicle_brands b ON b.id = m.brand_id ORDER BY b.name, m.name, v.name LIMIT 500",
    ),
    db.prepare(
      "SELECT id, name, sku, sale_mode AS saleMode, risk_class AS risk, publish_status AS status, is_demo AS demo FROM products ORDER BY name LIMIT 500",
    ),
    db.prepare(
      "SELECT id, name, publish_status AS status, is_demo AS demo FROM services ORDER BY name LIMIT 200",
    ),
  ]);
  type Row = { id: string; name: string; status: Status; demo: number };
  return {
    models: (models?.results ?? []) as Row[],
    variants: (variants?.results ?? []) as Row[],
    products: (products?.results ?? []) as (Row & {
      sku: string;
      saleMode: string;
      risk: string;
    })[],
    services: (services?.results ?? []) as Row[],
  };
}

export async function fitmentQueue(db: D1Database, now = Date.now()) {
  const { results } = await db
    .prepare(
      `SELECT pc.id, p.name AS product, p.sku, b.name || ' ' || m.name || ' ' || v.name AS vehicle, pc.fitment_status AS status, pc.decision,
              pc.review_due_at AS reviewDueAt,
              CASE WHEN pc.fitment_status = 'verified' AND pc.decision = 'current' AND pc.review_due_at <= ?1 THEN 'overdue'
                   WHEN pc.fitment_status = 'verified' AND pc.decision = 'current' AND pc.review_due_at <= ?1 + 30 * 86400000 THEN 'due_soon'
                   WHEN pc.decision <> 'current' THEN 'withdrawn'
                   WHEN pc.fitment_status IN ('pending','unknown') THEN 'needs_review'
                   ELSE 'ok' END AS queue
         FROM product_compatibility pc JOIN products p ON p.id = pc.product_id JOIN vehicle_variants v ON v.id = pc.variant_id
         JOIN vehicle_models m ON m.id = v.model_id JOIN vehicle_brands b ON b.id = m.brand_id
        ORDER BY CASE queue WHEN 'overdue' THEN 0 WHEN 'withdrawn' THEN 1 WHEN 'needs_review' THEN 2 WHEN 'due_soon' THEN 3 ELSE 4 END, p.name LIMIT 500`,
    )
    .bind(now)
    .all<{
      id: string;
      product: string;
      sku: string;
      vehicle: string;
      status: string;
      decision: string;
      reviewDueAt: number | null;
      queue: string;
    }>();
  return results;
}

export async function adminLocations(db: D1Database) {
  const [states, cities, areas, coverage, sources] = await db.batch([
    db.prepare(
      "SELECT id, name, publish_status AS status, is_demo AS demo FROM states ORDER BY name LIMIT 100",
    ),
    db.prepare(
      "SELECT c.id, c.name, s.name AS stateName, c.publish_status AS status, c.is_demo AS demo FROM cities c JOIN states s ON s.id = c.state_id ORDER BY s.name, c.name LIMIT 500",
    ),
    db.prepare(
      "SELECT a.id, a.name, c.name AS cityName, a.publish_status AS status, a.is_demo AS demo FROM service_areas a JOIN cities c ON c.id = a.city_id ORDER BY c.name, a.name LIMIT 500",
    ),
    db.prepare(
      "SELECT sc.id, s.name AS service, c.name AS city, coalesce(a.name, 'Whole city') AS area, sc.mode, sc.active, sc.is_demo AS demo FROM service_coverage sc JOIN services s ON s.id = sc.service_id JOIN cities c ON c.id = sc.city_id LEFT JOIN service_areas a ON a.id = sc.area_id ORDER BY c.name, s.name LIMIT 500",
    ),
    db.prepare(
      "SELECT id, reference, source_type AS type FROM data_sources ORDER BY retrieved_at DESC LIMIT 200",
    ),
  ]);
  type Row = { id: string; name: string; status: Status; demo: number };
  return {
    states: (states?.results ?? []) as Row[],
    cities: (cities?.results ?? []) as (Row & { stateName: string })[],
    areas: (areas?.results ?? []) as (Row & { cityName: string })[],
    coverage: (coverage?.results ?? []) as {
      id: string;
      service: string;
      city: string;
      area: string;
      mode: string;
      active: number;
      demo: number;
    }[],
    sources: (sources?.results ?? []) as { id: string; reference: string; type: string }[],
  };
}
