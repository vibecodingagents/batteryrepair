import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import {
  getCustomerRepair,
  loadDiagnosisAndQuotes,
} from "../../src/domains/workshop/quote-queries";
import { getRepairDetail } from "../../src/domains/workshop/queries";
import {
  createQuoteDraft,
  decideQuoteSelfService,
  executeAssistedDecision,
  expireQuote,
  publishDiagnosticReport,
  recordAssistedAuthorization,
  saveDiagnosticReport,
  sendQuote,
} from "../../src/domains/workshop/quotes";
import { seedCatalogue } from "../helpers/catalogue-fixtures";
import { actor, insertUser } from "../helpers/fixtures";
import { code, jobInDiagnosis, jobVersion, member, staffWith } from "../helpers/workshop";

const MGR = [
  "leads.intake",
  "repairs.manage",
  "repairs.diagnose",
  "quotes.manage",
  "asset.read",
  "asset.intake",
  "asset.hold.place",
  "asset.hold.release",
];
let mgr: ReturnType<typeof actor>;
let reviewer: ReturnType<typeof actor>;
let otherTech: ReturnType<typeof actor>;
let techId: string;
let customer: ReturnType<typeof actor>;
let otherCustomer: ReturnType<typeof actor>;

async function readyForQuote(cust: ReturnType<typeof actor> | null = null) {
  const ref = await jobInDiagnosis(mgr, techId, cust);
  await saveDiagnosticReport(
    env.DB,
    mgr,
    {
      bookingReference: ref,
      findings: "PRIVATE: cell group 3 imbalance",
      measurements: "PRIVATE: 48.1 V",
      recommendation: "repair",
      safetyDecision: "safe_to_proceed",
      customerSummary: "One section of the battery is weak and can be repaired.",
    },
    "t",
  );
  const j = await jobVersion(mgr, ref);
  await publishDiagnosticReport(
    env.DB,
    mgr,
    { bookingReference: ref, reportVersion: 1, jobVersion: j.version },
    "t",
  );
  return ref;
}
const ITEMS = [
  {
    kind: "labour" as const,
    description: "Battery section repair",
    quantity: 1,
    unitPaise: 250000,
  },
  { kind: "part" as const, description: "Replacement cell group", quantity: 2, unitPaise: 120000 },
];
async function sentQuote(cust: ReturnType<typeof actor> | null = null) {
  const ref = await readyForQuote(cust);
  await createQuoteDraft(env.DB, mgr, { bookingReference: ref, items: ITEMS }, "t");
  const j = await jobVersion(mgr, ref);
  await sendQuote(
    env.DB,
    mgr,
    { bookingReference: ref, quoteVersion: 1, rowVersion: 1, jobVersion: j.version, validDays: 7 },
    "t",
  );
  return ref;
}
async function quotesOf(ref: string) {
  const d = (await getRepairDetail(env.DB, mgr, ref))!;
  return loadDiagnosisAndQuotes(env.DB, { jobId: d.jobId!, bookingId: d.bookingId }, "staff");
}

beforeAll(async () => {
  await seedCatalogue();
  mgr = await staffWith("qmgr", MGR);
  reviewer = await staffWith("qrev", ["repairs.manage"]);
  techId = await insertUser("qtech");
  await member(techId, "technician", "b-1");
  otherTech = await staffWith("qdiag", ["repairs.diagnose"]);
  const c1 = await insertUser("qcust");
  const c2 = await insertUser("qcust2");
  customer = actor(c1);
  otherCustomer = actor(c2);
});

describe("diagnosis (doc 08)", () => {
  it("only the assigned technician or a manager writes reports; publishing freezes the version", async () => {
    const ref = await jobInDiagnosis(mgr, techId);
    const base = {
      bookingReference: ref,
      findings: "PRIVATE finding",
      recommendation: "repair" as const,
      safetyDecision: "safe_to_proceed" as const,
      customerSummary: "Repairable.",
    };
    expect(await code(saveDiagnosticReport(env.DB, otherTech, base, "t"))).toBe("forbidden");
    expect(await saveDiagnosticReport(env.DB, mgr, base, "t")).toEqual({ version: 1 });
    expect(
      await saveDiagnosticReport(
        env.DB,
        mgr,
        { ...base, customerSummary: "Repairable (revised)." },
        "t",
      ),
    ).toEqual({ version: 2 });
    // No quote before a published diagnosis.
    expect(
      await code(createQuoteDraft(env.DB, mgr, { bookingReference: ref, items: ITEMS }, "t")),
    ).toBe("transition_not_allowed");
    const j = await jobVersion(mgr, ref);
    await publishDiagnosticReport(
      env.DB,
      mgr,
      { bookingReference: ref, reportVersion: 2, jobVersion: j.version },
      "t",
    );
    expect((await jobVersion(mgr, ref)).status).toBe("quote_pending");
    await expect(
      env.DB.prepare(
        "UPDATE diagnostic_reports SET customer_summary = 'x' WHERE published_at IS NOT NULL",
      ).run(),
    ).rejects.toThrow();
  });
});

