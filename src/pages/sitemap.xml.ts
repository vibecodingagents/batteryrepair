import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { includeDemo } from "../domains/catalogue/visibility";

export const prerender = false;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Generated from published DB state only (doc 12). Demo rows appear only
 * outside production (which is noindex/robots-disallowed anyway). Thin pages
 * (empty listings) are omitted, matching their noindex rule.
 */
export const GET: APIRoute = async ({ site, locals }) => {
  const demo = includeDemo(locals.config);
  const base = site!.origin;
  const paths: { loc: string; lastmod?: number }[] = [{ loc: "/" }];
  const q = (sql: string) => env.DB.prepare(sql).bind(demo);

  const [svc, cities, models, variants, products] = await env.DB.batch([
    q("SELECT slug FROM services WHERE publish_status = 'published' AND (is_demo = 0 OR ?1 = 1)"),
    q(`SELECT DISTINCT st.slug AS s, c.slug AS c, sv.local_slug AS l FROM service_coverage sc JOIN cities c ON c.id = sc.city_id JOIN states st ON st.id = c.state_id JOIN services sv ON sv.id = sc.service_id
        WHERE sc.active = 1 AND c.publish_status = 'published' AND st.publish_status = 'published' AND sv.publish_status = 'published'
          AND ((sc.is_demo = 0 AND c.is_demo = 0 AND st.is_demo = 0 AND sv.is_demo = 0) OR ?1 = 1)`),
    q(`SELECT c.slug AS c, b.slug AS b, m.slug AS m, m.updated_at AS u FROM vehicle_models m JOIN vehicle_brands b ON b.id = m.brand_id JOIN vehicle_categories c ON c.id = m.category_id
        WHERE m.publish_status = 'published' AND b.publish_status = 'published' AND c.publish_status = 'published' AND ((m.is_demo = 0 AND b.is_demo = 0) OR ?1 = 1)`),
    q(`SELECT c.slug AS c, b.slug AS b, m.slug AS m, v.slug AS v, v.updated_at AS u FROM vehicle_variants v JOIN vehicle_models m ON m.id = v.model_id JOIN vehicle_brands b ON b.id = m.brand_id JOIN vehicle_categories c ON c.id = m.category_id
        WHERE v.publish_status = 'published' AND m.publish_status = 'published' AND b.publish_status = 'published'
          AND (EXISTS (SELECT 1 FROM battery_specs bs WHERE bs.variant_id = v.id AND bs.verification_status = 'verified'))
          AND ((v.is_demo = 0 AND m.is_demo = 0 AND b.is_demo = 0) OR ?1 = 1)`),
    q(
      "SELECT slug, updated_at AS u FROM products WHERE publish_status = 'published' AND (is_demo = 0 OR ?1 = 1)",
    ),
  ]);
  if ((svc?.results.length ?? 0) > 0) paths.push({ loc: "/battery-repair" });
  for (const r of (svc?.results ?? []) as { slug: string }[])
    paths.push({ loc: `/battery-repair/${r.slug}` });
  const citySet = new Set<string>();
  for (const r of (cities?.results ?? []) as { s: string; c: string; l: string }[]) {
    citySet.add(`/${r.s}/${r.c}`);
    paths.push({ loc: `/${r.s}/${r.c}/${r.l}` });
  }
  for (const c of citySet) paths.push({ loc: c });
  for (const r of (models?.results ?? []) as { c: string; b: string; m: string; u: number }[])
    paths.push({ loc: `/vehicles/${r.c}/${r.b}/${r.m}`, lastmod: r.u });
  for (const r of (variants?.results ?? []) as {
    c: string;
    b: string;
    m: string;
    v: string;
    u: number;
  }[])
    paths.push({ loc: `/vehicles/${r.c}/${r.b}/${r.m}/${r.v}`, lastmod: r.u });
  for (const r of (products?.results ?? []) as { slug: string; u: number }[])
    paths.push({ loc: `/products/${r.slug}`, lastmod: r.u });

  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    paths
      .slice(0, 50000)
      .map(
        (p) =>
          `  <url><loc>${esc(base + p.loc)}</loc>${p.lastmod ? `<lastmod>${new Date(p.lastmod).toISOString().slice(0, 10)}</lastmod>` : ""}</url>`,
      )
      .join("\n") +
    "\n</urlset>\n";
  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
};
