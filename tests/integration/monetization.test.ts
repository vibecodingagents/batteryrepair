import { env } from "cloudflare:test";
import type { APIContext } from "astro";
import { beforeEach, describe, expect, it } from "vitest";
import { MONETIZATION_DEFAULTS } from "../../src/domains/monetization/policy";
import {
  loadMonetization,
  MonetizationChangeRejected,
  pauseMonetization,
  savePreferences,
} from "../../src/domains/monetization/repository";
import { parseServerConfig } from "../../src/lib/env";
import {
  GET as getSettings,
  PATCH as patchSettings,
} from "../../src/pages/api/v1/admin/monetization/settings";
import { POST as pause } from "../../src/pages/api/v1/admin/monetization/pause";
import { POST as resume } from "../../src/pages/api/v1/admin/monetization/resume";
import { POST as activate } from "../../src/pages/api/v1/admin/monetization/activate";
import { POST as readinessCheck } from "../../src/pages/api/v1/admin/monetization/readiness/check";
import { GET as publicPolicy } from "../../src/pages/api/v1/monetization/policy";
import { actor, insertUser } from "../helpers/fixtures";
import { ORIGIN } from "../helpers/auth-client";

const ctx = (request: Request, a: ReturnType<typeof actor> | null): APIContext =>
  ({
    request,
    url: new URL(request.url),
    params: {},
    locals: {
      actor: a,
      config: parseServerConfig(env as unknown as Record<string, unknown>),
      requestId: "req",
      session: null,
    },
  }) as unknown as APIContext;
const req = (path: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

async function reset() {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM idempotency_keys"),
    env.DB.prepare(
      "INSERT INTO monetization_settings (id, schema_version, revision, desired_flags_json, updated_by, updated_at) VALUES ('singleton',1,1,?, 't', 0) ON CONFLICT(id) DO UPDATE SET desired_flags_json = excluded.desired_flags_json, revision = (SELECT coalesce(max(new_revision),0) + 1 FROM monetization_policy_history)",
    ).bind(JSON.stringify(MONETIZATION_DEFAULTS)),
  ]);
  return (await loadMonetization(env.DB)).revision;
}

let rev: number;
let ids: { sec: string; admin: string; staff: string; cust: string };
const sec = (recent = true) =>
  actor(ids.sec, {
    roles: ["super_admin"],
    twoFactorEnabled: true,
    mfaAssured: true,
    mfaVerifiedAt: recent ? Date.now() : Date.now() - 3600_000,
  });
const admin = () =>
  actor(ids.admin, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: true });

beforeEach(async () => {
  rev = await reset();
  ids = {
    sec: await insertUser("m-sec"),
    admin: await insertUser("m-admin"),
    staff: await insertUser("m-staff"),
    cust: await insertUser("m-cust"),
  };
});

describe("seeded defaults and fail-closed loading", () => {
  it("migration seeds every channel off", async () => {
    const res = await getSettings(ctx(req("/api/v1/admin/monetization/settings", "GET"), admin()));
    const view = (await res.json()) as {
      status: string;
      channels: { channel: string; desired: boolean; effective: boolean }[];
    };
    expect(view.status).toBe("Off");
    expect(view.channels.every((c) => !c.desired && !c.effective)).toBe(true);
    const placements = await env.DB.prepare(
      "SELECT enabled, provider_slot_id FROM monetization_placements",
    ).all();
    expect(placements.results.every((p) => p.enabled === 0 && p.provider_slot_id === null)).toBe(
      true,
    );
  });

  it("invalid stored settings fail closed (503), never default to on", async () => {
    await env.DB.prepare(
      "UPDATE monetization_settings SET desired_flags_json = '{\"adsense_enabled\":true}'",
    ).run();
    expect((await getSettings(ctx(req("/x", "GET"), admin()))).status).toBe(503);
  });
});

