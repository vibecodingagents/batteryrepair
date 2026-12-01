import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { WorkshopError } from "../../../../../domains/workshop/access";
import { DIAGNOSIS, saveDiagnosticReport } from "../../../../../domains/workshop/quotes";
import { BOOKING_REF_RE } from "../../../../../domains/workshop/rules";
import { logWork, requestPart, workTransition } from "../../../../../domains/workshop/work";
import { sameOrigin } from "../../../../../lib/http/guards";

export const prerender = false;

const ref = z.string().regex(BOOKING_REF_RE);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("work_status"),
    reference: ref,
    to: z.enum(["repair_in_progress", "parts_pending", "quality_check"]),
    version: z.coerce.number().int().min(1),
  }),
  z.object({
    action: z.literal("log_work"),
    reference: ref,
    summary: z.string().trim().min(1).max(1000),
  }),
  z.object({
    action: z.literal("request_part"),
    reference: ref,
    description: z.string().trim().min(1).max(200),
    quantity: z.coerce.number().int().min(1).max(1000),
  }),
  z.object({
    action: z.literal("save_report"),
    reference: ref,
    findings: z.string().trim().min(1).max(4000),
    measurements: z.string().trim().max(2000).optional(),
    suspectedCause: z.string().trim().max(500).optional(),
    recommendation: z.enum(DIAGNOSIS.RECOMMENDATIONS),
    safetyDecision: z.enum(DIAGNOSIS.SAFETY_DECISIONS),
    customerSummary: z.string().trim().min(1).max(1000),
  }),
]);

/** Technician portal actions: branch scope + assignment are enforced by the services. */
export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const form = await request.formData();
  const r = String(form.get("reference") ?? "");
  const target = BOOKING_REF_RE.test(r) ? `/staff/jobs/${r}` : "/staff/jobs";
  const go = (q: Record<string, string>) => redirect(`${target}?${new URLSearchParams(q)}`, 303);
  if (!sameOrigin(request, locals.config.appBaseUrl)) return go({ error: "forbidden" });
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return go({ error: "invalid" });
  const i = parsed.data;
  const { actor, requestId } = locals;
  try {
    if (i.action === "work_status")
      await workTransition(
        env.DB,
        actor,
        { bookingReference: i.reference, to: i.to, version: i.version },
        requestId,
      );
    else if (i.action === "log_work")
      await logWork(
        env.DB,
        actor,
        { bookingReference: i.reference, summary: i.summary },
        requestId,
      );
    else if (i.action === "request_part")
      await requestPart(
        env.DB,
        actor,
        { bookingReference: i.reference, description: i.description, quantity: i.quantity },
        requestId,
      );
    else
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
    return go({ ok: "1" });
  } catch (err) {
    if (err instanceof WorkshopError) return go({ error: err.code });
    throw err;
  }
};
