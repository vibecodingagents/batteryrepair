import type { PageKind } from "./policy";

/**
 * Trusted route-template → page-kind registry (doc 53). Every page/endpoint in
 * src/pages must be listed (enforced by a unit test). Unknown routes are
 * treated as denied. Eligibility of a kind is still not enough: content must
 * be approved for its current revision.
 */
export const ROUTE_PAGE_KINDS: Record<string, PageKind> = {
  "/": "home",
  "/404": "error",
  "/500": "error",
  "/login": "auth",
  "/register": "auth",
  "/verify": "auth",
  "/forgot-password": "auth",
  "/reset-password": "auth",
  "/mfa": "auth",
  "/setup": "auth",
  "/admin": "private_portal",
  "/admin/capabilities": "private_portal",
  "/admin/settings/authentication": "private_portal",
  "/admin/settings/monetization": "private_portal",
  "/my-account": "private_portal",
  "/my-account/security": "private_portal",
  "/battery-repair": "service",
  "/battery-repair/[service]": "service",
  "/locations": "location",
  "/[state]": "location",
  "/[state]/[city]": "location",
  "/[state]/[city]/[service]": "location",
  "/[state]/[city]/areas/[area]": "location",
  "/vehicles": "catalogue",
  "/vehicles/[category]": "catalogue",
  "/vehicles/[category]/[brand]": "catalogue",
  "/vehicles/[category]/[brand]/[model]": "catalogue",
  "/vehicles/[category]/[brand]/[model]/[variant]": "catalogue",
  "/batteries": "catalogue",
  "/batteries/[category]": "catalogue",
  "/spare-parts": "catalogue",
  "/spare-parts/[category]": "catalogue",
  "/products/[slug]": "product",
  "/search": "search",
  "/book-repair": "booking",
  "/request-quote": "booking",
  "/fleet-services": "booking",
  "/enquiry-received": "booking",
  "/about-us": "legal_contact",
  "/contact-us": "legal_contact",
  "/privacy-policy": "legal_contact",
  "/terms-and-conditions": "legal_contact",
  "/warranty": "legal_contact",
  "/shipping-policy": "legal_contact",
  "/return-policy": "legal_contact",
  "/sitemap.xml": "machine",
  "/find-my-battery": "finder",
  "/admin/catalogue": "private_portal",
  "/admin/catalogue/fitment": "private_portal",
  "/admin/catalogue/import": "private_portal",
  "/admin/locations": "private_portal",
  "/admin/catalogue/edit": "private_portal",
  "/admin/catalogue/new": "private_portal",
  "/admin/analytics": "private_portal",
  "/admin/analytics/overview": "private_portal",
  "/admin/leads": "private_portal",
  "/admin/notifications": "private_portal",
  "/admin/repairs": "private_portal",
  "/admin/repairs/[reference]": "private_portal",
  "/admin/repairs/assets": "private_portal",
  "/admin/repairs/assets/[tag]": "private_portal",
  "/my-account/enquiries": "private_portal",
  "/admin/leads/[reference]": "private_portal",
  "/robots.txt": "machine",
};

export function pageKindForRoute(route: string): PageKind | null {
  if (route.startsWith("/api/")) return "api";
  return ROUTE_PAGE_KINDS[route] ?? null;
}
