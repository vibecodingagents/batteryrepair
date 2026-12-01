import { z } from "zod";
import { loadEffectivePolicy, PolicyUnavailableError } from "../auth-policy/repository";
import type { Actor } from "../identity/actor";
import { createGuestSession, grantGuestAccess, resolveGuestSession } from "../identity/guest";
import type { ServerConfig } from "../../lib/env";
import { consumeRate } from "../../lib/security/rate-limit";
import {
  addBusinessMinutes,
  FIRST_CONTACT_SLA_MINUTES,
  leadScore,
  newLeadReference,
  normalizeIndianMobile,
  SERVICE_NOTICE_VERSION,
} from "./rules";
import { includeDemo, SLUG_RE } from "../catalogue/visibility";

/**
 * Guest/customer enquiry intake (docs 08, 10, 50 §6, 11 POST /leads).
 * One canonical lead per enquiry: the client idempotency key is UNIQUE, so a
 * retry returns the same reference. Contact data and free text go to
 * restricted tables. All rows commit in one D1 batch.
 */
const slug = z.string().regex(SLUG_RE).max(80);
export const intakeSchema = z.strictObject({
  kind: z.enum(["repair", "quote", "fleet"]),
  idempotencyKey: z.uuid(),
  serviceSlug: slug.optional(),
  categorySlug: slug.optional(),
  brandSlug: slug.optional(),
  modelSlug: slug.optional(),
  variantSlug: slug.optional(),
  productSlug: slug.optional(),
  vehicleText: z.string().trim().max(120).optional(),
  symptom: z.enum([
    "not_charging",
    "reduced_range",
    "warning_light",
    "physical_damage",
    "water_exposure",
    "replacement_need",
    "parts_need",
    "fleet_maintenance",
    "other",
  ]),
  safety: z.strictObject({
    heat: z.boolean(),
    smoke: z.boolean(),
    swelling: z.boolean(),
    water: z.boolean(),
    fire: z.boolean(),
  }),
  description: z.string().trim().max(1000).optional(),
  stateSlug: slug,
  citySlug: slug.optional(),
  areaSlug: slug.optional(),
  pin: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
  serviceMode: z.enum(["workshop", "pickup", "unsure"]),
  preferredWindow: z.enum(["asap", "this_week", "flexible"]),
  fleetSize: z.number().int().min(1).max(100000).optional(),
  name: z.string().trim().min(2).max(80),
  phone: z.string().max(20),
  email: z
    .email()
    .max(254)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  companyName: z.string().trim().max(120).optional(),
  noticeAccepted: z.literal(true),
  noticeVersion: z.literal(SERVICE_NOTICE_VERSION),
  marketingOptIn: z.boolean(),
  referralInterest: z.boolean(),
  /** Honeypot: must stay empty. */
  website: z.string().max(0),
});
export type IntakeInput = z.infer<typeof intakeSchema>;

export type IntakeResult =
  | {
      ok: true;
      reference: string;
      kind: string;
      eligible: boolean;
      urgent: boolean;
      replayed: boolean;
      guestToken: string | null;
      guestExpiresAt: number | null;
    }
  | { ok: false; status: 400 | 403 | 429 | 503; code: string; fields?: Record<string, string> };

interface Resolved {
  stateId: string | null;
  cityId: string | null;
  areaId: string | null;
  categoryId: string | null;
  variantId: string | null;
  serviceId: string | null;
  productId: string | null;
}

