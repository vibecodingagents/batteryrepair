import { env } from "cloudflare:test";
import type { APIContext } from "astro";
import { describe, expect, it } from "vitest";
import { parseServerConfig } from "../../src/lib/env";
import { POST as createInvite } from "../../src/pages/api/v1/admin/invites/index";
import { GET as listCapabilities } from "../../src/pages/api/v1/admin/capabilities";
import { actor, insertUser } from "../helpers/fixtures";
import { ORIGIN } from "../helpers/auth-client";

function ctx(
  request: Request,
  a: ReturnType<typeof actor> | null,
  extraEnv: Record<string, string> = {},
): APIContext {
  const config = parseServerConfig({ ...(env as unknown as Record<string, unknown>), ...extraEnv });
  return {
    request,
    params: {},
    locals: { actor: a, config, requestId: "req", session: null },
  } as unknown as APIContext;
}
const inviteReq = () =>
  new Request(`${ORIGIN}/api/v1/admin/invites`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({
      email: `p-${crypto.randomUUID().slice(0, 6)}@example.test`,
      role: "admin",
      branchId: null,
    }),
  });

describe("per-capability stop at the mutation point (doc 61)", () => {
  it("pausing auth.privileged_invites blocks the direct API even for a security admin", async () => {
    const id = await insertUser("cap-admin");
    const admin = actor(id, {
      roles: ["super_admin"],
      twoFactorEnabled: true,
      mfaAssured: true,
      mfaVerifiedAt: Date.now(),
    });
    const paused = await createInvite(
      ctx(inviteReq(), admin, { CAPABILITY_PAUSES: "auth.privileged_invites" }),
    );
    expect(paused.status).toBe(503);
    expect(await env.DB.prepare("SELECT count(*) n FROM privileged_invites").first()).toEqual({
      n: 0,
    });
    const ok = await createInvite(ctx(inviteReq(), admin));
    expect(ok.status).toBe(201);
  });

  it("capability view is admin-only and contains no secrets", async () => {
    expect((await listCapabilities(ctx(new Request(ORIGIN), null))).status).toBe(401);
    const id = await insertUser("cap-cust");
    expect((await listCapabilities(ctx(new Request(ORIGIN), actor(id)))).status).toBe(403);
    const admin = actor(id, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: true });
    const res = await listCapabilities(
      ctx(new Request(ORIGIN), admin, { CAPABILITY_PAUSES: "typo.key" }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      capabilities: { key: string; state: string }[];
      warnings: string[];
    };
    expect(body.capabilities.find((c) => c.key === "auth.email_password")?.state).toBe("Enabled");
    expect(body.warnings).toEqual(["Unknown capability in CAPABILITY_PAUSES: typo.key"]);
    expect(JSON.stringify(body)).not.toMatch(/local-test-secret|BETTER_AUTH_SECRET/);
  });
});
