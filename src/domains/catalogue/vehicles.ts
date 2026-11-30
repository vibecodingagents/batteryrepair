import { effectiveFitment, type FitmentRow, type FitmentStatus } from "./fitment";
import { validSlug } from "./visibility";

export interface PubCategory {
  id: string;
  slug: string;
  name: string;
  serviceSlug: string;
  modelCount: number;
}

export async function listCategories(db: D1Database, demo: 0 | 1) {
  return (
    await db
      .prepare(
        `SELECT c.id, c.slug, c.name, c.service_slug AS serviceSlug,
                (SELECT count(*) FROM vehicle_models m JOIN vehicle_brands b ON b.id = m.brand_id WHERE m.category_id = c.id AND m.publish_status = 'published' AND (m.is_demo = 0 OR ?1 = 1) AND b.publish_status = 'published' AND (b.is_demo = 0 OR ?1 = 1)) AS modelCount
           FROM vehicle_categories c WHERE c.publish_status = 'published' AND (c.is_demo = 0 OR ?1 = 1) ORDER BY c.sort_order LIMIT 50`,
      )
      .bind(demo)
      .all<PubCategory>()
  ).results;
}

export async function getCategory(db: D1Database, slug: string | undefined, demo: 0 | 1) {
  if (!validSlug(slug)) return null;
  return db
    .prepare(
      `SELECT c.id, c.slug, c.name, c.service_slug AS serviceSlug, 0 AS modelCount FROM vehicle_categories c WHERE c.slug = ?1 AND c.publish_status = 'published' AND (c.is_demo = 0 OR ?2 = 1)`,
    )
    .bind(slug, demo)
    .first<PubCategory>();
}

export async function listBrands(db: D1Database, categoryId: string, demo: 0 | 1) {
  return (
    await db
      .prepare(
        `SELECT b.id, b.slug, b.name, count(m.id) AS modelCount FROM vehicle_brands b JOIN vehicle_models m ON m.brand_id = b.id
          WHERE m.category_id = ?1 AND b.publish_status = 'published' AND (b.is_demo = 0 OR ?2 = 1) AND m.publish_status = 'published' AND (m.is_demo = 0 OR ?2 = 1) GROUP BY b.id ORDER BY b.name LIMIT 200`,
      )
      .bind(categoryId, demo)
      .all<{ id: string; slug: string; name: string; modelCount: number }>()
  ).results;
}

export async function getBrand(
  db: D1Database,
  categoryId: string,
  slug: string | undefined,
  demo: 0 | 1,
) {
  if (!validSlug(slug)) return null;
  return db
    .prepare(
      `SELECT b.id, b.slug, b.name FROM vehicle_brands b WHERE b.slug = ?1 AND b.publish_status = 'published' AND (b.is_demo = 0 OR ?3 = 1)
          AND EXISTS (SELECT 1 FROM vehicle_models m WHERE m.brand_id = b.id AND m.category_id = ?2 AND m.publish_status = 'published' AND (m.is_demo = 0 OR ?3 = 1))`,
    )
    .bind(slug, categoryId, demo)
    .first<{ id: string; slug: string; name: string }>();
}

export interface PubModel {
  id: string;
  slug: string;
  name: string;
  lifecycleStatus: string;
  summary: string | null;
  updatedAt: number;
}

export async function listModels(db: D1Database, categoryId: string, brandId: string, demo: 0 | 1) {
  return (
    await db
      .prepare(
        `SELECT m.id, m.slug, m.name, m.lifecycle_status AS lifecycleStatus, m.summary, m.updated_at AS updatedAt FROM vehicle_models m WHERE m.category_id = ?1 AND m.brand_id = ?2 AND m.publish_status = 'published' AND (m.is_demo = 0 OR ?3 = 1) ORDER BY m.name LIMIT 500`,
      )
      .bind(categoryId, brandId, demo)
      .all<PubModel>()
  ).results;
}

export async function getModel(
  db: D1Database,
  categoryId: string,
  brandId: string,
  slug: string | undefined,
  demo: 0 | 1,
) {
  if (!validSlug(slug)) return null;
  return db
    .prepare(
      `SELECT m.id, m.slug, m.name, m.lifecycle_status AS lifecycleStatus, m.summary, m.updated_at AS updatedAt FROM vehicle_models m WHERE m.category_id = ?1 AND m.brand_id = ?2 AND m.slug = ?3 AND m.publish_status = 'published' AND (m.is_demo = 0 OR ?4 = 1)`,
    )
    .bind(categoryId, brandId, slug, demo)
    .first<PubModel>();
}

