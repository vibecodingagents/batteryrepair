import { z } from "zod";

/**
 * Canonical event register (doc 18). Every event has an allowlisted schema,
 * a destination class and an owner. No free-form property bags: unknown keys
 * are rejected (`strict`). Values are low-cardinality enums/slugs only.
 */
const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(64);
const pageGroup = z.enum([
  "home",
  "repair_hub",
  "repair_service",
  "locations",
  "state",
  "city",
  "city_service",
  "area",
  "vehicle_category",
  "vehicle_brand",
  "vehicle_model",
  "vehicle_variant",
  "battery_listing",
  "parts_listing",
  "product",
  "finder",
  "search",
  "booking",
  "quote",
  "fleet",
  "exchange",
  "content",
  "legal",
  "developer_docs",
  "not_found",
  "error",
]);
const resultBucket = z.enum(["0", "1-5", "6-20", "21+"]);
const fitment = z.enum(["verified", "pending", "unknown", "rejected"]);

export type Destination = "ga4" | "ga4+first_party" | "first_party" | "internal_only";

interface EventDef<S extends z.ZodType> {
  schema: S;
  destination: Destination;
  owner: "web" | "commerce" | "intake" | "ops";
  /** Allowed only after an authoritative server commit (never from the browser). */
  serverConfirmed?: boolean;
}

function def<S extends z.ZodType>(d: EventDef<S>) {
  return d;
}

export const EVENT_REGISTRY = {
  page_view: def({
    schema: z.strictObject({
      page_group: pageGroup,
      page_template: z
        .string()
        .regex(/^\/[a-z0-9/[\]._-]*$/)
        .max(120),
    }),
    destination: "ga4",
    owner: "web",
  }),
  navigation_clicked: def({
    schema: z.strictObject({ nav_id: slug, page_group: pageGroup }),
    destination: "ga4",
    owner: "web",
  }),
  cta_clicked: def({
    schema: z.strictObject({ cta_id: slug, placement: slug, service_category: slug.optional() }),
    destination: "ga4",
    owner: "web",
  }),
  location_selected: def({
    schema: z.strictObject({
      state_slug: slug.or(z.literal("unknown")),
      city_slug: slug.or(z.literal("unknown")),
    }),
    destination: "ga4",
    owner: "web",
  }),
  availability_checked: def({
    schema: z.strictObject({
      service_category: slug,
      coarse_location: slug,
      outcome: z.enum(["available", "unavailable", "unknown"]),
    }),
    destination: "ga4+first_party",
    owner: "web",
  }),
  location_unavailable: def({
    schema: z.strictObject({ service_category: slug, coarse_location: slug }),
    destination: "ga4+first_party",
    owner: "web",
  }),
  finder_started: def({
    schema: z.strictObject({ page_group: pageGroup }),
    destination: "ga4",
    owner: "web",
  }),
  vehicle_selected: def({
    schema: z.strictObject({
      vehicle_category: slug,
      brand: slug.optional(),
      model: slug.optional(),
      variant: slug.optional(),
    }),
    destination: "ga4+first_party",
    owner: "web",
  }),
  finder_step_completed: def({
    schema: z.strictObject({
      step: z.enum(["category", "brand", "model", "year", "variant", "need"]),
    }),
    destination: "ga4",
    owner: "web",
  }),
  finder_completed: def({
    schema: z.strictObject({
      vehicle_category: slug,
      need: z.enum(["repair", "replace", "parts", "diagnostics"]),
    }),
    destination: "ga4",
    owner: "web",
  }),
  search: def({
    schema: z.strictObject({
      search_term: slug.or(z.literal("other")),
      search_type: z.enum(["vehicle", "battery", "part", "service", "sku", "all"]),
      result_count_bucket: resultBucket,
    }),
    destination: "ga4+first_party",
    owner: "web",
  }),
  search_no_results: def({
    schema: z.strictObject({
      search_type: z.enum(["vehicle", "battery", "part", "service", "sku", "all"]),
    }),
    destination: "ga4+first_party",
    owner: "web",
  }),
  filter_applied: def({
    schema: z.strictObject({
      filter_key: slug,
      filter_value: slug,
      result_count_bucket: resultBucket,
    }),
    destination: "ga4",
    owner: "web",
  }),
  fitment_checked: def({
    schema: z.strictObject({ product_id: slug, variant: slug.optional(), fitment_status: fitment }),
    destination: "ga4+first_party",
    owner: "commerce",
  }),
  booking_started: def({
    schema: z.strictObject({ service_category: slug }),
    destination: "ga4",
    owner: "intake",
  }),
  quote_started: def({
    schema: z.strictObject({ service_category: slug }),
    destination: "ga4",
    owner: "intake",
  }),
  form_step_completed: def({
    schema: z.strictObject({
      form_type: z.enum(["booking", "quote", "contact", "fleet", "unserved"]),
      step: slug,
    }),
    destination: "ga4",
    owner: "intake",
  }),
  form_error: def({
    schema: z.strictObject({
      form_type: z.enum(["booking", "quote", "contact", "fleet", "unserved"]),
      error_code: z.string().regex(/^[a-z_]{2,40}$/),
    }),
    destination: "ga4",
    owner: "intake",
  }),
  generate_lead: def({
    schema: z.strictObject({
      lead_kind: z.enum(["repair", "quote", "contact", "unserved", "fleet"]),
    }),
    destination: "ga4",
    owner: "intake",
    serverConfirmed: true,
  }),
  whatsapp_clicked: def({
    schema: z.strictObject({ page_group: pageGroup }),
    destination: "ga4",
    owner: "web",
  }),
  phone_clicked: def({
    schema: z.strictObject({ page_group: pageGroup }),
    destination: "ga4",
    owner: "web",
  }),
  page_error: def({
    schema: z.strictObject({
      page_group: pageGroup,
      error_code: z.enum(["404", "500", "503", "client_error"]),
    }),
    destination: "first_party",
    owner: "web",
  }),
  lead_qualified: def({
    schema: z.strictObject({ lead_kind: z.string().max(20) }),
    destination: "internal_only",
    owner: "ops",
    serverConfirmed: true,
  }),
  repair_completed: def({
    schema: z.strictObject({ service_category: slug }),
    destination: "internal_only",
    owner: "ops",
    serverConfirmed: true,
  }),
} as const;

export type EventName = keyof typeof EVENT_REGISTRY;
export type EventPayload<N extends EventName> = z.infer<(typeof EVENT_REGISTRY)[N]["schema"]>;

export function isEventName(name: string): name is EventName {
  return Object.hasOwn(EVENT_REGISTRY, name);
}

/** Validate a browser-originated event. Server-confirmed/internal events are rejected. */
export function validateClientEvent(
  name: string,
  payload: unknown,
):
  | { ok: true; name: EventName; payload: Record<string, unknown> }
  | { ok: false; error: "unknown_event" | "server_only_event" | "invalid_payload" } {
  if (!isEventName(name)) return { ok: false, error: "unknown_event" };
  const def: EventDef<z.ZodType> = EVENT_REGISTRY[name];
  if (def.serverConfirmed || def.destination === "internal_only")
    return { ok: false, error: "server_only_event" };
  const parsed = def.schema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: "invalid_payload" };
  return { ok: true, name, payload: parsed.data as Record<string, unknown> };
}
