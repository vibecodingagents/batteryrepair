import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import {
  acceptPrivilegedInvite,
  completeOwnerSetup,
  createOwnerSetupGrant,
  createPrivilegedInvite,
  listPendingForActor,
  revokePrivilegedInvite,
} from "../../src/domains/identity/setup";
import { decidePortalAccess } from "../../src/domains/identity/policy";
import { DESIRED_DEFAULTS } from "../../src/domains/auth-policy/policy";
import { AuthClient, ORIGIN } from "../helpers/auth-client";
import { actorFor, enrolledClient, PASSWORD, signUpAndVerify } from "../helpers/enroll";
import { totpFromUri } from "../helpers/totp";

const ctx = { environmentOrigin: ORIGIN, requestId: "req-test" };

describe("first-owner setup (doc 29)", () => {
  it("refuses incomplete identities, wrong targets and wrong environments", async () => {
    await createOwnerSetupGrant(env.DB, {
      email: "owner@example.test",
      environmentOrigin: ORIGIN,
      createdByRef: "test-operator",
    });

    expect(await completeOwnerSetup(env.DB, null, ctx)).toEqual({
      ok: false,
      reason: "not_signed_in",
    });

    // Verified email + password only: no TOTP yet.
    const { client } = await signUpAndVerify("owner@example.test");
    await client.post("/sign-in/email", { email: "owner@example.test", password: PASSWORD });
    expect(await completeOwnerSetup(env.DB, await actorFor(client), ctx)).toEqual({
      ok: false,
      reason: "mfa_enrollment_required",
    });

    // Someone else, fully enrolled, cannot use the owner's grant.
    const other = await enrolledClient("intruder@example.test");
    expect(await completeOwnerSetup(env.DB, await actorFor(other.client), ctx)).toEqual({
      ok: false,
      reason: "no_matching_grant",
    });

    // Correct person, wrong environment origin.
    const enable = await client.post<{ totpURI: string }>("/two-factor/enable", {
      password: PASSWORD,
    });
    await client.post("/two-factor/verify-totp", { code: await totpFromUri(enable.data.totpURI) });
    expect(
      await completeOwnerSetup(env.DB, await actorFor(client), {
        ...ctx,
        environmentOrigin: "https://other.example",
      }),
    ).toEqual({ ok: false, reason: "no_matching_grant" });
    expect(
      await env.DB.prepare(
        "SELECT count(*) n FROM role_memberships WHERE role = 'super_admin'",
      ).first(),
    ).toEqual({ n: 0 });

    // Stale MFA (> 10 min) is not enough.
    await env.DB.prepare("UPDATE session_assurance SET verified_at = verified_at - 3600000").run();
    expect(await completeOwnerSetup(env.DB, await actorFor(client), ctx)).toEqual({
      ok: false,
      reason: "recent_mfa_required",
    });
  });

  it("activates exactly one owner atomically; replays, races and new grants fail afterwards", async () => {
    const { client, userId } = await enrolledClient("first-owner@example.test");
    // Grant created after enrollment is fine: binding is to the verified email.
    await env.DB.prepare(
      "UPDATE owner_setup_grants SET status = 'revoked' WHERE status = 'pending'",
    ).run();
    expect(
      await createOwnerSetupGrant(env.DB, {
        email: "First-Owner@example.test",
        environmentOrigin: ORIGIN,
        createdByRef: "op",
      }),
    ).toHaveProperty("id");
    expect(
      await createOwnerSetupGrant(env.DB, {
        email: "x@example.test",
        environmentOrigin: ORIGIN,
        createdByRef: "op",
      }),
    ).toEqual({ error: "pending_grant_exists" });

    const actor = await actorFor(client);
    const results = await Promise.all([
      completeOwnerSetup(env.DB, actor, ctx),
      completeOwnerSetup(env.DB, actor, ctx),
      completeOwnerSetup(env.DB, actor, ctx),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);

    const membership = await env.DB.prepare(
      "SELECT role, active FROM role_memberships WHERE user_id = ?",
    )
      .bind(userId)
      .all();
    expect(membership.results).toEqual([{ role: "super_admin", active: 1 }]);
    expect(
      await env.DB.prepare("SELECT owner_user_id FROM environment_initialization").first(),
    ).toEqual({ owner_user_id: userId });
    expect(
      await env.DB.prepare(
        "SELECT count(*) n FROM audit_events WHERE action = 'owner_setup.completed'",
      ).first(),
    ).toEqual({ n: 1 });
    expect(decidePortalAccess(await actorFor(client), "admin")).toEqual({ allow: true });

    // Setup can never be reopened, even by a new grant or a direct edit.
    expect(
      await createOwnerSetupGrant(env.DB, {
        email: "late@example.test",
        environmentOrigin: ORIGIN,
        createdByRef: "op",
      }),
    ).toEqual({ error: "already_initialized" });
    await expect(env.DB.prepare("DELETE FROM environment_initialization").run()).rejects.toThrow(
      /immutable/,
    );
    await expect(
      env.DB.prepare("UPDATE environment_initialization SET owner_user_id = 'x'").run(),
    ).rejects.toThrow(/immutable/);
    expect(await completeOwnerSetup(env.DB, await actorFor(client), ctx)).toEqual({
      ok: false,
      reason: "already_initialized",
    });
  });
});

describe("privileged invites", () => {
  let admin: Awaited<ReturnType<typeof enrolledClient>>;
  beforeEach(async () => {
    admin = await enrolledClient(`admin-${crypto.randomUUID().slice(0, 8)}@example.test`);
  });

  it("invitee must verify email and enroll TOTP; invite is single-use and email-bound", async () => {
    const adminActor = (await actorFor(admin.client))!;
    const email = `staff-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const now = Date.now();
    await env.DB.prepare(
      "INSERT INTO states (id,name,slug,type,publish_status,is_demo,created_at,updated_at) VALUES ('st1','S','s-one','state','draft',1,0,0) ON CONFLICT DO NOTHING",
    ).run();
    await env.DB.prepare(
      "INSERT INTO cities (id,state_id,name,slug,publish_status,is_demo,created_at,updated_at) VALUES ('ct1','st1','C','c-one','draft',1,0,0) ON CONFLICT DO NOTHING",
    ).run();
    await env.DB.prepare(
      "INSERT INTO branches (id,city_id,name,active,is_demo,created_at,updated_at) VALUES ('00000000-0000-4000-8000-0000000000b1','ct1','B',0,1,?,?) ON CONFLICT DO NOTHING",
    )
      .bind(now, now)
      .run();
    const branchId = "00000000-0000-4000-8000-0000000000b1";

    const invite = await createPrivilegedInvite(
      env.DB,
      adminActor,
      { email, role: "staff", branchId },
      { requestId: "r" },
    );
    expect(invite).toHaveProperty("id");
    expect(
      await createPrivilegedInvite(
        env.DB,
        adminActor,
        { email, role: "staff", branchId },
        { requestId: "r" },
      ),
    ).toEqual({ error: "duplicate_pending" });
    const inviteId = (invite as { id: string }).id;

    // Invited email can sign up even if customer sign-up were off.
    await env.DB.prepare("UPDATE auth_policy SET flags_json = ? WHERE id = 'singleton'")
      .bind(JSON.stringify({ ...DESIRED_DEFAULTS, auth_email_password: false }))
      .run();
    const blockedStranger = await new AuthClient().post("/sign-up/email", {
      email: "stranger@example.test",
      password: PASSWORD,
      name: "S",
    });
    expect(blockedStranger.status).toBe(403);
    const { client } = await signUpAndVerify(email);
    await env.DB.prepare("UPDATE auth_policy SET flags_json = ? WHERE id = 'singleton'")
      .bind(JSON.stringify(DESIRED_DEFAULTS))
      .run();

    await client.post("/sign-in/email", { email, password: PASSWORD });
    expect(
      await acceptPrivilegedInvite(env.DB, await actorFor(client), inviteId, { requestId: "r" }),
    ).toEqual({ ok: false, reason: "mfa_enrollment_required" });
    expect(
      (await listPendingForActor(env.DB, await actorFor(client), ORIGIN)).invites.map((i) => i.id),
    ).toEqual([inviteId]);

    const enable = await client.post<{ totpURI: string }>("/two-factor/enable", {
      password: PASSWORD,
    });
    await client.post("/two-factor/verify-totp", { code: await totpFromUri(enable.data.totpURI) });

    // The admin (different email) cannot accept the staff invite.
    expect(await acceptPrivilegedInvite(env.DB, adminActor, inviteId, { requestId: "r" })).toEqual({
      ok: false,
      reason: "no_matching_grant",
    });

    const results = await Promise.all(
      [1, 2].map(async () =>
        acceptPrivilegedInvite(env.DB, await actorFor(client), inviteId, { requestId: "r" }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const actor = await actorFor(client);
    expect(actor?.memberships).toEqual([{ role: "staff", branchId }]);
    expect(decidePortalAccess(actor, "staff")).toEqual({ allow: true });
    expect(decidePortalAccess(actor, "admin")).toEqual({ allow: false, reason: "forbidden" });
  });

  it("expired and revoked invites cannot be accepted", async () => {
    const adminActor = (await actorFor(admin.client))!;
    const e1 = `exp-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const inv = (await createPrivilegedInvite(
      env.DB,
      adminActor,
      { email: e1, role: "admin", branchId: null },
      { requestId: "r" },
    )) as { id: string };
    await env.DB.prepare("UPDATE privileged_invites SET expires_at = 1 WHERE id = ?")
      .bind(inv.id)
      .run();
    const invitee = await enrolledClient(e1);
    expect(
      await acceptPrivilegedInvite(env.DB, await actorFor(invitee.client), inv.id, {
        requestId: "r",
      }),
    ).toEqual({ ok: false, reason: "no_matching_grant" });

    const inv2 = (await createPrivilegedInvite(
      env.DB,
      adminActor,
      { email: e1, role: "admin", branchId: null },
      { requestId: "r" },
    )) as { id: string };
    expect(await revokePrivilegedInvite(env.DB, adminActor, inv2.id, { requestId: "r" })).toBe(
      true,
    );
    expect(await revokePrivilegedInvite(env.DB, adminActor, inv2.id, { requestId: "r" })).toBe(
      false,
    );
    expect(
      await acceptPrivilegedInvite(env.DB, await actorFor(invitee.client), inv2.id, {
        requestId: "r",
      }),
    ).toEqual({ ok: false, reason: "no_matching_grant" });
    expect((await actorFor(invitee.client))?.memberships).toEqual([]);
  });

  it("step-up TOTP on an existing session refreshes recent MFA", async () => {
    await env.DB.prepare("UPDATE session_assurance SET verified_at = 1").run();
    const before = await actorFor(admin.client);
    expect(before?.mfaVerifiedAt).toBe(1);
    const res = await admin.client.post("/two-factor/verify-totp", {
      code: await totpFromUri(admin.totpURI),
    });
    expect(res.status).toBe(200);
    const after = await actorFor(admin.client);
    expect(after?.mfaAssured).toBe(true);
    expect(after!.mfaVerifiedAt!).toBeGreaterThan(Date.now() - 60_000);
  });
});
