import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { finderStep } from "../../../../domains/catalogue/finder";
import { includeDemo, validSlug } from "../../../../domains/catalogue/visibility";

export const prerender = false;

/** Public, read-only, published-only finder data. Invalid input → 400, never reflected. */
export const GET: APIRoute = async ({ url, locals }) => {
  const q: Record<string, string | null> = {};
  for (const key of ["category", "brand", "model", "variant"] as const) {
    const v = url.searchParams.get(key);
    if (v !== null && !validSlug(v))
      return new Response(JSON.stringify({ error: "invalid_request" }), {
        status: 400,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    q[key] = v;
  }
  const result = await finderStep(env.DB, q, includeDemo(locals.config));
  return new Response(JSON.stringify(result), {
    status: result.step === "not_found" ? 404 : 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=60",
    },
  });
};
