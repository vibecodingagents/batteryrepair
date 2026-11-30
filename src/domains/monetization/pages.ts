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
  "/robots.txt": "machine",
};

export function pageKindForRoute(route: string): PageKind | null {
  if (route.startsWith("/api/")) return "api";
  return ROUTE_PAGE_KINDS[route] ?? null;
}
