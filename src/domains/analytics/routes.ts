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
  "/battery-repair": { kind: "tracked", pageGroup: "repair_hub" },
  "/battery-repair/[service]": { kind: "tracked", pageGroup: "repair_service" },
  "/locations": { kind: "tracked", pageGroup: "locations" },
  "/[state]": { kind: "tracked", pageGroup: "state" },
  "/[state]/[city]": { kind: "tracked", pageGroup: "city" },
  "/[state]/[city]/[service]": { kind: "tracked", pageGroup: "city_service" },
  "/[state]/[city]/areas/[area]": { kind: "tracked", pageGroup: "area" },
  "/vehicles": { kind: "tracked", pageGroup: "vehicle_category" },
  "/vehicles/[category]": { kind: "tracked", pageGroup: "vehicle_category" },
  "/vehicles/[category]/[brand]": { kind: "tracked", pageGroup: "vehicle_brand" },
  "/vehicles/[category]/[brand]/[model]": { kind: "tracked", pageGroup: "vehicle_model" },
  "/vehicles/[category]/[brand]/[model]/[variant]": {
    kind: "tracked",
    pageGroup: "vehicle_variant",
  },
  "/batteries": { kind: "tracked", pageGroup: "battery_listing" },
  "/batteries/[category]": { kind: "tracked", pageGroup: "battery_listing" },
  "/spare-parts": { kind: "tracked", pageGroup: "parts_listing" },
  "/spare-parts/[category]": { kind: "tracked", pageGroup: "parts_listing" },
  "/products/[slug]": { kind: "tracked", pageGroup: "product" },
  "/search": { kind: "tracked", pageGroup: "search" },
  "/book-repair": { kind: "tracked", pageGroup: "booking" },
  "/request-quote": { kind: "tracked", pageGroup: "quote" },
  "/fleet-services": { kind: "tracked", pageGroup: "fleet" },
  "/enquiry-received": { kind: "tracked", pageGroup: "booking" },
  "/api/v1/leads": { kind: "excluded", reason: "api" },
  "/api/v1/leads/[reference]": { kind: "excluded", reason: "api" },
  "/api/v1/catalogue/locations": { kind: "excluded", reason: "api" },
  "/about-us": { kind: "tracked", pageGroup: "content" },
  "/contact-us": { kind: "tracked", pageGroup: "content" },
  "/privacy-policy": { kind: "tracked", pageGroup: "legal" },
  "/terms-and-conditions": { kind: "tracked", pageGroup: "legal" },
  "/warranty": { kind: "tracked", pageGroup: "legal" },
  "/shipping-policy": { kind: "tracked", pageGroup: "legal" },
  "/return-policy": { kind: "tracked", pageGroup: "legal" },
  "/sitemap.xml": { kind: "excluded", reason: "machine" },
  "/find-my-battery": { kind: "tracked", pageGroup: "finder" },
  "/api/v1/catalogue/finder": { kind: "excluded", reason: "api" },
  "/admin/catalogue": { kind: "excluded", reason: "private" },
  "/admin/catalogue/fitment": { kind: "excluded", reason: "private" },
  "/admin/catalogue/import": { kind: "excluded", reason: "private" },
  "/admin/locations": { kind: "excluded", reason: "private" },
  "/api/v1/admin/catalogue/actions": { kind: "excluded", reason: "api" },
  "/api/v1/analytics/events": { kind: "excluded", reason: "api" },
  "/admin/catalogue/edit": { kind: "excluded", reason: "private" },
  "/admin/catalogue/new": { kind: "excluded", reason: "private" },
  "/admin/analytics": { kind: "excluded", reason: "private" },
  "/admin/analytics/overview": { kind: "excluded", reason: "private" },
  "/admin/leads": { kind: "excluded", reason: "private" },
  "/admin/notifications": { kind: "excluded", reason: "private" },
  "/admin/repairs": { kind: "excluded", reason: "private" },
  "/staff": { kind: "excluded", reason: "private" },
  "/staff/jobs": { kind: "excluded", reason: "private" },
  "/staff/jobs/[reference]": { kind: "excluded", reason: "private" },
  "/api/v1/staff/jobs/actions": { kind: "excluded", reason: "api" },
  "/api/v1/account/repairs/handover": { kind: "excluded", reason: "api" },
  "/my-account/repairs": { kind: "excluded", reason: "private" },
  "/my-account/repairs/[reference]": { kind: "excluded", reason: "private" },
  "/api/v1/account/repairs/decision": { kind: "excluded", reason: "api" },
  "/admin/repairs/[reference]": { kind: "excluded", reason: "private" },
  "/admin/repairs/assets": { kind: "excluded", reason: "private" },
  "/admin/repairs/assets/[tag]": { kind: "excluded", reason: "private" },
  "/api/v1/admin/repairs/actions": { kind: "excluded", reason: "api" },
  "/my-account/enquiries": { kind: "excluded", reason: "private" },
  "/admin/leads/[reference]": { kind: "excluded", reason: "private" },
  "/api/v1/admin/leads/actions": { kind: "excluded", reason: "api" },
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
