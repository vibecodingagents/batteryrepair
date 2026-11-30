import type { AstroGlobal } from "astro";
import { includeDemo } from "../../domains/catalogue/visibility";

export function demoOf(Astro: AstroGlobal): 0 | 1 {
  return includeDemo(Astro.locals.config);
}

/** Real 404 status (Astro renders src/pages/404.astro); never a soft 200. */
export function notFound(): Response {
  return new Response(null, { status: 404, statusText: "Not Found" });
}

/** Permanent redirect to a canonical, same-origin path. */
export function canonicalRedirect(Astro: AstroGlobal, path: string): Response {
  return Astro.redirect(path, 301);
}