describe("versioned quotes", () => {
  it("allows one draft at a time; sending freezes content and moves the job to awaiting approval", async () => {
    const ref = await readyForQuote();
    await createQuoteDraft(env.DB, mgr, { bookingReference: ref, items: ITEMS }, "t");
    expect(
      await code(createQuoteDraft(env.DB, mgr, { bookingReference: ref, items: ITEMS }, "t")),
    ).toBe("conflict");
    expect(
      await code(createQuoteDraft(env.DB, reviewer, { bookingReference: ref, items: ITEMS }, "t")),
    ).toBe("forbidden");
    const j = await jobVersion(mgr, ref);
    await sendQuote(
      env.DB,
      mgr,
      {
        bookingReference: ref,
        quoteVersion: 1,
        rowVersion: 1,
        jobVersion: j.version,
        validDays: 7,
      },
      "t",
    );
    expect((await jobVersion(mgr, ref)).status).toBe("awaiting_approval");
    const q = (await quotesOf(ref)).quotes[0]!;
    expect(q).toMatchObject({ quoteVersion: 1, status: "sent", totalPaise: 490000 });
    expect(q.snapshotHash).toMatch(/^[0-9a-f]{64}$/);
    await expect(
      env.DB.prepare("UPDATE repair_quotes SET total_paise = 1 WHERE status = 'sent'").run(),
    ).rejects.toThrow();
    await expect(
      env.DB.prepare(
        "UPDATE quote_items SET unit_paise = 1, amount_paise = quantity WHERE quote_id IN (SELECT id FROM repair_quotes WHERE status = 'sent')",
      ).run(),
    ).rejects.toThrow();
  });

  it("rejects invalid item amounts", async () => {
    const ref = await readyForQuote();
    for (const bad of [
      [],
      [{ ...ITEMS[0]!, quantity: 0 }],
      [{ ...ITEMS[0]!, unitPaise: -1 }],
      [{ ...ITEMS[0]!, unitPaise: 1.5 }],
      [{ ...ITEMS[0]!, description: " " }],
    ])
      expect(
        await code(createQuoteDraft(env.DB, mgr, { bookingReference: ref, items: bad }, "t")),
      ).toBe("invalid");
  });
});

