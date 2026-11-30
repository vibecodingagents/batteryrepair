import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  createGuestSession,
  grantGuestAccess,
  guestMay,
  resolveGuestSession,
  rotateGuestSession,
} from "../../src/domains/identity/guest";

const booking = {
  resourceType: "booking" as const,
  resourceId: "booking-1",
  action: "view_confirmation" as const,
};

describe("guest sessions and grants (doc 50 §6)", () => {
  it("stores only a hash and resolves the live session", async () => {
    const s = await createGuestSession(env.DB);
    const row = await env.DB.prepare("SELECT token_hash FROM guest_sessions WHERE id = ?")
      .bind(s.id)
      .first<{ token_hash: string }>();
    expect(row?.token_hash).not.toBe(s.token);
    expect(await resolveGuestSession(env.DB, s.token)).toMatchObject({ id: s.id });
    expect(await resolveGuestSession(env.DB, "not-a-token")).toBeNull();
  });

  it("grants are exact: other guests, other resources, other actions and guessed tokens are denied", async () => {
    const a = await createGuestSession(env.DB);
    const b = await createGuestSession(env.DB);
    await grantGuestAccess(env.DB, a.id, booking);
    expect(await guestMay(env.DB, a.token, booking)).toBe(true);
    expect(await guestMay(env.DB, b.token, booking)).toBe(false);
    expect(await guestMay(env.DB, a.token, { ...booking, resourceId: "booking-2" })).toBe(false);
    expect(await guestMay(env.DB, a.token, { ...booking, action: "create_payment" })).toBe(false);
    expect(await guestMay(env.DB, "0".repeat(64), booking)).toBe(false);
    expect(await guestMay(env.DB, null, booking)).toBe(false);
  });

  it("expired grants, expired sessions and revoked sessions are denied", async () => {
    const t0 = Date.now();
    const s = await createGuestSession(env.DB, t0);
    await grantGuestAccess(env.DB, s.id, { ...booking, ttlMs: 1000 }, t0);
    expect(await guestMay(env.DB, s.token, booking, t0 + 500)).toBe(true);
    expect(await guestMay(env.DB, s.token, booking, t0 + 2000)).toBe(false);
    await grantGuestAccess(env.DB, s.id, booking, t0);
    expect(await guestMay(env.DB, s.token, booking, t0 + 25 * 3600_000)).toBe(false);
    await env.DB.prepare("UPDATE guest_sessions SET revoked_at = ? WHERE id = ?")
      .bind(t0, s.id)
      .run();
    expect(await guestMay(env.DB, s.token, booking, t0 + 1)).toBe(false);
  });

  it("rotation invalidates the old token and moves grants to the new one", async () => {
    const s = await createGuestSession(env.DB);
    await grantGuestAccess(env.DB, s.id, booking);
    const r = await rotateGuestSession(env.DB, s.id);
    expect(await guestMay(env.DB, s.token, booking)).toBe(false);
    expect(await guestMay(env.DB, r.token, booking)).toBe(true);
  });

  it("rejects unknown resource types and actions at the database", async () => {
    const s = await createGuestSession(env.DB);
    await expect(
      env.DB.prepare(
        "INSERT INTO guest_resource_grants (id, session_id, resource_type, resource_id, permitted_action, expires_at, created_at) VALUES ('g', ?, 'invoice', 'x', 'view_confirmation', 1, 1)",
      )
        .bind(s.id)
        .run(),
    ).rejects.toThrow(/CHECK/);
  });
});
