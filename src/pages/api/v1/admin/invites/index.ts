import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { loadEffectivePolicy } from "../../../../../domains/auth-policy/repository";
import { createPrivilegedInvite } from "../../../../../domains/identity/setup";
import { localCaptureAdapter } from "../../../../../lib/auth/delivery";
import { normalizeEmail } from "../../../../../lib/auth/gate";
import { json, problem } from "../../../../../lib/http/json";
import { requireSecurityAdmin, sameOrigin } from "../../../../../lib/http/guards";

import {
  assertCapability,
  CapabilityUnavailableError,
} from "../../../../../domains/capabilities/registry";
import { loadCapabilityContext } from "../../../../../domains/capabilities/context";

export const prerender = false;

const bodySchema = z.strictObject({
  email: z.string().max(254),
  role: z.enum(["admin", "staff", "technician"]),
  branchId: z.string().uuid().nullable().default(null),
});

export const POST: APIRoute = async ({ request, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return problem(403, "bad_origin", locals.requestId);
  try {
    assertCapability(await loadCapabilityContext(env.DB, locals.config), "auth.privileged_invites");
  } catch (err) {
    if (err instanceof CapabilityUnavailableError)
      return problem(503, "capability_unavailable", locals.requestId);
    throw err;
  }
  const guard = requireSecurityAdmin(locals.actor, locals.requestId, { recentMfa: true });
  if (guard instanceof Response) return guard;
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return problem(400, "invalid_request", locals.requestId);
  }
  const email = normalizeEmail(body.email);
  if (!email) return problem(400, "invalid_request", locals.requestId);
  if (body.role !== "admin" && !body.branchId)
    return problem(400, "branch_required", locals.requestId);
  const result = await createPrivilegedInvite(
    env.DB,
    guard,
    { email, role: body.role, branchId: body.branchId },
    { requestId: locals.requestId },
  );
  if ("error" in result) return problem(409, result.error, locals.requestId);
  // Notify only through a ready sender; otherwise the operator shares the
  // sign-up instructions out of band. The invite itself carries no secret.
  const policy = await loadEffectivePolicy(env.DB, locals.config);
  let delivered = false;
  if (policy.methods.auth_verify_email.effective) {
    delivered = (
      await localCaptureAdapter.send({
        kind: "privileged_invite",
        to: email,
        url: `${locals.config.appBaseUrl}/register?next=/setup`,
      })
    ).accepted;
  }
  return json({ id: result.id, expiresAt: result.expiresAt, delivered }, { status: 201 });
};
