import {
  getBrand,
  getCategory,
  getModel,
  getVariant,
  listBrands,
  listCategories,
  listModels,
  listVariants,
  variantProducts,
} from "./vehicles";

/**
 * Finder steps (doc 07): category → brand → model → year → variant → need.
 * Each response lists only published options for the next step. "Not sure"
 * is always allowed and leads to verification, never to a guessed default.
 */
export interface FinderOption {
  slug: string;
  label: string;
  hint?: string;
}
export type FinderStep =
  | { step: "category"; options: FinderOption[] }
  | { step: "brand"; options: FinderOption[] }
  | { step: "model"; options: FinderOption[] }
  | {
      step: "variant";
      options: (FinderOption & { yearFrom: number | null; yearTo: number | null })[];
      years: number[];
    }
  | {
      step: "result";
      vehicle: string;
      variantPath: string;
      products: { name: string; path: string; fitment: string; restrictions: string | null }[];
    }
  | { step: "not_found" };

export async function finderStep(
  db: D1Database,
  q: {
    category?: string | null;
    brand?: string | null;
    model?: string | null;
    variant?: string | null;
  },
  demo: 0 | 1,
): Promise<FinderStep> {
  if (!q.category) {
    const cats = await listCategories(db, demo);
    return {
      step: "category",
      options: cats.filter((c) => c.modelCount > 0).map((c) => ({ slug: c.slug, label: c.name })),
    };
  }
  const category = await getCategory(db, q.category, demo);
  if (!category) return { step: "not_found" };
  if (!q.brand) {
    const brands = await listBrands(db, category.id, demo);
    return { step: "brand", options: brands.map((b) => ({ slug: b.slug, label: b.name })) };
  }
  const brand = await getBrand(db, category.id, q.brand, demo);
  if (!brand) return { step: "not_found" };
  if (!q.model) {
    const models = await listModels(db, category.id, brand.id, demo);
    return {
      step: "model",
      options: models.map((m) => ({
        slug: m.slug,
        label: m.name,
        ...(m.lifecycleStatus === "discontinued" ? { hint: "Discontinued" } : {}),
      })),
    };
  }
  const model = await getModel(db, category.id, brand.id, q.model, demo);
  if (!model) return { step: "not_found" };
  const base = `/vehicles/${category.slug}/${brand.slug}/${model.slug}`;
  if (!q.variant) {
    const variants = await listVariants(db, model.id, demo);
    const years = new Set<number>();
    for (const v of variants) {
      if (v.yearFrom === null) continue;
      const to = v.yearTo ?? new Date().getFullYear();
      for (let y = v.yearFrom; y <= to && y - v.yearFrom < 40; y++) years.add(y);
    }
    return {
      step: "variant",
      options: variants.map((v) => ({
        slug: v.slug,
        label: v.name,
        yearFrom: v.yearFrom,
        yearTo: v.yearTo,
      })),
      years: [...years].sort((a, b) => b - a),
    };
  }
  const variant = await getVariant(db, model.id, q.variant, demo);
  if (!variant) return { step: "not_found" };
  const products = await variantProducts(db, variant.id, demo);
  return {
    step: "result",
    vehicle: `${brand.name} ${model.name} ${variant.name}`,
    variantPath: `${base}/${variant.slug}`,
    products: products.map((p) => ({
      name: p.name,
      path: `/products/${p.slug}`,
      fitment: p.fitment,
      restrictions: p.restrictions,
    })),
  };
}
