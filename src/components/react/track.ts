/**
 * Browser-side analytics entry point. Delivery is decided at runtime by the
 * consent-gated adapter (PUBLIC-CATALOGUE slice 5); until a provider is
 * effectively enabled AND consent is granted, events are dropped locally.
 * Only allowlisted event names/fields are accepted by the adapter.
 */
type Sink = (name: string, payload: Record<string, string>) => void;

declare global {
  interface Window {
    __brTrack?: Sink;
  }
}

export function trackPublicEvent(name: string, payload: Record<string, string>): void {
  try {
    window.__brTrack?.(name, payload);
  } catch {
    // Analytics must never break the page.
  }
}
