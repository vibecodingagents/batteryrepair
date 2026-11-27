/**
 * Public location projections (docs 02, 05). Only `published` records are
 * returned; draft/review/archived are indistinguishable from missing (404).
 * Demo fixtures are only visible when explicitly allowed (local demo mode).
 */
export interface PublicState {
  name: string;
  slug: string;
  type: "state" | "ut";
}

export async function getPublishedState(
  db: D1Database,
  slug: string,
  opts: { includeDemo: boolean },
): Promise<PublicState | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 64) return null;
  return db
    .prepare(
      "SELECT name, slug, type FROM states WHERE slug = ? AND publish_status = 'published' AND (is_demo = 0 OR ? = 1)",
    )
    .bind(slug, opts.includeDemo ? 1 : 0)
    .first<PublicState>();
}

export async function listPublishedStates(
  db: D1Database,
  opts: { includeDemo: boolean },
): Promise<PublicState[]> {
  const res = await db
    .prepare(
      "SELECT name, slug, type FROM states WHERE publish_status = 'published' AND (is_demo = 0 OR ? = 1) ORDER BY name LIMIT 100",
    )
    .bind(opts.includeDemo ? 1 : 0)
    .all<PublicState>();
  return res.results;
}
