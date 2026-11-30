import { validSlug } from "./visibility";

export interface PubService {
  id: string;
  slug: string;
  name: string;
  summary: string;
  hazardClass: string;
  categorySlug: string | null;
  categoryName: string | null;
}

export async function listServices(db: D1Database, demo: 0 | 1) {
  return (
    await db
      .prepare(
        `SELECT s.id, s.slug, s.name, s.summary, s.hazard_class AS hazardClass, c.slug AS categorySlug, c.name AS categoryName FROM services s LEFT JOIN vehicle_categories c ON c.id = s.vehicle_category_id WHERE s.publish_status = 'published' AND (s.is_demo = 0 OR ?1 = 1) ORDER BY coalesce(c.sort_order, 99), s.name LIMIT 100`,
      )
      .bind(demo)
      .all<PubService>()
  ).results;
}

export async function getService(db: D1Database, slug: string | undefined, demo: 0 | 1) {
  if (!validSlug(slug)) return null;
  return db
    .prepare(
      `SELECT s.id, s.slug, s.name, s.summary, s.hazard_class AS hazardClass, c.slug AS categorySlug, c.name AS categoryName FROM services s LEFT JOIN vehicle_categories c ON c.id = s.vehicle_category_id WHERE s.slug = ?1 AND s.publish_status = 'published' AND (s.is_demo = 0 OR ?2 = 1)`,
    )
    .bind(slug, demo)
    .first<PubService>();
}

/** Published cities where this service has active coverage. */
export async function serviceLocations(db: D1Database, serviceId: string, demo: 0 | 1) {
  return (
    await db
      .prepare(
        `SELECT DISTINCT c.name AS cityName, c.slug AS citySlug, st.slug AS stateSlug, s.local_slug AS localSlug
           FROM service_coverage sc JOIN cities c ON c.id = sc.city_id JOIN states st ON st.id = c.state_id JOIN services s ON s.id = sc.service_id
          WHERE sc.service_id = ?1 AND sc.active = 1 AND (sc.is_demo = 0 OR ?2 = 1)
            AND c.publish_status = 'published' AND st.publish_status = 'published' AND ((c.is_demo = 0 AND st.is_demo = 0) OR ?2 = 1)
          ORDER BY c.name LIMIT 100`,
      )
      .bind(serviceId, demo)
      .all<{ cityName: string; citySlug: string; stateSlug: string; localSlug: string }>()
  ).results;
}
