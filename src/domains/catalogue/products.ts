import { effectiveFitment, type FitmentRow, type FitmentStatus } from "./fitment";
import { validSlug } from "./visibility";

export interface PubProductCategory {
  id: string;
  slug: string;
  name: string;
  section: "batteries" | "spare-parts";
}

export async function listProductCategories(
  db: D1Database,
  section: "batteries" | "spare-parts",
  demo: 0 | 1,
) {
  return (
    await db
      .prepare(
        `SELECT pc.id, pc.slug, pc.name, pc.section,
                (SELECT count(*) FROM products p WHERE p.primary_category_id = pc.id AND p.publish_status = 'published' AND (p.is_demo = 0 OR ?2 = 1)) AS productCount
           FROM product_categories pc WHERE pc.section = ?1 AND pc.publish_status = 'published' AND (pc.is_demo = 0 OR ?2 = 1) ORDER BY pc.name LIMIT 100`,
      )
      .bind(section, demo)
      .all<PubProductCategory & { productCount: number }>()
  ).results;
}

export async function getProductCategory(
  db: D1Database,
  section: "batteries" | "spare-parts",
  slug: string | undefined,
  demo: 0 | 1,
) {
  if (!validSlug(slug)) return null;
  return db
    .prepare(
      "SELECT id, slug, name, section FROM product_categories WHERE slug = ?1 AND section = ?2 AND publish_status = 'published' AND (is_demo = 0 OR ?3 = 1)",
    )
    .bind(slug, section, demo)
    .first<PubProductCategory>();
}

export interface PubProductCard {
  slug: string;
  name: string;
  sku: string;
  saleMode: string;
  riskClass: string;
  pricePaise: number | null;
  condition: string;
}

export async function listProducts(
  db: D1Database,
  categoryId: string,
  demo: 0 | 1,
  page = 1,
  pageSize = 24,
) {
  const p = Math.max(1, Math.min(page, 500));
  const { results } = await db
    .prepare(
      `SELECT slug, name, sku, sale_mode AS saleMode, risk_class AS riskClass, price_paise AS pricePaise, condition FROM products
        WHERE primary_category_id = ?1 AND publish_status = 'published' AND (is_demo = 0 OR ?2 = 1)
        ORDER BY name, id LIMIT ?3 OFFSET ?4`,
    )
    .bind(categoryId, demo, pageSize + 1, (p - 1) * pageSize)
    .all<PubProductCard>();
  return { items: results.slice(0, pageSize), hasNext: results.length > pageSize, page: p };
}

export interface PubProduct extends PubProductCard {
  id: string;
  oemPartNumber: string | null;
  manufacturer: string | null;
  summary: string | null;
  voltageMv: number | null;
  capacityMah: number | null;
  energyWh: number | null;
  chemistry: string | null;
  connector: string | null;
  updatedAt: number;
  category: PubProductCategory;
}

export async function getProduct(db: D1Database, slug: string | undefined, demo: 0 | 1) {
  if (!validSlug(slug)) return null;
  const row = await db
    .prepare(
      `SELECT p.id, p.slug, p.name, p.sku, p.sale_mode AS saleMode, p.risk_class AS riskClass, p.price_paise AS pricePaise, p.condition,
              p.oem_part_number AS oemPartNumber, p.manufacturer, p.summary, p.voltage_mv AS voltageMv, p.capacity_mah AS capacityMah,
              p.energy_wh AS energyWh, p.chemistry, p.connector, p.updated_at AS updatedAt,
              pc.id AS catId, pc.slug AS catSlug, pc.name AS catName, pc.section AS catSection
         FROM products p JOIN product_categories pc ON pc.id = p.primary_category_id
        WHERE p.slug = ?1 AND p.publish_status = 'published' AND (p.is_demo = 0 OR ?2 = 1) AND pc.publish_status = 'published'`,
    )
    .bind(slug, demo)
    .first<
      Omit<PubProduct, "category"> & {
        catId: string;
        catSlug: string;
        catName: string;
        catSection: "batteries" | "spare-parts";
      }
    >();
  if (!row) return null;
  const { catId, catSlug, catName, catSection, ...rest } = row;
  return {
    ...rest,
    category: { id: catId, slug: catSlug, name: catName, section: catSection },
  } as PubProduct;
}

export interface ProductFitment {
  vehicle: string;
  path: string;
  variant: string;
  fitment: FitmentStatus;
  restrictions: string | null;
}

/** Models the product is VERIFIED for (public); unverified links are not advertised. */
export async function productFitments(
  db: D1Database,
  productId: string,
  demo: 0 | 1,
  now = Date.now(),
): Promise<ProductFitment[]> {
  const { results } = await db
    .prepare(
      `SELECT b.name AS brandName, m.name AS modelName, v.name AS variantName, c.slug AS catSlug, b.slug AS brandSlug, m.slug AS modelSlug, v.slug AS variantSlug,
              pc.fitment_status, pc.decision, pc.source_id, pc.verified_by, pc.verified_at, pc.review_due_at, pc.restrictions
         FROM product_compatibility pc JOIN vehicle_variants v ON v.id = pc.variant_id JOIN vehicle_models m ON m.id = v.model_id
         JOIN vehicle_brands b ON b.id = m.brand_id JOIN vehicle_categories c ON c.id = m.category_id
        WHERE pc.product_id = ?1 AND (pc.is_demo = 0 OR ?2 = 1)
          AND v.publish_status = 'published' AND m.publish_status = 'published' AND b.publish_status = 'published'
          AND ((v.is_demo = 0 AND m.is_demo = 0 AND b.is_demo = 0) OR ?2 = 1)
        ORDER BY b.name, m.name, v.name LIMIT 200`,
    )
    .bind(productId, demo)
    .all<
      FitmentRow & {
        brandName: string;
        modelName: string;
        variantName: string;
        catSlug: string;
        brandSlug: string;
        modelSlug: string;
        variantSlug: string;
        restrictions: string | null;
      }
    >();
  return results
    .map((r) => ({
      vehicle: `${r.brandName} ${r.modelName}`,
      variant: r.variantName,
      path: `/vehicles/${r.catSlug}/${r.brandSlug}/${r.modelSlug}/${r.variantSlug}`,
      fitment: effectiveFitment(r, now),
      restrictions: r.restrictions,
    }))
    .filter((f) => f.fitment === "verified");
}

/** Battery sections are fitment-sensitive; chargers/parts may also be, by category. */
export function isFitmentSensitive(p: Pick<PubProduct, "category" | "riskClass">): boolean {
  return p.category.section === "batteries" || p.riskClass !== "low";
}
