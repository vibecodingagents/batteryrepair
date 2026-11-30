import { validSlug } from "./visibility";

/**
 * Public location projections (docs 02, 61). Only published records; drafts
 * and unknown slugs are indistinguishable (404). Aliases resolve to the
 * canonical published record for a permanent redirect.
 */

export interface PubState {
  id: string;
  name: string;
  slug: string;
}
export interface PubCity {
  id: string;
  name: string;
  slug: string;
  stateSlug: string;
  stateName: string;
}
export interface PubArea {
  id: string;
  name: string;
  slug: string;
}

export async function getState(db: D1Database, slug: string | undefined, demo: 0 | 1) {
  if (!validSlug(slug)) return null;
  return db
    .prepare(
      "SELECT id, name, slug FROM states WHERE slug = ?1 AND publish_status = 'published' AND (is_demo = 0 OR ?2 = 1)",
    )
    .bind(slug, demo)
    .first<PubState>();
}

export async function listStates(db: D1Database, demo: 0 | 1) {
  return (
    await db
      .prepare(
        "SELECT id, name, slug FROM states WHERE publish_status = 'published' AND (is_demo = 0 OR ?1 = 1) ORDER BY name LIMIT 100",
      )
      .bind(demo)
      .all<PubState>()
  ).results;
}

export async function listCities(db: D1Database, stateId: string, demo: 0 | 1) {
  return (
    await db
      .prepare(
        "SELECT id, name, slug FROM cities WHERE state_id = ?1 AND publish_status = 'published' AND (is_demo = 0 OR ?2 = 1) ORDER BY name LIMIT 200",
      )
      .bind(stateId, demo)
      .all<{ id: string; name: string; slug: string }>()
  ).results;
}

export async function listAllCities(db: D1Database, demo: 0 | 1) {
  return (
    await db
      .prepare(
        `SELECT c.id, c.name, c.slug, s.slug AS stateSlug, s.name AS stateName FROM cities c JOIN states s ON s.id = c.state_id
          WHERE c.publish_status = 'published' AND s.publish_status = 'published' AND ((c.is_demo = 0 AND s.is_demo = 0) OR ?1 = 1)
          ORDER BY s.name, c.name LIMIT 500`,
      )
      .bind(demo)
      .all<PubCity>()
  ).results;
}

export type CityLookup =
  { kind: "found"; city: PubCity } | { kind: "alias"; canonicalSlug: string } | { kind: "missing" };

export async function getCity(
  db: D1Database,
  state: PubState,
  slug: string | undefined,
  demo: 0 | 1,
): Promise<CityLookup> {
  if (!validSlug(slug)) return { kind: "missing" };
  const city = await db
    .prepare(
      "SELECT id, name, slug FROM cities WHERE state_id = ?1 AND slug = ?2 AND publish_status = 'published' AND (is_demo = 0 OR ?3 = 1)",
    )
    .bind(state.id, slug, demo)
    .first<{ id: string; name: string; slug: string }>();
  if (city)
    return { kind: "found", city: { ...city, stateSlug: state.slug, stateName: state.name } };
  // Alias only when the canonical target exists and is published (doc 02).
  const alias = await db
    .prepare(
      `SELECT c.slug FROM location_aliases a JOIN cities c ON c.id = a.entity_id
        WHERE a.entity_type = 'city' AND a.parent_scope = ?1 AND a.alias_slug = ?2 AND a.active = 1
          AND c.publish_status = 'published' AND (c.is_demo = 0 OR ?3 = 1)`,
    )
    .bind(state.id, slug, demo)
    .first<{ slug: string }>();
  return alias ? { kind: "alias", canonicalSlug: alias.slug } : { kind: "missing" };
}

export async function listAreas(db: D1Database, cityId: string, demo: 0 | 1) {
  return (
    await db
      .prepare(
        "SELECT id, name, slug FROM service_areas WHERE city_id = ?1 AND publish_status = 'published' AND (is_demo = 0 OR ?2 = 1) ORDER BY name LIMIT 200",
      )
      .bind(cityId, demo)
      .all<PubArea>()
  ).results;
}

export async function getArea(
  db: D1Database,
  cityId: string,
  slug: string | undefined,
  demo: 0 | 1,
) {
  if (!validSlug(slug)) return null;
  return db
    .prepare(
      "SELECT id, name, slug FROM service_areas WHERE city_id = ?1 AND slug = ?2 AND publish_status = 'published' AND (is_demo = 0 OR ?3 = 1)",
    )
    .bind(cityId, slug, demo)
    .first<PubArea>();
}

export interface CityService {
  slug: string;
  localSlug: string;
  name: string;
  summary: string;
  modes: string;
}

/** Services with ACTIVE coverage in the city (optionally narrowed to an area). */
export async function servicesInCity(
  db: D1Database,
  cityId: string,
  demo: 0 | 1,
  areaId: string | null = null,
) {
  return (
    await db
      .prepare(
        `SELECT s.slug, s.local_slug AS localSlug, s.name, s.summary, group_concat(DISTINCT sc.mode) AS modes
           FROM service_coverage sc JOIN services s ON s.id = sc.service_id
          WHERE sc.city_id = ?1 AND sc.active = 1 AND (sc.is_demo = 0 OR ?2 = 1)
            AND s.publish_status = 'published' AND (s.is_demo = 0 OR ?2 = 1)
            AND (?3 IS NULL OR sc.area_id IS NULL OR sc.area_id = ?3)
          GROUP BY s.id ORDER BY s.name LIMIT 100`,
      )
      .bind(cityId, demo, areaId)
      .all<CityService>()
  ).results;
}

export async function getLocalService(
  db: D1Database,
  cityId: string,
  localSlug: string | undefined,
  demo: 0 | 1,
) {
  if (!validSlug(localSlug)) return null;
  const rows = await servicesInCity(db, cityId, demo);
  return rows.find((r) => r.localSlug === localSlug) ?? null;
}
