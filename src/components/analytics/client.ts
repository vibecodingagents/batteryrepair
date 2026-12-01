/**
 * Browser analytics client (docs 16–18). Fail-closed:
 *  - nothing loads or is sent before explicit analytics consent;
 *  - GTM is injected once, only when a container ID is configured for this page;
 *  - only allowlisted events/fields leave the page (server re-validates);
 *  - page_view uses the route TEMPLATE, never the concrete URL or query.
 */
import {
  CONSENT_COOKIE,
  parseConsentCookie,
  serializeConsent,
} from "../../domains/analytics/consent";

export const CLIENT_EVENTS = new Set([
  "page_view",
  "navigation_clicked",
  "cta_clicked",
  "location_selected",
  "availability_checked",
  "location_unavailable",
  "finder_started",
  "vehicle_selected",
  "finder_step_completed",
  "finder_completed",
  "search",
  "search_no_results",
  "filter_applied",
  "fitment_checked",
  "booking_started",
  "quote_started",
  "form_step_completed",
  "form_error",
  "whatsapp_clicked",
  "phone_clicked",
  "page_error",
]);
const SAFE_VALUE = /^[a-z0-9_[\]/.-]{1,120}$/;

declare global {
  interface Window {
    dataLayer?: unknown[];
    __brTrack?: ((name: string, payload: Record<string, string>) => void) | undefined;
    __brServerConfirmed?:
      ((name: "generate_lead", payload: { lead_kind: string }) => void) | undefined;
  }
}

function readConsent() {
  const raw = document.cookie.split("; ").find((c) => c.startsWith(`${CONSENT_COOKIE}=`));
  return parseConsentCookie(
    raw ? decodeURIComponent(raw.slice(CONSENT_COOKIE.length + 1)) : undefined,
  );
}

function writeConsent(analytics: boolean) {
  const value = encodeURIComponent(serializeConsent({ analytics, advertising: false }));
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${value}; Path=/; Max-Age=${180 * 86400}; SameSite=Lax${secure}`;
}

function clearAnalyticsCookies() {
  for (const c of document.cookie.split("; ")) {
    const name = c.split("=")[0]!;
    if (/^_ga/.test(name)) document.cookie = `${name}=; Path=/; Max-Age=0`;
  }
}

let gtmLoaded = false;
function loadGtm(id: string) {
  if (gtmLoaded || !/^GTM-[A-Z0-9]{4,12}$/.test(id)) return;
  gtmLoaded = true;
  window.dataLayer = window.dataLayer ?? [];
  // Consent mode: defaults denied, then the explicit grant for analytics only.
  window.dataLayer.push([
    "consent",
    "default",
    {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    },
  ]);
  window.dataLayer.push(["consent", "update", { analytics_storage: "granted" }]);
  window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(s);
}

function sessionKey(): string {
  try {
    const k = sessionStorage.getItem("br_sk");
    if (k && /^[0-9a-f]{32}$/.test(k)) return k;
    const fresh = [...crypto.getRandomValues(new Uint8Array(16))]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    sessionStorage.setItem("br_sk", fresh);
    return fresh;
  } catch {
    return "";
  }
}

export function initAnalytics(): void {
  const el = document.getElementById("br-analytics");
  if (!el) return;
  const cfg = {
    pageGroup: el.dataset.pageGroup ?? "",
    template: el.dataset.pageTemplate ?? "",
    gtm: el.dataset.gtm ?? "",
    firstParty: el.dataset.firstParty === "1",
  };
  const banner = document.getElementById("br-consent");

  const send = (name: string, payload: Record<string, string>) => {
    if (!readConsent().analytics || !CLIENT_EVENTS.has(name)) return;
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(payload)) {
      if (!/^[a-z_]{1,40}$/.test(k) || typeof v !== "string" || !SAFE_VALUE.test(v)) return; // drop the whole event
      clean[k] = v;
    }
    if (cfg.gtm && gtmLoaded) window.dataLayer?.push({ event: name, ...clean });
    if (cfg.firstParty) {
      const body = JSON.stringify({
        consent: serializeConsent({ analytics: true, advertising: false }),
        sessionKey: sessionKey(),
        events: [{ id: crypto.randomUUID(), name, occurredAt: Date.now(), payload: clean }],
      });
      void fetch("/api/v1/analytics/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
        credentials: "same-origin",
      }).catch(() => undefined);
    }
  };

  // Server-confirmed conversions (doc 18): GTM only. The canonical lead count
  // comes from D1, so nothing is sent to first-party intake here.
  const serverConfirmed = (name: string, payload: Record<string, string>) => {
    if (name !== "generate_lead" || !readConsent().analytics || !cfg.gtm || !gtmLoaded) return;
    const kind = payload.lead_kind ?? "";
    if (!/^(repair|quote|fleet|unserved)$/.test(kind)) return;
    window.dataLayer?.push({ event: "generate_lead", lead_kind: kind });
  };

  const start = () => {
    if (!readConsent().analytics) return;
    if (cfg.gtm) loadGtm(cfg.gtm);
    window.__brTrack = send;
    window.__brServerConfirmed = serverConfirmed;
  };

  // One page_view per document show (initial load and back/forward restore).
  window.addEventListener("pageshow", () => {
    if (readConsent().analytics && cfg.pageGroup)
      send("page_view", { page_group: cfg.pageGroup, page_template: cfg.template });
  });

  const consent = readConsent();
  const decided = document.cookie.includes(`${CONSENT_COOKIE}=`) && consent.version;
  if (banner && !decided) banner.hidden = false;
  banner?.querySelector('[data-consent="accept"]')?.addEventListener("click", () => {
    writeConsent(true);
    banner.hidden = true;
    start();
    if (cfg.pageGroup)
      send("page_view", { page_group: cfg.pageGroup, page_template: cfg.template });
  });
  banner?.querySelector('[data-consent="decline"]')?.addEventListener("click", () => {
    writeConsent(false);
    banner.hidden = true;
  });
  document.querySelectorAll<HTMLElement>("[data-consent-settings]").forEach((b) =>
    b.addEventListener("click", () => {
      if (banner) banner.hidden = false;
    }),
  );
  // Withdrawal after GTM loaded: clear cookies and reload a clean document.
  document.querySelectorAll<HTMLElement>("[data-consent-withdraw]").forEach((b) =>
    b.addEventListener("click", () => {
      writeConsent(false);
      clearAnalyticsCookies();
      window.__brTrack = undefined;
      window.__brServerConfirmed = undefined;
      if (gtmLoaded) location.reload();
    }),
  );
  start();
}
