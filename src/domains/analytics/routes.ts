/**
 * Route-to-page-group registry (doc 16). Every public route template must be
 * listed here with a page group, or explicitly excluded. Private roots are
 * always excluded from third-party analytics. Tests enforce coverage against
 * the files in src/pages.
 */
export type RouteTracking =
  | { kind: "tracked"; pageGroup: string }
  | { kind: "excluded"; reason: "private" | "auth" | "api" | "machine" | "error_page" };

export const ROUTE_REGISTRY: Record<string, RouteTracking> = {
  "/": { kind: "tracked", pageGroup: "home" },
  "/404": { kind: "excluded", reason: "error_page" },
  "/500": { kind: "excluded", reason: "error_page" },
  "/login": { kind: "excluded", reason: "auth" },
  "/mfa": { kind: "excluded", reason: "auth" },
  "/admin": { kind: "excluded", reason: "private" },
  "/my-account": { kind: "excluded", reason: "private" },
  "/api/auth/[...all]": { kind: "excluded", reason: "api" },
  "/api/v1/health": { kind: "excluded", reason: "api" },
  "/api/v1/files/[id]": { kind: "excluded", reason: "api" },
  "/api/v1/auth/capabilities": { kind: "excluded", reason: "api" },
  "/api/v1/admin/settings/authentication": { kind: "excluded", reason: "api" },
  "/api/v1/admin/settings/authentication/history": { kind: "excluded", reason: "api" },
  "/register": { kind: "excluded", reason: "auth" },
  "/verify": { kind: "excluded", reason: "auth" },
  "/forgot-password": { kind: "excluded", reason: "auth" },
  "/reset-password": { kind: "excluded", reason: "auth" },
  "/setup": { kind: "excluded", reason: "auth" },
  "/my-account/security": { kind: "excluded", reason: "private" },
  "/admin/settings/authentication": { kind: "excluded", reason: "private" },
  "/api/v1/setup/pending": { kind: "excluded", reason: "api" },
  "/api/v1/setup/owner": { kind: "excluded", reason: "api" },
  "/api/v1/setup/invites/[id]/accept": { kind: "excluded", reason: "api" },
  "/api/v1/admin/invites": { kind: "excluded", reason: "api" },
  "/api/v1/admin/invites/[id]/revoke": { kind: "excluded", reason: "api" },
  "/admin/capabilities": { kind: "excluded", reason: "private" },
  "/api/v1/admin/capabilities": { kind: "excluded", reason: "api" },
  "/admin/settings/monetization": { kind: "excluded", reason: "private" },
  "/api/v1/admin/monetization/settings": { kind: "excluded", reason: "api" },
  "/api/v1/admin/monetization/pause": { kind: "excluded", reason: "api" },
  "/api/v1/admin/monetization/resume": { kind: "excluded", reason: "api" },
  "/api/v1/admin/monetization/activate": { kind: "excluded", reason: "api" },
  "/api/v1/admin/monetization/history": { kind: "excluded", reason: "api" },
  "/api/v1/admin/monetization/readiness/check": { kind: "excluded", reason: "api" },
  "/api/v1/monetization/policy": { kind: "excluded", reason: "api" },
  "/robots.txt": { kind: "excluded", reason: "machine" },
};

/** Convert a src/pages file path into the Astro route template. */
export function pageFileToRoute(file: string): string {
  let route = file
    .replace(/^src\/pages/, "")
    .replace(/\.(astro|ts|tsx|md|mdx)$/, "")
    .replace(/\/index$/, "");
  if (route === "") route = "/";
  return route;
}

export function trackingFor(route: string): RouteTracking | undefined {
  return ROUTE_REGISTRY[route];
}
