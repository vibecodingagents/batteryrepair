import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import {
  assignToSelf,
  completeTask,
  getLeadDetail,
  inboxSummary,
  LeadCrmError,
  listInbox,
  logContactAttempt,
  revealContact,
  transitionLead,
} from "../../src/domains/leads/crm";
import { submitEnquiry } from "../../src/domains/leads/intake";
import { SERVICE_NOTICE_VERSION } from "../../src/domains/leads/rules";
import { parseServerConfig } from "../../src/lib/env";
import { seedCatalogue } from "../helpers/catalogue-fixtures";
import { actor, insertUser } from "../helpers/fixtures";

const config = () => parseServerConfig(env as unknown as Record<string, unknown>);
let seq = 0;
async function newLead(over: Record<string, unknown> = {}, phone?: string) {
  seq++;
  const r = await submitEnquiry(
    env.DB,
    config(),
    {
      kind: "repair",
      idempotencyKey: crypto.randomUUID(),
      categorySlug: "electric-scooters",
      symptom: "not_charging",
      safety: { heat: false, smoke: false, swelling: false, water: false, fire: false },
      stateSlug: "karnataka",
      citySlug: "bangalore",
      serviceMode: "workshop",
      preferredWindow: "asap",
      name: "Demo Person",
      phone: phone ?? `97${String(10000000 + seq).slice(-8)}`,
      email: "demo.person@example.test",
      noticeAccepted: true,
      noticeVersion: SERVICE_NOTICE_VERSION,
      marketingOptIn: false,
      referralInterest: false,
      website: "",
      ...over,
    },
    { ip: `203.0.113.${seq}`, actor: null, guestToken: null },
  );
  if (!r.ok) throw new Error(`intake failed: ${r.code}`);
  return r.reference;
}
const code = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => (e instanceof LeadCrmError ? e.code : String(e)),
  );
const version = async (ref: string) =>
  (await env.DB.prepare("SELECT version FROM leads WHERE reference = ?")
    .bind(ref)
    .first<{ version: number }>())!.version;

let staff: ReturnType<typeof actor>;
let noPerm: ReturnType<typeof actor>;
let noMfa: ReturnType<typeof actor>;

beforeAll(async () => {
  await seedCatalogue();
  const [a, b] = await Promise.all([insertUser("intake"), insertUser("other")]);
  await env.DB.prepare(
    "INSERT INTO user_permissions (id,user_id,permission,active,created_at) VALUES (?,?,'leads.intake',1,0)",
  )
    .bind(crypto.randomUUID(), a)
    .run();
  staff = actor(a, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: true });
  noPerm = actor(b, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: true });
  noMfa = actor(a, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: false });
});

describe("lead inbox authorization (docs 09, 10)", () => {
  it("denies anonymous users, admins without the grant and sessions without MFA", async () => {
    const ref = await newLead();
    for (const who of [null, noPerm, noMfa]) {
      expect(await code(listInbox(env.DB, who, {}))).toBe("forbidden");
      expect(await code(getLeadDetail(env.DB, who, ref))).toBe("forbidden");
      expect(await code(revealContact(env.DB, who, ref, "req"))).toBe("forbidden");
      expect(
        await code(
          transitionLead(env.DB, who, { reference: ref, to: "qualified", version: 1 }, "req"),
        ),
      ).toBe("forbidden");
      expect(
        await code(
          logContactAttempt(
            env.DB,
            who,
            { reference: ref, channel: "phone", outcome: "connected" },
            "req",
          ),
        ),
      ).toBe("forbidden");
    }
  });

  it("masks contact data in the list and detail; reveal is audited", async () => {
    const ref = await newLead();
    const rows = await listInbox(env.DB, staff, { reference: ref });
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(/\+919|demo\.person@/);
    const detail = await getLeadDetail(env.DB, staff, ref);
    expect(detail!.contact.maskedPhone).toMatch(/^\+91 ••••• \d{3}$/);
    expect(detail!.contact.maskedEmail).toBe("d•••@example.test");
    const leadId = detail!.id;
    const before = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM audit_events WHERE resource_id = ? AND action = 'lead.contact_revealed'",
    )
      .bind(leadId)
      .first<{ n: number }>();
    const full = await revealContact(env.DB, staff, ref, "req-reveal");
    expect(full.phone).toMatch(/^\+919/);
    expect(full.email).toBe("demo.person@example.test");
    const after = await env.DB.prepare(
      "SELECT COUNT(*) AS n, MAX(actor_id) AS who FROM audit_events WHERE resource_id = ? AND action = 'lead.contact_revealed'",
    )
      .bind(leadId)
      .first<{ n: number; who: string }>();
    expect(after!.n).toBe(before!.n + 1);
    expect(after!.who).toBe(staff.userId);
  });
});