describe("customer self-service decision (doc 50)", () => {
  it("only the verified owning customer decides the exact displayed version", async () => {
    const ref = await sentQuote(customer);
    const view = (await getCustomerRepair(env.DB, customer, ref))!;
    expect(view.reports[0]!.customerSummary).toContain("weak");
    expect(JSON.stringify(view)).not.toMatch(/PRIVATE/);
    const q = view.quotes[0]!;
    const input = {
      bookingReference: ref,
      quoteVersion: 1,
      snapshotHash: q.snapshotHash!,
      decision: "approved" as const,
    };
    expect(await getCustomerRepair(env.DB, otherCustomer, ref)).toBeNull();
    expect(await code(decideQuoteSelfService(env.DB, otherCustomer, input, "t"))).toBe("not_found");
    expect(
      await code(decideQuoteSelfService(env.DB, { ...customer, emailVerified: false }, input, "t")),
    ).toBe("forbidden");
    expect(
      await code(
        decideQuoteSelfService(env.DB, customer, { ...input, snapshotHash: "0".repeat(64) }, "t"),
      ),
    ).toBe("stale");
    const [x, y] = await Promise.all([
      code(decideQuoteSelfService(env.DB, customer, input, "a")),
      code(decideQuoteSelfService(env.DB, customer, { ...input, decision: "rejected" }, "b")),
    ]);
    expect([x, y].sort()).toEqual(["ok", "stale"]);
    const final = (await quotesOf(ref)).quotes[0]!;
    expect(final.decision).toMatchObject({ mode: "self_service" });
    expect((await jobVersion(mgr, ref)).status).toBe(
      final.decision!.decision === "approved" ? "approved" : "rejected",
    );
    await expect(
      env.DB.prepare("UPDATE quote_decisions SET decision = 'rejected'").run(),
    ).rejects.toThrow();
  });

  it("guest bookings cannot be decided through the customer path", async () => {
    const ref = await sentQuote(null);
    const q = (await quotesOf(ref)).quotes[0]!;
    expect(
      await code(
        decideQuoteSelfService(
          env.DB,
          customer,
          {
            bookingReference: ref,
            quoteVersion: 1,
            snapshotHash: q.snapshotHash!,
            decision: "approved",
          },
          "t",
        ),
      ),
    ).toBe("not_found");
  });

  it("a scope change after approval needs a new approval; the old version cannot be reused", async () => {
    const ref = await sentQuote(customer);
    const v1 = (await getCustomerRepair(env.DB, customer, ref))!.quotes[0]!;
    await decideQuoteSelfService(
      env.DB,
      customer,
      {
        bookingReference: ref,
        quoteVersion: 1,
        snapshotHash: v1.snapshotHash!,
        decision: "approved",
      },
      "t",
    );
    expect((await jobVersion(mgr, ref)).status).toBe("approved");
    await createQuoteDraft(
      env.DB,
      mgr,
      {
        bookingReference: ref,
        items: [
          ...ITEMS,
          { kind: "labour", description: "Extra BMS work", quantity: 1, unitPaise: 50000 },
        ],
      },
      "t",
    );
    const j = await jobVersion(mgr, ref);
    await sendQuote(
      env.DB,
      mgr,
      {
        bookingReference: ref,
        quoteVersion: 2,
        rowVersion: 1,
        jobVersion: j.version,
        validDays: 3,
      },
      "t",
    );
    expect((await jobVersion(mgr, ref)).status).toBe("awaiting_approval");
    const qs = (await quotesOf(ref)).quotes;
    expect(qs.map((q) => [q.quoteVersion, q.status])).toEqual([
      [2, "sent"],
      [1, "approved"],
    ]);
    expect(
      await code(
        decideQuoteSelfService(
          env.DB,
          customer,
          {
            bookingReference: ref,
            quoteVersion: 1,
            snapshotHash: v1.snapshotHash!,
            decision: "approved",
          },
          "t",
        ),
      ),
    ).toBe("transition_not_allowed");
    const d = (await getRepairDetail(env.DB, mgr, ref))!;
    expect(d.timeline[0]!.type).toBe("quote.scope_revised");
  });
});