export interface PubVariant {
  id: string;
  slug: string;
  name: string;
  yearFrom: number | null;
  yearTo: number | null;
}

export async function listVariants(db: D1Database, modelId: string, demo: 0 | 1) {
  return (
    await db
      .prepare(
        `SELECT v.id, v.slug, v.name, v.year_from AS yearFrom, v.year_to AS yearTo FROM vehicle_variants v WHERE v.model_id = ?1 AND v.publish_status = 'published' AND (v.is_demo = 0 OR ?2 = 1) ORDER BY v.name LIMIT 200`,
      )
      .bind(modelId, demo)
      .all<PubVariant>()
  ).results;
}

export async function getVariant(
  db: D1Database,
  modelId: string,
  slug: string | undefined,
  demo: 0 | 1,
) {
  if (!validSlug(slug)) return null;
  return db
    .prepare(
      `SELECT v.id, v.slug, v.name, v.year_from AS yearFrom, v.year_to AS yearTo FROM vehicle_variants v WHERE v.model_id = ?1 AND v.slug = ?2 AND v.publish_status = 'published' AND (v.is_demo = 0 OR ?3 = 1)`,
    )
    .bind(modelId, slug, demo)
    .first<PubVariant>();
}

export interface PublicSpec {
  packRole: string;
  /** Values are shown only when verified and current; otherwise null (unknown). */
  voltageMv: number | null;
  capacityMah: number | null;
  energyWh: number | null;
  chemistry: string | null;
  verified: boolean;
  verifiedAt: number | null;
  attribution: string | null;
}

export async function variantSpecs(
  db: D1Database,
  variantId: string,
  demo: 0 | 1,
  now = Date.now(),
): Promise<PublicSpec[]> {
  const { results } = await db
    .prepare(
      `SELECT bs.pack_role, bs.voltage_mv, bs.capacity_mah, bs.energy_wh, bs.chemistry, bs.verification_status, bs.verified_at, bs.review_due_at, ds.public_attribution
         FROM battery_specs bs LEFT JOIN data_sources ds ON ds.id = bs.source_id
        WHERE bs.variant_id = ?1 AND (bs.is_demo = 0 OR ?2 = 1) ORDER BY bs.pack_role LIMIT 20`,
    )
    .bind(variantId, demo)
    .all<{
      pack_role: string;
      voltage_mv: number | null;
      capacity_mah: number | null;
      energy_wh: number | null;
      chemistry: string | null;
      verification_status: string;
      verified_at: number | null;
      review_due_at: number | null;
      public_attribution: string | null;
    }>();
  return results.map((r) => {
    const verified =
      r.verification_status === "verified" && r.review_due_at !== null && r.review_due_at > now;
    return {
      packRole: r.pack_role,
      voltageMv: verified ? r.voltage_mv : null,
      capacityMah: verified ? r.capacity_mah : null,
      energyWh: verified ? r.energy_wh : null,
      chemistry: verified ? r.chemistry : null,
      verified,
      verifiedAt: verified ? r.verified_at : null,
      attribution: verified ? r.public_attribution : null,
    };
  });
}

export interface VariantProduct {
  slug: string;
  name: string;
  sku: string;
  fitment: FitmentStatus;
  restrictions: string | null;
  verifiedAt: number | null;
}

/** Products linked to a variant with their EFFECTIVE fitment; rejected excluded from recommendations. */
export async function variantProducts(
  db: D1Database,
  variantId: string,
  demo: 0 | 1,
  now = Date.now(),
): Promise<VariantProduct[]> {
  const { results } = await db
    .prepare(
      `SELECT p.slug, p.name, p.sku, pc.fitment_status, pc.decision, pc.source_id, pc.verified_by, pc.verified_at, pc.review_due_at, pc.restrictions
         FROM product_compatibility pc JOIN products p ON p.id = pc.product_id
        WHERE pc.variant_id = ?1 AND p.publish_status = 'published' AND (p.is_demo = 0 OR ?2 = 1) AND (pc.is_demo = 0 OR ?2 = 1)
        ORDER BY p.name LIMIT 100`,
    )
    .bind(variantId, demo)
    .all<FitmentRow & { slug: string; name: string; sku: string; restrictions: string | null }>();
  return results
    .map((r) => {
      const fitment = effectiveFitment(r, now);
      return {
        slug: r.slug,
        name: r.name,
        sku: r.sku,
        fitment,
        restrictions: fitment === "verified" ? r.restrictions : null,
        verifiedAt: fitment === "verified" ? r.verified_at : null,
      };
    })
    .filter((p) => p.fitment !== "rejected");
}