async function resolve(
  db: D1Database,
  i: IntakeInput,
  demo: 0 | 1,
): Promise<Resolved | { field: string }> {
  const one = <T>(sql: string, ...args: unknown[]) =>
    db
      .prepare(sql)
      .bind(...args)
      .first<T>();
  const state = await one<{ id: string }>(
    "SELECT id FROM states WHERE slug = ?1 AND publish_status = 'published' AND (is_demo = 0 OR ?2 = 1)",
    i.stateSlug,
    demo,
  );
  if (!state) return { field: "stateSlug" };
  let cityId: string | null = null;
  let areaId: string | null = null;
  if (i.citySlug) {
    const city = await one<{ id: string }>(
      "SELECT id FROM cities WHERE state_id = ?1 AND slug = ?2 AND publish_status = 'published' AND (is_demo = 0 OR ?3 = 1)",
      state.id,
      i.citySlug,
      demo,
    );
    if (!city) return { field: "citySlug" };
    cityId = city.id;
    if (i.areaSlug) {
      const area = await one<{ id: string }>(
        "SELECT id FROM service_areas WHERE city_id = ?1 AND slug = ?2 AND publish_status = 'published' AND (is_demo = 0 OR ?3 = 1)",
        city.id,
        i.areaSlug,
        demo,
      );
      if (!area) return { field: "areaSlug" };
      areaId = area.id;
    }
  }
  let categoryId: string | null = null;
  let variantId: string | null = null;
  if (i.categorySlug) {
    const cat = await one<{ id: string }>(
      "SELECT id FROM vehicle_categories WHERE slug = ?1 AND publish_status = 'published'",
      i.categorySlug,
    );
    if (!cat) return { field: "categorySlug" };
    categoryId = cat.id;
    if (i.brandSlug && i.modelSlug && i.variantSlug) {
      const v = await one<{ id: string }>(
        `SELECT v.id FROM vehicle_variants v JOIN vehicle_models m ON m.id = v.model_id JOIN vehicle_brands b ON b.id = m.brand_id
          WHERE m.category_id = ?1 AND b.slug = ?2 AND m.slug = ?3 AND v.slug = ?4
            AND v.publish_status = 'published' AND m.publish_status = 'published' AND ((v.is_demo = 0 AND m.is_demo = 0) OR ?5 = 1)`,
        cat.id,
        i.brandSlug,
        i.modelSlug,
        i.variantSlug,
        demo,
      );
      if (!v) return { field: "variantSlug" };
      variantId = v.id;
    }
  }
  let serviceId: string | null = null;
  if (i.serviceSlug) {
    const s = await one<{ id: string }>(
      "SELECT id FROM services WHERE slug = ?1 AND publish_status = 'published' AND (is_demo = 0 OR ?2 = 1)",
      i.serviceSlug,
      demo,
    );
    if (!s) return { field: "serviceSlug" };
    serviceId = s.id;
  } else if (categoryId && i.kind === "repair") {
    const s = await one<{ id: string }>(
      "SELECT id FROM services WHERE vehicle_category_id = ?1 AND publish_status = 'published' AND (is_demo = 0 OR ?2 = 1) LIMIT 1",
      categoryId,
      demo,
    );
    serviceId = s?.id ?? null;
  }
  let productId: string | null = null;
  if (i.productSlug) {
    const p = await one<{ id: string }>(
      "SELECT id FROM products WHERE slug = ?1 AND publish_status = 'published' AND (is_demo = 0 OR ?2 = 1)",
      i.productSlug,
      demo,
    );
    if (!p) return { field: "productSlug" };
    productId = p.id;
  }
  return { stateId: state.id, cityId, areaId, categoryId, variantId, serviceId, productId };
}

async function isEligible(
  db: D1Database,
  r: Resolved,
  mode: IntakeInput["serviceMode"],
  demo: 0 | 1,
): Promise<boolean> {
  if (!r.serviceId || !r.cityId) return false;
  const row = await db
    .prepare(
      `SELECT 1 FROM service_coverage WHERE service_id = ?1 AND city_id = ?2 AND active = 1 AND (is_demo = 0 OR ?5 = 1)
         AND (area_id IS NULL OR area_id = ?3) AND (?4 <> 'pickup' OR mode = 'pickup') LIMIT 1`,
    )
    .bind(r.serviceId, r.cityId, r.areaId, mode, demo)
    .first();
  return row !== null;
}

