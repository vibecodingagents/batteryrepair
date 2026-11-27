import type { APIRoute } from "astro";

export const prerender = false;

export const GET: APIRoute = ({ locals }) => {
  const lines = locals.config.indexable
    ? [
        "User-agent: *",
        "Disallow: /admin",
        "Disallow: /staff",
        "Disallow: /vendor",
        "Disallow: /my-account",
        "Disallow: /api",
        "",
      ]
    : ["User-agent: *", "Disallow: /", ""];
  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
};