describe("lead lifecycle", () => {
  it("applies only reviewed transitions with optimistic versions and full history", async () => {
    const ref = await newLead();
    expect(
      await code(transitionLead(env.DB, staff, { reference: ref, to: "won", version: 1 }, "r")),
    ).toBe("transition_not_allowed");
    expect(
      await code(
        transitionLead(env.DB, staff, { reference: ref, to: "qualified", version: 1 }, "r"),
      ),
    ).toBe("ok");
    // Stale form (old version) is rejected.
    expect(
      await code(
        transitionLead(env.DB, staff, { reference: ref, to: "in_house", version: 1 }, "r"),
      ),
    ).toBe("stale");
    expect(
      await code(
        transitionLead(env.DB, staff, { reference: ref, to: "in_house", version: 2 }, "r"),
      ),
    ).toBe("ok");
    const d = await getLeadDetail(env.DB, staff, ref);
    expect(d!.status).toBe("in_house");
    expect(d!.events.filter((e) => e.type === "lead.status_changed").map((e) => e.to)).toEqual([
      "in_house",
      "qualified",
    ]);
    // Referral routing is not available until VENDOR-REFERRALS is released.
    expect(d!.allowedTransitions).not.toContain("referral_pending");
  });

  it("serializes concurrent changes: exactly one wins per version", async () => {
    const ref = await newLead();
    const results = await Promise.all([
      code(transitionLead(env.DB, staff, { reference: ref, to: "qualified", version: 1 }, "a")),
      code(transitionLead(env.DB, staff, { reference: ref, to: "needs_info", version: 1 }, "b")),
      code(
        transitionLead(
          env.DB,
          staff,
          { reference: ref, to: "spam", version: 1, reason: "test" },
          "c",
        ),
      ),
    ]);
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(results.filter((r) => r === "stale")).toHaveLength(2);
    expect(await version(ref)).toBe(2);
  });

  it("requires reasons for lost, spam and reopen; cancels open tasks when closed", async () => {
    const ref = await newLead();
    expect(
      await code(transitionLead(env.DB, staff, { reference: ref, to: "lost", version: 1 }, "r")),
    ).toBe("invalid");
    expect(
      await code(transitionLead(env.DB, staff, { reference: ref, to: "spam", version: 1 }, "r")),
    ).toBe("invalid");
    expect(
      await code(
        transitionLead(
          env.DB,
          staff,
          { reference: ref, to: "lost", version: 1, lostReason: "unreachable" },
          "r",
        ),
      ),
    ).toBe("ok");
    const d = await getLeadDetail(env.DB, staff, ref);
    expect(d!.lostReason).toBe("unreachable");
    expect(d!.tasks.every((t) => t.state === "cancelled")).toBe(true);
    expect(
      await code(transitionLead(env.DB, staff, { reference: ref, to: "new", version: 2 }, "r")),
    ).toBe("invalid");
    expect(
      await code(
        transitionLead(
          env.DB,
          staff,
          { reference: ref, to: "new", version: 2, reason: "Customer called back" },
          "r",
        ),
      ),
    ).toBe("ok");
    expect((await getLeadDetail(env.DB, staff, ref))!.lostReason).toBeNull();
  });

  it("marks duplicates only against an existing non-duplicate lead and surfaces same-phone candidates", async () => {
    const phone = "9555500001";
    const original = await newLead({}, phone);
    const dup = await newLead({}, phone);
    const d = await getLeadDetail(env.DB, staff, dup);
    expect(d!.possibleDuplicates.map((p) => p.reference)).toContain(original);
    expect(
      await code(
        transitionLead(env.DB, staff, { reference: dup, to: "duplicate", version: 1 }, "r"),
      ),
    ).toBe("invalid");
    expect(
      await code(
        transitionLead(
          env.DB,
          staff,
          { reference: dup, to: "duplicate", version: 1, duplicateOf: dup },
          "r",
        ),
      ),
    ).toBe("invalid");
    expect(
      await code(
        transitionLead(
          env.DB,
          staff,
          { reference: dup, to: "duplicate", version: 1, duplicateOf: "BR-ZZZZZZZZ" },
          "r",
        ),
      ),
    ).toBe("invalid");
    expect(
      await code(
        transitionLead(
          env.DB,
          staff,
          { reference: dup, to: "duplicate", version: 1, duplicateOf: original },
          "r",
        ),
      ),
    ).toBe("ok");
    expect((await getLeadDetail(env.DB, staff, dup))!.duplicateOfReference).toBe(original);
  });

  it("assigns to self without resetting the first-attempt clock", async () => {
    const ref = await newLead();
    expect(await code(assignToSelf(env.DB, staff, { reference: ref, version: 1 }, "r"))).toBe("ok");
    expect(await code(assignToSelf(env.DB, staff, { reference: ref, version: 2 }, "r"))).toBe(
      "stale",
    );
    const d = await getLeadDetail(env.DB, staff, ref);
    expect(d!.owner?.id).toBe(staff.userId);
    expect(d!.tasks.find((t) => t.kind === "first_contact")!.state).toBe("open");
  });
});

