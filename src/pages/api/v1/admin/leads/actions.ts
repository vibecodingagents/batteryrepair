import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import {
  assignToSelf,
  ATTEMPT_CHANNELS,
  ATTEMPT_OUTCOMES,
  completeTask,
  LeadCrmError,
  logContactAttempt,
  LOST_REASONS,
  transitionLead,
} from "../../../../../domains/leads/crm";
import { REFERENCE_RE } from "../../../../../domains/leads/rules";
import { sameOrigin } from "../../../../../lib/http/guards";

export const prerender = false;

const ref = z.string().regex(REFERENCE_RE);
const STATUSES = [
  "new",
  "needs_info",
  "qualified",
  "in_house",
  "won",
  "lost",
  "closed",
  "duplicate",
  "spam",
] as const;
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("status"),
    reference: ref,
    to: z.enum(STATUSES),
    version: z.coerce.number().int().min(1),
    reason: z.string().max(300).optional(),
    lostReason: z
      .enum(LOST_REASONS)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    duplicateOf: ref.optional().or(z.literal("").transform(() => undefined)),
  }),
  z.object({
    action: z.literal("assign"),
    reference: ref,
    version: z.coerce.number().int().min(1),
  }),
  z.object({
    action: z.literal("attempt"),
    reference: ref,
    channel: z.enum(ATTEMPT_CHANNELS),
    outcome: z.enum(ATTEMPT_OUTCOMES),
    note: z.string().max(500).optional(),
  }),
  z.object({ action: z.literal("task"), reference: ref, taskId: z.uuid() }),
]);

/** Form POST → guarded lead mutation → 303 back to the lead (POST/Redirect/GET). */
export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const form = await request.formData();
  const rawRef = String(form.get("reference") ?? "");
  const target = REFERENCE_RE.test(rawRef) ? `/admin/leads/${rawRef}` : "/admin/leads";
  const go = (q: Record<string, string>) => redirect(`${target}?${new URLSearchParams(q)}`, 303);
  if (!sameOrigin(request, locals.config.appBaseUrl)) return go({ error: "forbidden" });
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return go({ error: "invalid" });
  const i = parsed.data;
  try {
    if (i.action === "status")
      await transitionLead(
        env.DB,
        locals.actor,
        {
          reference: i.reference,
          to: i.to,
          version: i.version,
          ...(i.reason ? { reason: i.reason } : {}),
          ...(i.lostReason ? { lostReason: i.lostReason } : {}),
          ...(i.duplicateOf ? { duplicateOf: i.duplicateOf } : {}),
        },
        locals.requestId,
      );
    else if (i.action === "assign")
      await assignToSelf(
        env.DB,
        locals.actor,
        { reference: i.reference, version: i.version },
        locals.requestId,
      );
    else if (i.action === "attempt")
      await logContactAttempt(
        env.DB,
        locals.actor,
        {
          reference: i.reference,
          channel: i.channel,
          outcome: i.outcome,
          ...(i.note ? { note: i.note } : {}),
        },
        locals.requestId,
      );
    else
      await completeTask(
        env.DB,
        locals.actor,
        { reference: i.reference, taskId: i.taskId },
        locals.requestId,
      );
    return go({ ok: "1" });
  } catch (err) {
    if (err instanceof LeadCrmError) return go({ error: err.code });
    throw err;
  }
};
