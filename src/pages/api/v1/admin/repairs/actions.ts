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
  rupeesToPaise,
} from "../../../../../domains/workshop/rules";
import { sameOrigin } from "../../../../../lib/http/guards";
import {
  cancelHandover,
  executeAssistedHandover,
  logWork,
  prepareHandover,
  QA_CHECKLIST,
  recordAssistedHandover,
  recordQa,
  requestPart,
  workTransition,
} from "../../../../../domains/workshop/work";
import {
  createQuoteDraft,
  DIAGNOSIS,
  executeAssistedDecision,
  expireQuote,
  publishDiagnosticReport,
  recordAssistedAuthorization,
  saveDiagnosticReport,
  sendQuote,
  type QuoteItemInput,
} from "../../../../../domains/workshop/quotes";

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
    action: z.literal("save_report"),
    reference: z.string().regex(BOOKING_REF_RE),
    findings: z.string().trim().min(1).max(4000),
    measurements: text(2000),
    suspectedCause: text(500),
    recommendation: z.enum(DIAGNOSIS.RECOMMENDATIONS),
    safetyDecision: z.enum(DIAGNOSIS.SAFETY_DECISIONS),
    customerSummary: z.string().trim().min(1).max(1000),
  }),
  z.object({
    action: z.literal("publish_report"),
    reference: z.string().regex(BOOKING_REF_RE),
    reportVersion: version,
    version,
  }),
  z.object({
    action: z.literal("create_quote"),
    reference: z.string().regex(BOOKING_REF_RE),
    customerNote: text(500),
  }),
  z.object({
    action: z.literal("send_quote"),
    reference: z.string().regex(BOOKING_REF_RE),
    quoteVersion: version,
    rowVersion: version,
    version,
    validDays: z.coerce.number().int().min(1).max(30),
  }),
  z.object({
    action: z.literal("expire_quote"),
    reference: z.string().regex(BOOKING_REF_RE),
    quoteVersion: version,
    version,
  }),
  z.object({
    action: z.literal("record_assisted"),
    reference: z.string().regex(BOOKING_REF_RE),
    quoteVersion: version,
    decision: z.enum(["quote_approve", "quote_reject"]),
    acknowledgementMethod: z.enum(["in_person_signature", "in_person_written_acknowledgment"]),
    ownershipConfirmed: z.literal("1"),
    evidenceRef: z.string().trim().min(1).max(120),
  }),
  z.object({
    action: z.literal("execute_assisted"),
    reference: z.string().regex(BOOKING_REF_RE),
    authorizationId: z.uuid(),
    authorizationVersion: version,
  }),
  z.object({
    action: z.literal("work_status"),
    reference: z.string().regex(BOOKING_REF_RE),
    to: z.enum(JOB_STATUSES),
    version,
  }),
  z.object({
    action: z.literal("log_work"),
    reference: z.string().regex(BOOKING_REF_RE),
    summary: z.string().trim().min(1).max(1000),
  }),
  z.object({
    action: z.literal("request_part"),
    reference: z.string().regex(BOOKING_REF_RE),
    description: z.string().trim().min(1).max(200),
    quantity: z.coerce.number().int().min(1).max(1000),
  }),
  z.object({
    action: z.literal("qa"),
    reference: z.string().regex(BOOKING_REF_RE),
    version,
    result: z.enum(["pass", "fail"]),
    notes: text(500),
  }),
  z.object({
    action: z.literal("prepare_handover"),
    reference: z.string().regex(BOOKING_REF_RE),
    version,
    paymentPolicyConfirmed: z.literal("1").optional(),
  }),
  z.object({
    action: z.literal("cancel_handover"),
    reference: z.string().regex(BOOKING_REF_RE),
    handoverId: z.uuid(),
    handoverVersion: version,
    reason: z.string().trim().min(1).max(300),
  }),
  z.object({
    action: z.literal("record_assisted_handover"),
    reference: z.string().regex(BOOKING_REF_RE),
    handoverId: z.uuid(),
    acknowledgementMethod: z.enum(["in_person_signature", "in_person_written_acknowledgment"]),
    ownershipConfirmed: z.literal("1"),
    evidenceRef: z.string().trim().min(1).max(120),
  }),
  z.object({
    action: z.literal("execute_assisted_handover"),
    reference: z.string().regex(BOOKING_REF_RE),
    authorizationId: z.uuid(),
    authorizationVersion: version,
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
      case "save_report":
        await saveDiagnosticReport(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            findings: i.findings,
            ...(i.measurements ? { measurements: i.measurements } : {}),
            ...(i.suspectedCause ? { suspectedCause: i.suspectedCause } : {}),
            recommendation: i.recommendation,
            safetyDecision: i.safetyDecision,
            customerSummary: i.customerSummary,
          },
          requestId,
        );
        break;
      case "publish_report":
        await publishDiagnosticReport(
          env.DB,
          actor,
          { bookingReference: i.reference, reportVersion: i.reportVersion, jobVersion: i.version },
          requestId,
        );
        break;
      case "create_quote": {
        const items = parseQuoteItems(form);
        if (!items) return go(target, { error: "invalid" });
        await createQuoteDraft(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            items,
            ...(i.customerNote ? { customerNote: i.customerNote } : {}),
          },
          requestId,
        );
        break;
      }
      case "send_quote":
        await sendQuote(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            quoteVersion: i.quoteVersion,
            rowVersion: i.rowVersion,
            jobVersion: i.version,
            validDays: i.validDays,
          },
          requestId,
        );
        break;
      case "expire_quote":
        await expireQuote(
          env.DB,
          actor,
          { bookingReference: i.reference, quoteVersion: i.quoteVersion, jobVersion: i.version },
          requestId,
        );
        break;
      case "record_assisted":
        await recordAssistedAuthorization(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            quoteVersion: i.quoteVersion,
            action: i.decision,
            acknowledgementMethod: i.acknowledgementMethod,
            ownershipConfirmed: true,
            evidenceRef: i.evidenceRef,
          },
          requestId,
        );
        break;
      case "execute_assisted":
        await executeAssistedDecision(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            authorizationId: i.authorizationId,
            authorizationVersion: i.authorizationVersion,
          },
          requestId,
        );
        break;
      case "work_status":
        await workTransition(
          env.DB,
          actor,
          { bookingReference: i.reference, to: i.to, version: i.version },
          requestId,
        );
        break;
      case "log_work":
        await logWork(
          env.DB,
          actor,
          { bookingReference: i.reference, summary: i.summary },
          requestId,
        );
        break;
      case "request_part":
        await requestPart(
          env.DB,
          actor,
          { bookingReference: i.reference, description: i.description, quantity: i.quantity },
          requestId,
        );
        break;
      case "qa": {
        const checklist = z
          .array(z.enum(QA_CHECKLIST))
          .max(QA_CHECKLIST.length)
          .safeParse(form.getAll("checklist").map(String));
        if (!checklist.success) return go(target, { error: "invalid" });
        await recordQa(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            jobVersion: i.version,
            result: i.result,
            checklist: checklist.data,
            ...(i.notes ? { notes: i.notes } : {}),
          },
          requestId,
        );
        break;
      }
      case "prepare_handover":
        await prepareHandover(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            jobVersion: i.version,
            accessories: accessories.data,
            paymentPolicyConfirmed: i.paymentPolicyConfirmed === "1",
          },
          requestId,
        );
        break;
      case "cancel_handover":
        await cancelHandover(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            handoverId: i.handoverId,
            handoverVersion: i.handoverVersion,
            reason: i.reason,
          },
          requestId,
        );
        break;
      case "record_assisted_handover":
        await recordAssistedHandover(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            handoverId: i.handoverId,
            acknowledgementMethod: i.acknowledgementMethod,
            ownershipConfirmed: true,
            evidenceRef: i.evidenceRef,
          },
          requestId,
        );
        break;
      case "execute_assisted_handover":
        await executeAssistedHandover(
          env.DB,
          actor,
          {
            bookingReference: i.reference,
            authorizationId: i.authorizationId,
            authorizationVersion: i.authorizationVersion,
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

const ITEM_KINDS = ["labour", "part", "diagnostic", "other"] as const;
/** Up to 8 item rows; rupee amounts ("1234.50") converted to integer paise without floats. */
function parseQuoteItems(form: FormData): QuoteItemInput[] | null {
  const items: QuoteItemInput[] = [];
  for (let n = 1; n <= 8; n++) {
    const description = String(form.get(`item${n}_description`) ?? "").trim();
    const kind = String(form.get(`item${n}_kind`) ?? "");
    const qty = String(form.get(`item${n}_quantity`) ?? "").trim();
    const rupees = String(form.get(`item${n}_unit`) ?? "").trim();
    if (!description && !rupees) continue;
    const unitPaise = rupeesToPaise(rupees);
    if (
      !description ||
      unitPaise === null ||
      !(ITEM_KINDS as readonly string[]).includes(kind) ||
      !/^\d{1,4}$/.test(qty)
    )
      return null;
    items.push({
      kind: kind as QuoteItemInput["kind"],
      description,
      quantity: Number(qty),
      unitPaise,
    });
  }
  return items.length ? items : null;
}