describe("assisted decision (doc 50 §6.1)", () => {
  const ack = (ref: string) => ({
    bookingReference: ref,
    quoteVersion: 1,
    action: "quote_approve" as const,
    acknowledgementMethod: "in_person_signature" as const,
    ownershipConfirmed: true,
    evidenceRef: "Signed quote form DEMO-17",
  });

  it("needs a recorder and a different reviewer; consumes once; customer stays the decision-maker", async () => {
    const ref = await sentQuote(null);
    expect(
      await code(
        recordAssistedAuthorization(env.DB, mgr, { ...ack(ref), ownershipConfirmed: false }, "t"),
      ),
    ).toBe("invalid");
    expect(
      await code(recordAssistedAuthorization(env.DB, mgr, { ...ack(ref), evidenceRef: " " }, "t")),
    ).toBe("invalid");
    const { authorizationId } = await recordAssistedAuthorization(env.DB, mgr, ack(ref), "t");
    // Recording alone decides nothing.
    expect((await jobVersion(mgr, ref)).status).toBe("awaiting_approval");
    expect(
      await code(
        executeAssistedDecision(
          env.DB,
          mgr,
          { bookingReference: ref, authorizationId, authorizationVersion: 1 },
          "t",
        ),
      ),
    ).toBe("forbidden");
    const [x, y] = await Promise.all([
      code(
        executeAssistedDecision(
          env.DB,
          reviewer,
          { bookingReference: ref, authorizationId, authorizationVersion: 1 },
          "a",
        ),
      ),
      code(
        executeAssistedDecision(
          env.DB,
          reviewer,
          { bookingReference: ref, authorizationId, authorizationVersion: 1 },
          "b",
        ),
      ),
    ]);
    expect([x, y].sort()).toEqual(["ok", "stale"]);
    expect((await jobVersion(mgr, ref)).status).toBe("approved");
    const row = await env.DB.prepare(
      "SELECT d.approval_mode, d.customer_user_id, d.owner_lead_id, d.staff_recorder_id, d.staff_reviewer_id, a.status FROM quote_decisions d JOIN assisted_customer_authorizations a ON a.id = d.assisted_authorization_id WHERE a.id = ?",
    )
      .bind(authorizationId)
      .first<Record<string, string | null>>();
    expect(row).toMatchObject({
      approval_mode: "assisted",
      customer_user_id: null,
      staff_recorder_id: mgr.userId,
      staff_reviewer_id: reviewer.userId,
      status: "consumed",
    });
    expect(row!.owner_lead_id).not.toBeNull();
    // No session, account or phone verification was created.
    const verified = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM lead_contacts c JOIN repair_bookings b ON b.lead_id = c.lead_id WHERE b.reference = ? AND c.phone_confirmed_at IS NOT NULL",
    )
      .bind(ref)
      .first<{ n: number }>();
    expect(verified!.n).toBe(0);
  });

  it("a new quote version revokes pending acknowledgments; expired ones cannot execute", async () => {
    const ref = await sentQuote(null);
    const { authorizationId } = await recordAssistedAuthorization(env.DB, mgr, ack(ref), "t");
    await createQuoteDraft(env.DB, mgr, { bookingReference: ref, items: [ITEMS[0]!] }, "t");
    const j = await jobVersion(mgr, ref);
    await sendQuote(
      env.DB,
      mgr,
      {
        bookingReference: ref,
        quoteVersion: 2,
        rowVersion: 1,
        jobVersion: j.version,
        validDays: 7,
      },
      "t",
    );
    const st = await env.DB.prepare(
      "SELECT status FROM assisted_customer_authorizations WHERE id = ?",
    )
      .bind(authorizationId)
      .first<{ status: string }>();
    expect(st!.status).toBe("revoked");
    expect(
      await code(
        executeAssistedDecision(
          env.DB,
          reviewer,
          { bookingReference: ref, authorizationId, authorizationVersion: 2 },
          "t",
        ),
      ),
    ).toBe("transition_not_allowed");

    const { authorizationId: a2 } = await recordAssistedAuthorization(
      env.DB,
      mgr,
      { ...ack(ref), quoteVersion: 2 },
      "t",
    );
    const later = Date.now() + 25 * 3600_000;
    expect(
      await code(
        executeAssistedDecision(
          env.DB,
          reviewer,
          { bookingReference: ref, authorizationId: a2, authorizationVersion: 1 },
          "t",
          later,
        ),
      ),
    ).toBe("transition_not_allowed");
  });
});

describe("expiry and rejection", () => {
  it("expires only after the expiry time; rejection closes the job", async () => {
    const ref = await sentQuote(null);
    let j = await jobVersion(mgr, ref);
    expect(
      await code(
        expireQuote(
          env.DB,
          mgr,
          { bookingReference: ref, quoteVersion: 1, jobVersion: j.version },
          "t",
        ),
      ),
    ).toBe("transition_not_allowed");
    await expireQuote(
      env.DB,
      mgr,
      { bookingReference: ref, quoteVersion: 1, jobVersion: j.version },
      "t",
      Date.now() + 8 * 86400_000,
    );
    j = await jobVersion(mgr, ref);
    expect(j).toMatchObject({ status: "expired", closeReason: "Quote expired without a decision" });

    const ref2 = await sentQuote(customer);
    const q = (await getCustomerRepair(env.DB, customer, ref2))!.quotes[0]!;
    await decideQuoteSelfService(
      env.DB,
      customer,
      {
        bookingReference: ref2,
        quoteVersion: 1,
        snapshotHash: q.snapshotHash!,
        decision: "rejected",
      },
      "t",
    );
    expect((await jobVersion(mgr, ref2)).status).toBe("rejected");
    const late = await code(
      decideQuoteSelfService(
        env.DB,
        customer,
        {
          bookingReference: ref2,
          quoteVersion: 1,
          snapshotHash: q.snapshotHash!,
          decision: "approved",
        },
        "t",
      ),
    );
    expect(late).toBe("transition_not_allowed");
  });
});