export async function submitEnquiry(
  db: D1Database,
  config: ServerConfig,
  raw: unknown,
  ctx: { ip: string; actor: Actor | null; guestToken: string | null | undefined; now?: number },
): Promise<IntakeResult> {
  const now = ctx.now ?? Date.now();
  const parsed = intakeSchema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[issue.path.join(".")] = "invalid";
    return { ok: false, status: 400, code: "invalid_request", fields };
  }
  const i = parsed.data;
  const phone = normalizeIndianMobile(i.phone);
  if (!phone)
    return { ok: false, status: 400, code: "invalid_request", fields: { phone: "invalid" } };

  // Idempotent replay before rate limiting so a retried submit never fails.
  const existing = await db
    .prepare(
      "SELECT id, reference, kind, eligible_at_intake, urgent_safety FROM leads WHERE idempotency_key = ?",
    )
    .bind(i.idempotencyKey)
    .first<{
      id: string;
      reference: string;
      kind: string;
      eligible_at_intake: number;
      urgent_safety: number;
    }>();
  if (existing)
    return {
      ok: true,
      reference: existing.reference,
      kind: existing.kind,
      eligible: existing.eligible_at_intake === 1,
      urgent: existing.urgent_safety === 1,
      replayed: true,
      guestToken: null,
      guestExpiresAt: null,
    };

  // Doc 50: guests may enquire only while guest booking is effective; a
  // signed-in active customer is never blocked by the guest toggle.
  const customerUserId =
    ctx.actor && ctx.actor.profileStatus === "active" ? ctx.actor.userId : null;
  if (!customerUserId) {
    try {
      const policy = await loadEffectivePolicy(db, config);
      if (!policy.methods.auth_guest_booking.effective)
        return { ok: false, status: 403, code: "sign_in_required" };
    } catch (err) {
      if (err instanceof PolicyUnavailableError)
        return { ok: false, status: 503, code: "unavailable" };
      throw err;
    }
  }

  const secret = config.authSecret;
  if (
    !(await consumeRate(
      db,
      secret,
      { scope: "lead:ip", limit: 5, windowMs: 10 * 60_000 },
      ctx.ip,
      now,
    ))
  )
    return { ok: false, status: 429, code: "rate_limited" };
  if (
    !(await consumeRate(
      db,
      secret,
      { scope: "lead:phone", limit: 3, windowMs: 86400_000 },
      phone,
      now,
    ))
  )
    return { ok: false, status: 429, code: "rate_limited" };

  const demo = includeDemo(config);
  const r = await resolve(db, i, demo);
  if ("field" in r)
    return { ok: false, status: 400, code: "invalid_request", fields: { [r.field]: "invalid" } };

  const urgent =
    i.safety.heat || i.safety.smoke || i.safety.swelling || i.safety.water || i.safety.fire;
  // Safety screen disables ordinary pickup (doc 08 step 3).
  const serviceMode = urgent && i.serviceMode === "pickup" ? "unsure" : i.serviceMode;
  const eligible = i.kind === "repair" ? await isEligible(db, r, serviceMode, demo) : false;
  const kind = i.kind === "repair" && !eligible ? "unserved" : i.kind;
  const score = leadScore({
    contactVerified: false,
    serviceKnown: !!(r.serviceId || r.categoryId || r.productId),
    locationValid: !!(r.cityId || i.pin),
    vehicle: r.variantId ? "variant" : i.vehicleText ? "text" : "none",
    window: i.preferredWindow,
  });
  const leadId = crypto.randomUUID();
  const reference = newLeadReference();
  const evidence = customerUserId
    ? `user:${customerUserId}`
    : `guest-intake:${ctx.ip === "unknown" ? "unknown" : "web"}`;
  const due = addBusinessMinutes(now, urgent ? 30 : FIRST_CONTACT_SLA_MINUTES);

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO leads (id, reference, kind, source, service_id, vehicle_category_id, variant_id, product_id, symptom, urgent_safety, state_id, city_id, area_id, pin,
                            service_mode, preferred_window, eligible_at_intake, fleet_size, status, priority, score, customer_user_id, version, lead_received_at, updated_at, idempotency_key, is_demo)
         VALUES (?1, ?2, ?3, 'web_form', ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, 'new', ?18, ?19, ?20, 1, ?21, ?21, ?22, ?23)`,
      )
      .bind(
        leadId,
        reference,
        kind,
        r.serviceId,
        r.categoryId,
        r.variantId,
        r.productId,
        i.symptom,
        urgent ? 1 : 0,
        r.stateId,
        r.cityId,
        r.areaId,
        i.pin ?? null,
        serviceMode,
        i.preferredWindow,
        eligible ? 1 : 0,
        i.kind === "fleet" ? (i.fleetSize ?? null) : null,
        urgent ? "urgent" : "normal",
        score,
        customerUserId,
        now,
        i.idempotencyKey,
        demo,
      ),
    db
      .prepare(
        "INSERT INTO lead_contacts (lead_id, name, phone_e164, phone_confirmed_at, email, company_name) VALUES (?, ?, ?, NULL, ?, ?)",
      )
      .bind(
        leadId,
        i.name,
        phone,
        i.email?.toLowerCase() ?? null,
        i.kind === "fleet" ? (i.companyName ?? null) : null,
      ),
    db
      .prepare(
        "INSERT INTO lead_consents (id, lead_id, scope, notice_version, status, occurred_at, evidence_ref) VALUES (?, ?, 'service_notice', ?, 'granted', ?, ?)",
      )
      .bind(crypto.randomUUID(), leadId, i.noticeVersion, now, evidence),
    db
      .prepare(
        "INSERT INTO lead_consents (id, lead_id, scope, notice_version, status, occurred_at, evidence_ref) VALUES (?, ?, 'marketing', ?, ?, ?, ?)",
      )
      .bind(
        crypto.randomUUID(),
        leadId,
        i.noticeVersion,
        i.marketingOptIn ? "granted" : "declined",
        now,
        evidence,
      ),
    db
      .prepare(
        "INSERT INTO lead_events (id, lead_id, actor_id, type, from_status, to_status, reason, details, occurred_at) VALUES (?, ?, ?, 'lead.created', NULL, 'new', NULL, ?, ?)",
      )
      .bind(
        crypto.randomUUID(),
        leadId,
        customerUserId,
        JSON.stringify({ kind, eligible, urgent, source: "web_form" }),
        now,
      ),
    db
      .prepare(
        "INSERT INTO crm_tasks (id, lead_id, kind, assigned_user_id, due_at, state, note, created_at, dedupe_key) VALUES (?, ?, 'first_contact', NULL, ?, 'open', NULL, ?, ?)",
      )
      .bind(crypto.randomUUID(), leadId, due, now, `first_contact:${leadId}`),
    db
      .prepare(
        "INSERT INTO notification_outbox (id, event_type, channel, recipient_ref, template_id, payload, dedupe_key, status, attempts, next_attempt_at, created_at) VALUES (?, 'lead.created', 'in_app', 'permission:leads.intake', 'lead_created_v1', ?, ?, 'pending', 0, ?, ?)",
      )
      .bind(
        crypto.randomUUID(),
        JSON.stringify({ leadId, reference, urgent, kind }),
        `lead.created:${leadId}`,
        now,
        now,
      ),
    db
      .prepare(
        "INSERT INTO analytics_domain_outbox (id, event_key, event_type, entity_type, entity_id, dimensions, occurred_at, status, attempts) VALUES (?, ?, 'lead.created', 'lead', ?, ?, ?, 'pending', 0)",
      )
      .bind(
        crypto.randomUUID(),
        `lead.created:${leadId}`,
        leadId,
        JSON.stringify({ kind, urgent, eligible }),
        now,
      ),
  ];
  if (i.referralInterest) {
    // Interest only. Never sufficient for disclosure to any vendor (doc 10).
    stmts.push(
      db
        .prepare(
          "INSERT INTO lead_consents (id, lead_id, scope, notice_version, status, occurred_at, evidence_ref) VALUES (?, ?, 'referral_interest', ?, 'granted', ?, ?)",
        )
        .bind(crypto.randomUUID(), leadId, i.noticeVersion, now, evidence),
    );
  }
  if (i.description || i.vehicleText) {
    stmts.push(
      db
        .prepare(
          "INSERT INTO lead_private_notes (lead_id, customer_description, vehicle_description) VALUES (?, ?, ?)",
        )
        .bind(leadId, i.description || null, i.vehicleText || null),
    );
  }
  try {
    await db.batch(stmts);
  } catch (err) {
    // A concurrent retry with the same idempotency key won the race.
    if (err instanceof Error && /UNIQUE.*idempotency_key/i.test(err.message)) {
      const winner = await db
        .prepare(
          "SELECT reference, kind, eligible_at_intake, urgent_safety FROM leads WHERE idempotency_key = ?",
        )
        .bind(i.idempotencyKey)
        .first<{
          reference: string;
          kind: string;
          eligible_at_intake: number;
          urgent_safety: number;
        }>();
      if (winner)
        return {
          ok: true,
          reference: winner.reference,
          kind: winner.kind,
          eligible: winner.eligible_at_intake === 1,
          urgent: winner.urgent_safety === 1,
          replayed: true,
          guestToken: null,
          guestExpiresAt: null,
        };
    }
    throw err;
  }

  // Scoped guest access to this enquiry's confirmation only (doc 50 §6).
  let guestToken: string | null = null;
  let guestExpiresAt: number | null = null;
  if (!customerUserId) {
    let session = await resolveGuestSession(db, ctx.guestToken, now);
    if (!session) {
      const created = await createGuestSession(db, now);
      session = { id: created.id, expiresAt: created.expiresAt };
      guestToken = created.token;
      guestExpiresAt = created.expiresAt;
    }
    await grantGuestAccess(
      db,
      session.id,
      { resourceType: "lead", resourceId: leadId, action: "view_confirmation" },
      now,
    );
  }
  return {
    ok: true,
    reference,
    kind,
    eligible,
    urgent,
    replayed: false,
    guestToken,
    guestExpiresAt,
  };
}