describe("contact attempts, tasks and SLA metric (doc 17)", () => {
  it("first attempt completes first contact; no answer schedules one follow-up", async () => {
    const ref = await newLead();
    await logContactAttempt(
      env.DB,
      staff,
      { reference: ref, channel: "phone", outcome: "no_answer" },
      "r",
    );
    await logContactAttempt(
      env.DB,
      staff,
      { reference: ref, channel: "phone", outcome: "voicemail" },
      "r",
    );
    const d = await getLeadDetail(env.DB, staff, ref);
    expect(d!.attempts).toHaveLength(2);
    expect(d!.tasks.find((t) => t.kind === "first_contact")!.state).toBe("done");
    const follow = d!.tasks.filter((t) => t.kind === "follow_up");
    expect(follow).toHaveLength(1);
    // First-contact tasks cannot be ticked off without an attempt.
    const first = d!.tasks.find((t) => t.kind === "first_contact")!;
    expect(await code(completeTask(env.DB, staff, { reference: ref, taskId: first.id }, "r"))).toBe(
      "transition_not_allowed",
    );
    expect(
      await code(completeTask(env.DB, staff, { reference: ref, taskId: follow[0]!.id }, "r")),
    ).toBe("ok");
    expect(
      await code(completeTask(env.DB, staff, { reference: ref, taskId: follow[0]!.id }, "r")),
    ).toBe("transition_not_allowed");
  });

  it("refuses attempts on closed leads and tasks from another lead", async () => {
    const a = await newLead();
    const b = await newLead();
    await transitionLead(
      env.DB,
      staff,
      { reference: a, to: "spam", version: 1, reason: "test" },
      "r",
    );
    expect(
      await code(
        logContactAttempt(
          env.DB,
          staff,
          { reference: a, channel: "phone", outcome: "connected" },
          "r",
        ),
      ),
    ).toBe("transition_not_allowed");
    await logContactAttempt(
      env.DB,
      staff,
      { reference: b, channel: "phone", outcome: "no_answer" },
      "r",
    );
    const task = (await getLeadDetail(env.DB, staff, b))!.tasks.find(
      (t) => t.kind === "follow_up",
    )!;
    expect(await code(completeTask(env.DB, staff, { reference: a, taskId: task.id }, "r"))).toBe(
      "transition_not_allowed",
    );
  });

  it("reports p50/p90 first-attempt durations per canonical lead, excluding spam and duplicates", async () => {
    const cohortStart = Date.now() + 10_000_000; // isolated future cohort
    const mk = async (receivedOffset: number, attemptOffset: number | null, status = "new") => {
      const ref = await newLead();
      const id = (await env.DB.prepare("SELECT id FROM leads WHERE reference = ?")
        .bind(ref)
        .first<{ id: string }>())!.id;
      await env.DB.prepare(
        "UPDATE leads SET lead_received_at = ?, status = ? , duplicate_of = CASE WHEN ? = 'duplicate' THEN id ELSE NULL END WHERE id = ?",
      )
        .bind(cohortStart + receivedOffset, status, status, id)
        .run();
      if (attemptOffset !== null)
        await env.DB.prepare(
          "INSERT INTO lead_contact_attempts (id, lead_id, actor_id, channel, outcome, occurred_at) VALUES (?, ?, ?, 'phone', 'connected', ?)",
        )
          .bind(crypto.randomUUID(), id, staff.userId, cohortStart + receivedOffset + attemptOffset)
          .run();
    };
    await mk(0, 10 * 60_000);
    await mk(1000, 20 * 60_000);
    await mk(2000, 30 * 60_000);
    await mk(3000, 120 * 60_000);
    await mk(4000, null); // awaiting
    await mk(5000, 1, "spam");
    await mk(6000, 1, "duplicate");
    const s = await inboxSummary(env.DB, staff, { cohortStart, now: cohortStart + 86400_000 });
    expect(s.firstAttempt).toEqual({
      sample: 4,
      p50Ms: 20 * 60_000,
      p90Ms: 120 * 60_000,
      awaiting: 1,
    });
  });
});
