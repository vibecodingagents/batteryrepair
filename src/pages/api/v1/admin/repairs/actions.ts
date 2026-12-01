import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { BOOKING_STATUSES, JOB_STATUSES } from "../../../../../db/schema";
import { REFERENCE_RE } from "../../../../../domains/leads/rules";
import { WorkshopError } from "../../../../../domains/workshop/access";
import { createBookingFromLead, transitionBooking } from "../../../../../domains/workshop/bookings";
import {
  assignTechnician,
  checkIn,
  placeHold,
  releaseHold,
  transitionJob,
} from "../../../../../domains/workshop/intake";
import {
  ACCESSORY_CODES,
  ASSET_TAG_RE,
  BOOKING_REF_RE,
  CONDITION_CODES,
  HOLD_TYPES,
} from "../../../../../domains/workshop/rules";
import { sameOrigin } from "../../../../../lib/http/guards";

export const prerender = false;

const version = z.coerce.number().int().min(1);
const text = (max: number) => z.string().trim().max(max).optional();
/** datetime-local input in IST ("YYYY-MM-DDTHH:mm") → epoch ms. */
const istLocal = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .transform((v) => Date.parse(`${v}:00+05:30`));

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_booking"),
    leadReference: z.string().regex(REFERENCE_RE),
    leadVersion: version,
    branchId: z.string().min(1).max(100),
  }),
  z.object({
    action: z.literal("booking_status"),
    reference: z.string().regex(BOOKING_REF_RE),
    to: z.enum(BOOKING_STATUSES),
    version,
    scheduledAt: istLocal.optional().or(z.literal("").transform(() => undefined)),
    reason: text(300),
  }),
  z.object({
    action: z.literal("check_in"),
    reference: z.string().regex(BOOKING_REF_RE),
    version,
    idempotencyKey: z.uuid(),
    assetMode: z.enum(["new", "existing"]),
    assetKind: z.enum(["pack", "module", "serialized_component"]),
    existingTag: z
      .string()
      .regex(ASSET_TAG_RE)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    existingVersion: z.coerce
      .number()
      .int()
      .min(1)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    manufacturer: text(80),
    serial: text(64),
    conditionCode: z.enum(CONDITION_CODES),
    conditionSummary: text(500),
    handedOverBy: z.enum(["customer", "customer_representative", "staff_pickup"]),
    ownership: z.enum(["customer", "unknown"]),
    ownershipEvidenceRef: text(120),
    acknowledgementRef: z.string().trim().min(1).max(120),
    safetyClass: z.enum(["high_voltage", "low_voltage", "unknown"]),
    storageLocation: text(80),
  }),
  z.object({
    action: z.literal("assign"),
    reference: z.string().regex(BOOKING_REF_RE),
    version,
    technicianId: z.string().min(1).max(100),
  }),
  z.object({
    action: z.literal("job_status"),
    reference: z.string().regex(BOOKING_REF_RE),
    to: z.enum(JOB_STATUSES),
    version,
    reason: text(300),
  }),
  z.object({
    action: z.literal("place_hold"),
    tag: z.string().regex(ASSET_TAG_RE),
    assetVersion: version,
    type: z.enum(HOLD_TYPES),
    reason: z.string().min(1).max(60),
    evidenceRef: text(120),
  }),
  z.object({
    action: z.literal("release_hold"),
    tag: z.string().regex(ASSET_TAG_RE),
    holdId: z.uuid(),
    holdVersion: version,
    assetVersion: version,
    reason: z.string().trim().min(1).max(300),
    evidenceRef: z.string().trim().min(1).max(120),
  }),
]);

