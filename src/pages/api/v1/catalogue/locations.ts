import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { includeDemo } from "../../../../domains/catalogue/visibility";

export const prerender = false;

/** Published states → cities → areas for intake forms. Public, read-only. */
export const GET: APIRoute = async ({ locals }) => {
  const demo = includeDemo(locals.config);
  const [states, cities, areas] = await env.DB.batch([
    env.DB.prepare(
      "SELECT id, slug, name FROM states WHERE publish_status = 'published' AND (is_demo = 0 OR ?1 = 1) ORDER BY name",
    ).bind(demo),
    env.DB.prepare(
      "SELECT c.id, c.state_id AS stateId, c.slug, c.name FROM cities c WHERE c.publish_status = 'published' AND (c.is_demo = 0 OR ?1 = 1) ORDER BY c.name",
    ).bind(demo),
    env.DB.prepare(
      "SELECT a.city_id AS cityId, a.slug, a.name FROM service_areas a WHERE a.publish_status = 'published' AND (a.is_demo = 0 OR ?1 = 1) ORDER BY a.name",
    ).bind(demo),
  ]);
  type S = { id: string; slug: string; name: string };
  type C = S & { stateId: string };
  type A = { cityId: string; slug: string; name: string };
  const body = ((states?.results ?? []) as S[]).map((s) => ({
    slug: s.slug,
    name: s.name,
    cities: ((cities?.results ?? []) as C[])
      .filter((c) => c.stateId === s.id)
      .map((c) => ({
        slug: c.slug,
        name: c.name,
        areas: ((areas?.results ?? []) as A[])
          .filter((a) => a.cityId === c.id)
          .map((a) => ({ slug: a.slug, name: a.name })),
      })),
  }));
  return new Response(JSON.stringify({ states: body }), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=60",
    },
  });
};