describe("permissions (doc 52)", () => {
  it("customers, staff and unassured admins are denied; admins may read and pause only", async () => {
    expect((await getSettings(ctx(req("/x", "GET"), null))).status).toBe(401);
    expect((await getSettings(ctx(req("/x", "GET"), actor(ids.cust)))).status).toBe(403);
    expect(
      (
        await getSettings(
          ctx(
            req("/x", "GET"),
            actor(ids.staff, { roles: ["staff"], twoFactorEnabled: true, mfaAssured: true }),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await getSettings(
          ctx(
            req("/x", "GET"),
            actor(ids.admin, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: false }),
          ),
        )
      ).status,
    ).toBe(403);
    expect((await getSettings(ctx(req("/x", "GET"), admin()))).status).toBe(200);
    const patch = req(
      "/x",
      "PATCH",
      { expectedRevision: rev, changes: { sidebar_banner: false }, reason: "tidy layout" },
      { "idempotency-key": crypto.randomUUID() },
    );
    expect((await patchSettings(ctx(patch, admin()))).status).toBe(403);
    const stale = req(
      "/x",
      "PATCH",
      { expectedRevision: rev, changes: { sidebar_banner: false }, reason: "tidy layout" },
      { "idempotency-key": crypto.randomUUID() },
    );
    expect((await patchSettings(ctx(stale, sec(false)))).status).toBe(403);
    expect(
      (await pause(ctx(req("/x", "POST", { scope: "all", reason: "incident" }), admin()))).status,
    ).toBe(200);
  });
});

describe("revisioned preferences, protected switches and history", () => {
  it("saves preferences atomically with history and idempotent replay", async () => {
    const key = crypto.randomUUID();
    const body = {
      expectedRevision: rev,
      changes: { sidebar_banner: false },
      reason: "Sidebar crowds CTA",
    };
    const res = await patchSettings(
      ctx(req("/x", "PATCH", body, { "idempotency-key": key }), sec()),
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { revision: number }).revision).toBe(rev + 1);
    const replay = await patchSettings(
      ctx(req("/x", "PATCH", body, { "idempotency-key": key }), sec()),
    );
    expect(((await replay.json()) as { replayed?: boolean }).replayed).toBe(true);
    expect((await loadMonetization(env.DB)).revision).toBe(rev + 1);
    expect(
      await env.DB.prepare(
        "SELECT action, reason FROM monetization_policy_history WHERE new_revision = ?",
      )
        .bind(rev + 1)
        .first(),
    ).toEqual({ action: "save", reason: "Sidebar crowds CTA" });
    await expect(env.DB.prepare("DELETE FROM monetization_policy_history").run()).rejects.toThrow(
      /append-only/,
    );
  });

  it("rejects channel switches, pause flag, deferred formats and unknown keys via PATCH", async () => {
    const attempt = (changes: Record<string, boolean>) =>
      savePreferences(env.DB, {
        expectedRevision: rev,
        changes,
        actorId: ids.sec,
        reason: "try",
        requestId: "r",
        idempotencyKey: crypto.randomUUID(),
      }).catch((e: MonetizationChangeRejected) => e.code);
    expect(await attempt({ adsense_enabled: true })).toBe("protected_key");
    expect(await attempt({ affiliate_enabled: true })).toBe("protected_key");
    expect(await attempt({ monetization_paused: true })).toBe("protected_key");
    expect(await attempt({ auto_ads: true })).toBe("deferred_format");
    expect(await attempt({ evil: true } as Record<string, boolean>)).toBe("invalid_change");
    expect(await attempt({ blog_ads: true })).toBe("no_change");
  });

  it("concurrent saves: exactly one wins, loser cannot write a success audit", async () => {
    const save = () =>
      savePreferences(env.DB, {
        expectedRevision: rev,
        changes: { sidebar_banner: false },
        actorId: ids.sec,
        reason: "race",
        requestId: "r",
        idempotencyKey: crypto.randomUUID(),
      });
    const results = await Promise.allSettled([save(), save(), save()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      await env.DB.prepare(
        "SELECT count(*) n FROM monetization_policy_history WHERE new_revision = ?",
      )
        .bind(rev + 1)
        .first(),
    ).toEqual({ n: 1 });
  });
});

describe("pause, resume and activation", () => {
  it("pause is idempotent and wins against a concurrent preference edit", async () => {
    const [p] = await Promise.all([
      pauseMonetization(env.DB, {
        scope: "all",
        actorId: ids.admin,
        reason: "incident",
        requestId: "r",
      }),
      savePreferences(env.DB, {
        expectedRevision: rev,
        changes: { sidebar_banner: false },
        actorId: ids.sec,
        reason: "edit",
        requestId: "r",
        idempotencyKey: crypto.randomUUID(),
      }).catch(() => null),
    ]);
    expect(p.changed).toBe(true);
    expect((await loadMonetization(env.DB)).desired.monetization_paused).toBe(true);
    const again = await pauseMonetization(env.DB, {
      scope: "all",
      actorId: ids.admin,
      reason: "incident",
      requestId: "r",
    });
    expect(again.changed).toBe(false);
  });

  it("resume needs a security admin with recent MFA and the current revision", async () => {
    await pauseMonetization(env.DB, {
      scope: "all",
      actorId: ids.admin,
      reason: "incident",
      requestId: "r",
    });
    const current = (await loadMonetization(env.DB)).revision;
    expect(
      (
        await resume(
          ctx(
            req("/x", "POST", { expectedRevision: current, reason: "incident resolved" }),
            admin(),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await resume(
          ctx(
            req("/x", "POST", { expectedRevision: current - 1, reason: "incident resolved" }),
            sec(),
          ),
        )
      ).status,
    ).toBe(409);
    const ok = await resume(
      ctx(req("/x", "POST", { expectedRevision: current, reason: "incident resolved" }), sec()),
    );
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { status: string }).status).toBe("Off");
  });

  it("activation is refused for every channel because none is implemented", async () => {
    for (const channel of ["adsense", "sponsors", "affiliates", "adsense_reporting"]) {
      const res = await activate(
        ctx(
          req("/x", "POST", {
            channel,
            expectedRevision: rev,
            confirm: true,
            reason: "try to activate",
          }),
          sec(),
        ),
      );
      expect(res.status).toBe(422);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
        "channel_not_implemented",
      );
    }
    expect((await loadMonetization(env.DB)).desired.adsense_enabled).toBe(false);
  });

  it("readiness check never contacts a provider", async () => {
    const res = await readinessCheck(ctx(req("/x", "POST", {}), admin()));
    const body = (await res.json()) as {
      liveRequestMade: boolean;
      checks: { check: string; ok: boolean }[];
    };
    expect(body.liveRequestMade).toBe(false);
    expect(body.checks.find((c) => c.check === "adsense_adapter_implemented")?.ok).toBe(false);
  });
});

describe("public policy endpoint", () => {
  it("denies everything, never reflects input or exposes settings", async () => {
    for (const key of ["blog_article:ev-battery-care", "home:x", "<script>", ""]) {
      const res = await publicPolicy(
        ctx(
          new Request(`${ORIGIN}/api/v1/monetization/policy?contentKey=${encodeURIComponent(key)}`),
          null,
        ),
      );
      const body = (await res.json()) as { allowed: boolean; slots: unknown[] };
      expect(body.allowed).toBe(false);
      expect(body.slots).toEqual([]);
      expect(JSON.stringify(body)).not.toContain("<script>");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }
  });
});
