/**
 * Public catalogue search (docs 07, 25). Exact SKU / OEM part number first,
 * then FTS5 over the published-only projection. User input never reaches
 * MATCH syntax: tokens are reduced to [a-z0-9] and each is quoted, so FTS
 * operators cannot be injected. A hit is never evidence of compatibility.
 */
export interface SearchHit {
  kind: "model" | "product" | "service";
  title: string;
  path: string;
  exact: boolean;
}

export function normalizeQuery(raw: string | null | undefined): string {
  return (raw ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80);
}

export function ftsTokens(q: string): string[] {
  return q
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .slice(0, 6);
}

export function ftsExpression(tokens: string[]): string | null {
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t}"*`).join(" AND ");
}

export async function searchCatalogue(
  db: D1Database,
  rawQuery: string,
  demo: 0 | 1,
  limit = 20,
): Promise<SearchHit[]> {
  const q = normalizeQuery(rawQuery);
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  const seen = new Set<string>();

  const exact = await db
    .prepare(
      `SELECT slug, name FROM products
        WHERE (lower(sku) = ?1 OR lower(oem_part_number) = ?1) AND publish_status = 'published' AND (is_demo = 0 OR ?2 = 1) LIMIT 5`,
    )
    .bind(q.replace(/\s+/g, ""), demo)
    .all<{ slug: string; name: string }>();
  for (const r of exact.results) {
    seen.add(`product:${r.slug}`);
    hits.push({ kind: "product", title: r.name, path: `/products/${r.slug}`, exact: true });
  }

  const expr = ftsExpression(ftsTokens(q));
  if (!expr) return hits;
  const { results } = await db
    .prepare(
      `SELECT f.kind, f.ref_id, f.title,
              CASE f.kind
                WHEN 'product' THEN (SELECT '/products/' || p.slug FROM products p WHERE p.id = f.ref_id AND p.publish_status = 'published')
                WHEN 'service' THEN (SELECT '/battery-repair/' || s.slug FROM services s WHERE s.id = f.ref_id AND s.publish_status = 'published')
                WHEN 'model' THEN (SELECT '/vehicles/' || c.slug || '/' || b.slug || '/' || m.slug FROM vehicle_models m
                                    JOIN vehicle_brands b ON b.id = m.brand_id JOIN vehicle_categories c ON c.id = m.category_id
                                   WHERE m.id = f.ref_id AND m.publish_status = 'published')
              END AS path
         FROM catalogue_search f
        WHERE catalogue_search MATCH ?1 AND (f.is_demo = 0 OR ?2 = 1)
        ORDER BY rank LIMIT ?3`,
    )
    .bind(expr, demo, Math.min(Math.max(limit, 1), 50))
    .all<{ kind: SearchHit["kind"]; ref_id: string; title: string; path: string | null }>();
  for (const r of results) {
    // Path is re-resolved against live published state; stale index rows are dropped.
    if (!r.path) continue;
    const key = `${r.kind}:${r.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ kind: r.kind, title: r.title, path: r.path, exact: false });
  }
  return hits.slice(0, limit);
}

/** Rebuild the derived index from published records (same SQL as seeds/catalogue-search.sql). */
export const REBUILD_SEARCH_SQL = [
  "DELETE FROM catalogue_search",
  `INSERT INTO catalogue_search (kind, ref_id, is_demo, title, keywords)
SELECT 'model', m.id, m.is_demo, b.name || ' ' || m.name,
       c.name || ' ' || coalesce((SELECT group_concat(alias_normalized, ' ') FROM search_aliases a WHERE a.entity_type = 'model' AND a.entity_id = m.id), '')
  FROM vehicle_models m JOIN vehicle_brands b ON b.id = m.brand_id JOIN vehicle_categories c ON c.id = m.category_id
 WHERE m.publish_status = 'published' AND b.publish_status = 'published' AND c.publish_status = 'published'`,
  `INSERT INTO catalogue_search (kind, ref_id, is_demo, title, keywords)
SELECT 'product', p.id, p.is_demo, p.name,
       p.sku || ' ' || coalesce(p.oem_part_number, '') || ' ' || pc.name || ' ' || coalesce((SELECT group_concat(alias_normalized, ' ') FROM search_aliases a WHERE a.entity_type = 'product' AND a.entity_id = p.id), '')
  FROM products p JOIN product_categories pc ON pc.id = p.primary_category_id
 WHERE p.publish_status = 'published' AND pc.publish_status = 'published'`,
  `INSERT INTO catalogue_search (kind, ref_id, is_demo, title, keywords)
SELECT 'service', s.id, s.is_demo, s.name, s.summary
  FROM services s WHERE s.publish_status = 'published'`,
];

export async function rebuildSearchIndex(db: D1Database): Promise<void> {
  // One batch: the index is never observed half-rebuilt.
  await db.batch(REBUILD_SEARCH_SQL.map((s) => db.prepare(s)));
}