/** Form POST → workshop service → 303 back (POST/Redirect/GET). Messages are allowlisted. */
export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const form = await request.formData();
  const ref = String(form.get("reference") ?? "");
  const tag = String(form.get("tag") ?? "");
  const lead = String(form.get("leadReference") ?? "");
  const fallback = BOOKING_REF_RE.test(ref)
    ? `/admin/repairs/${ref}`
    : ASSET_TAG_RE.test(tag)
      ? `/admin/repairs/assets/${tag}`
      : REFERENCE_RE.test(lead)
        ? `/admin/leads/${lead}`
        : "/admin/repairs";
  const back = String(form.get("returnTo") ?? "");
  const target = /^\/admin\/repairs\/(RB|assets\/AT)-[0-9A-Z]{8}$/.test(back) ? back : fallback;
  const go = (path: string, q: Record<string, string>) =>
    redirect(`${path}?${new URLSearchParams(q)}`, 303);
  if (!sameOrigin(request, locals.config.appBaseUrl)) return go(target, { error: "forbidden" });
  const raw = Object.fromEntries(form) as Record<string, unknown>;
  raw.accessories = form.getAll("accessories").map(String);
  const parsed = schema.safeParse(raw);
  const accessories = z
    .array(z.enum(ACCESSORY_CODES))
    .max(ACCESSORY_CODES.length)
    .safeParse(raw.accessories);
  if (!parsed.success || !accessories.success) return go(target, { error: "invalid" });
  const i = parsed.data;
  const { actor, requestId } = locals;
  // Operator stop: no new bookings or physical intake; holds and existing work continue.
  if (
    (i.action === "create_booking" || i.action === "check_in") &&
    locals.config.capabilityPauses.has("repair.workshop")
  )
    return go(target, { error: "paused" });
  try {
    switch (i.action) {
      case "create_booking": {
        const r = await createBookingFromLead(env.DB, locals.config, actor, i, requestId);
        return go(`/admin/repairs/${r.reference}`, { ok: "1" });
      }
      case "booking_status":
        await transitionBooking(
          env.DB,
          actor,
          {
            reference: i.reference,
            to: i.to,
            version: i.version,
            ...(i.scheduledAt !== undefined && !Number.isNaN(i.scheduledAt)
              ? { scheduledAt: i.scheduledAt }
              : {}),
            ...(i.reason ? { reason: i.reason } : {}),
          },
          requestId,
        );
        break;
      case "check_in":
        if (i.assetMode === "existing" && (!i.existingTag || !i.existingVersion))
          return go(target, { error: "invalid" });
        await checkIn(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            bookingVersion: i.version,
            idempotencyKey: i.idempotencyKey,
            asset:
              i.assetMode === "existing"
                ? { mode: "existing", tag: i.existingTag!, version: i.existingVersion! }
                : {
                    mode: "new",
                    kind: i.assetKind,
                    ...(i.manufacturer ? { manufacturer: i.manufacturer } : {}),
                    ...(i.serial ? { serial: i.serial } : {}),
                  },
            conditionCode: i.conditionCode,
            ...(i.conditionSummary ? { conditionSummary: i.conditionSummary } : {}),
            accessories: accessories.data,
            handedOverBy: i.handedOverBy,
            ownership: i.ownership,
            ...(i.ownershipEvidenceRef ? { ownershipEvidenceRef: i.ownershipEvidenceRef } : {}),
            acknowledgementRef: i.acknowledgementRef,
            safetyClass: i.safetyClass,
            ...(i.storageLocation ? { storageLocation: i.storageLocation } : {}),
          },
          requestId,
        );
        break;
      case "assign":
        await assignTechnician(
          env.DB,
          actor,
          { bookingReference: i.reference, jobVersion: i.version, technicianId: i.technicianId },
          requestId,
        );
        break;
      case "job_status":
        await transitionJob(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            to: i.to,
            version: i.version,
            ...(i.reason ? { reason: i.reason } : {}),
          },
          requestId,
        );
        break;
      case "place_hold":
        await placeHold(
          env.DB,
          actor,
          {
            assetTag: i.tag,
            assetVersion: i.assetVersion,
            type: i.type,
            reason: i.reason,
            ...(i.evidenceRef ? { evidenceRef: i.evidenceRef } : {}),
          },
          requestId,
        );
        break;
      case "release_hold":
        await releaseHold(
          env.DB,
          actor,
          {
            holdId: i.holdId,
            holdVersion: i.holdVersion,
            assetVersion: i.assetVersion,
            reason: i.reason,
            evidenceRef: i.evidenceRef,
          },
          requestId,
        );
        break;
    }
    return go(target, { ok: "1" });
  } catch (err) {
    if (err instanceof WorkshopError) return go(target, { error: err.code });
    throw err;
  }
};
