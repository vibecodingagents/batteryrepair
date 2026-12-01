import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { placeHold, releaseHold } from "../../src/domains/workshop/intake";
import { getAsset, getRepairDetail } from "../../src/domains/workshop/queries";
import { getCustomerRepair } from "../../src/domains/workshop/quote-queries";
import {
  createQuoteDraft,
  decideQuoteSelfService,
  publishDiagnosticReport,
  saveDiagnosticReport,
  sendQuote,
} from "../../src/domains/workshop/quotes";
import {
  confirmHandoverSelfService,
  executeAssistedHandover,
  logWork,
  prepareHandover,
  QA_CHECKLIST,
  recordAssistedHandover,
  recordQa,
  requestPart,
  workTransition,
} from "../../src/domains/workshop/work";
import {
  customerOpenHandover,
  getTechnicianJob,
  listTechnicianJobs,
  loadWorkData,
} from "../../src/domains/workshop/work-queries";
import { seedCatalogue } from "../helpers/catalogue-fixtures";
import { actor, insertUser } from "../helpers/fixtures";
import { code, grant, jobInDiagnosis, jobVersion, member, staffWith } from "../helpers/workshop";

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
let qa: ReturnType<typeof actor>;
let tech: ReturnType<typeof actor>;
let otherTech: ReturnType<typeof actor>;
let customer: ReturnType<typeof actor>;

function technician(id: string, branchId: string) {
  const t = actor(id, { roles: ["technician"], twoFactorEnabled: true, mfaAssured: true });
  t.memberships = [{ role: "technician", branchId }];
  return t;
}

/** Job with an approved quote (self-service by the linked customer). */
async function approvedJob(cust: ReturnType<typeof actor> | null = customer) {
  const ref = await jobInDiagnosis(mgr, tech.userId, cust);
  await saveDiagnosticReport(
    env.DB,
    tech,
    {
      bookingReference: ref,
      findings: "PRIVATE finding",
      recommendation: "repair",
      safetyDecision: "safe_to_proceed",
      customerSummary: "Repairable.",
    },
    "t",
  );
  let j = await jobVersion(mgr, ref);
  await publishDiagnosticReport(
    env.DB,
    mgr,
    { bookingReference: ref, reportVersion: 1, jobVersion: j.version },
    "t",
  );
  await createQuoteDraft(
    env.DB,
    mgr,
    {
      bookingReference: ref,
      items: [{ kind: "labour", description: "Repair", quantity: 1, unitPaise: 100000 }],
    },
    "t",
  );
  j = await jobVersion(mgr, ref);
  await sendQuote(
    env.DB,
    mgr,
    { bookingReference: ref, quoteVersion: 1, rowVersion: 1, jobVersion: j.version, validDays: 7 },
    "t",
  );
  if (cust) {
    const q = (await getCustomerRepair(env.DB, cust, ref))!.quotes[0]!;
    await decideQuoteSelfService(
      env.DB,
      cust,
      {
        bookingReference: ref,
        quoteVersion: 1,
        snapshotHash: q.snapshotHash!,
        decision: "approved",
      },
      "t",
    );
  }
  return ref;
}

async function readyJob() {
  const ref = await approvedJob();
  let j = await jobVersion(mgr, ref);
  await workTransition(
    env.DB,
    tech,
    { bookingReference: ref, to: "repair_in_progress", version: j.version },
    "t",
  );
  await logWork(
    env.DB,
    tech,
    { bookingReference: ref, summary: "Replaced weak section (demo)" },
    "t",
  );
  j = await jobVersion(mgr, ref);
  await workTransition(
    env.DB,
    tech,
    { bookingReference: ref, to: "quality_check", version: j.version },
    "t",
  );
  j = await jobVersion(mgr, ref);
  await recordQa(
    env.DB,
    qa,
    { bookingReference: ref, jobVersion: j.version, result: "pass", checklist: [...QA_CHECKLIST] },
    "t",
  );
  return ref;
}

beforeAll(async () => {
  await seedCatalogue();
  mgr = await staffWith("wmgr", MGR);
  reviewer = await staffWith("wrev", ["repairs.manage"]);
  qa = await staffWith("wqa", ["repairs.qa"]);
  const t1 = await insertUser("wtech");
  await member(t1, "technician", "b-1");
  await grant(t1, ["repairs.diagnose"]);
  tech = technician(t1, "b-1");
  const t2 = await insertUser("wtech2");
  await member(t2, "technician", "b-1");
  await grant(t2, ["repairs.diagnose"]);
  otherTech = technician(t2, "b-1");
  customer = actor(await insertUser("wcust"));
});

describe("technician portal scope (doc 09)", () => {
  it("shows only assigned jobs and never customer contact data", async () => {
    const ref = await jobInDiagnosis(mgr, tech.userId, customer);
    expect((await listTechnicianJobs(env.DB, tech)).map((r) => r.reference)).toContain(ref);
    expect((await listTechnicianJobs(env.DB, otherTech)).map((r) => r.reference)).not.toContain(
      ref,
    );
    expect(await getTechnicianJob(env.DB, otherTech, ref)).toBeNull();
    const view = await getTechnicianJob(env.DB, tech, ref);
    expect(view!.status).toBe("diagnosing");
    expect(JSON.stringify(view)).not.toMatch(/Helper Demo|\+91|@example\.test/);
    expect(
      await code(
        saveDiagnosticReport(
          env.DB,
          otherTech,
          {
            bookingReference: ref,
            findings: "x",
            recommendation: "repair",
            safetyDecision: "safe_to_proceed",
            customerSummary: "x",
          },
          "t",
        ),
      ),
    ).toBe("not_found");
    // A technician without the grant has no portal access at all.
    const noGrant = await insertUser("wnogrant");
    await member(noGrant, "technician", "b-1");
    expect(await code(listTechnicianJobs(env.DB, technician(noGrant, "b-1")))).toBe("forbidden");
  });
});

describe("work and parts", () => {
  it("runs approved → in progress → QA only after recorded work; parts are requests only", async () => {
    const ref = await approvedJob();
    let j = await jobVersion(mgr, ref);
    expect(j.status).toBe("approved");
    expect(
      await code(
        workTransition(
          env.DB,
          tech,
          { bookingReference: ref, to: "quality_check", version: j.version },
          "t",
        ),
      ),
    ).toBe("transition_not_allowed");
    await workTransition(
      env.DB,
      tech,
      { bookingReference: ref, to: "repair_in_progress", version: j.version },
      "t",
    );
    j = await jobVersion(mgr, ref);
    expect(
      await code(
        workTransition(
          env.DB,
          tech,
          { bookingReference: ref, to: "quality_check", version: j.version },
          "t",
        ),
      ),
    ).toBe("invalid");
    await requestPart(
      env.DB,
      tech,
      { bookingReference: ref, description: "Demo cell group", quantity: 2 },
      "t",
    );
    await logWork(env.DB, tech, { bookingReference: ref, summary: "Work recorded (demo)" }, "t");
    const d = (await getRepairDetail(env.DB, mgr, ref))!;
    const w = await loadWorkData(env.DB, d.jobId!);
    expect(w.parts).toMatchObject([
      { description: "Demo cell group", quantity: 2, status: "requested" },
    ]);
    // Issuing needs a stock movement, which does not exist before PARTS-RECEIVING.
    await expect(
      env.DB.prepare("UPDATE job_parts SET status = 'issued' WHERE job_id = ?").bind(d.jobId).run(),
    ).rejects.toThrow();
    await expect(
      env.DB.prepare("DELETE FROM job_work_logs WHERE job_id = ?").bind(d.jobId).run(),
    ).rejects.toThrow();
    await workTransition(
      env.DB,
      tech,
      { bookingReference: ref, to: "quality_check", version: j.version },
      "t",
    );
    expect((await jobVersion(mgr, ref)).status).toBe("quality_check");
  });
});

describe("quality check", () => {
  it("needs an independent reviewer, a full checklist to pass and notes to fail", async () => {
    const ref = await approvedJob();
    let j = await jobVersion(mgr, ref);
    await workTransition(
      env.DB,
      mgr,
      { bookingReference: ref, to: "repair_in_progress", version: j.version },
      "t",
    );
    await logWork(
      env.DB,
      mgr,
      { bookingReference: ref, summary: "Manager did the work (demo)" },
      "t",
    );
    j = await jobVersion(mgr, ref);
    await workTransition(
      env.DB,
      mgr,
      { bookingReference: ref, to: "quality_check", version: j.version },
      "t",
    );
    j = await jobVersion(mgr, ref);
    await grant(mgr.userId, ["repairs.qa"]);
    expect(
      await code(
        recordQa(
          env.DB,
          mgr,
          {
            bookingReference: ref,
            jobVersion: j.version,
            result: "pass",
            checklist: [...QA_CHECKLIST],
          },
          "t",
        ),
      ),
    ).toBe("forbidden");
    expect(
      await code(
        recordQa(
          env.DB,
          qa,
          {
            bookingReference: ref,
            jobVersion: j.version,
            result: "pass",
            checklist: ["visual_inspection_passed"],
          },
          "t",
        ),
      ),
    ).toBe("invalid");
    expect(
      await code(
        recordQa(
          env.DB,
          qa,
          { bookingReference: ref, jobVersion: j.version, result: "fail", checklist: [] },
          "t",
        ),
      ),
    ).toBe("invalid");
    await recordQa(
      env.DB,
      qa,
      {
        bookingReference: ref,
        jobVersion: j.version,
        result: "fail",
        checklist: [],
        notes: "Connector not seated",
      },
      "t",
    );
    expect((await jobVersion(mgr, ref)).status).toBe("repair_in_progress");
    j = await jobVersion(mgr, ref);
    // A new QA round needs new recorded work.
    expect(
      await code(
        workTransition(
          env.DB,
          mgr,
          { bookingReference: ref, to: "quality_check", version: j.version },
          "t",
        ),
      ),
    ).toBe("invalid");
  });

  it("an active hold blocks a QA pass", async () => {
    const ref = await approvedJob();
    let j = await jobVersion(mgr, ref);
    await workTransition(
      env.DB,
      tech,
      { bookingReference: ref, to: "repair_in_progress", version: j.version },
      "t",
    );
    await logWork(env.DB, tech, { bookingReference: ref, summary: "Done (demo)" }, "t");
    j = await jobVersion(mgr, ref);
    await workTransition(
      env.DB,
      tech,
      { bookingReference: ref, to: "quality_check", version: j.version },
      "t",
    );
    const tag = (await getRepairDetail(env.DB, mgr, ref))!.assets[0]!.tag;
    const a = (await getAsset(env.DB, mgr, tag))!;
    await placeHold(
      env.DB,
      mgr,
      { assetTag: tag, assetVersion: a.version, type: "quality", reason: "awaiting_qa" },
      "t",
    );
    j = await jobVersion(mgr, ref);
    expect(
      await code(
        recordQa(
          env.DB,
          qa,
          {
            bookingReference: ref,
            jobVersion: j.version,
            result: "pass",
            checklist: [...QA_CHECKLIST],
          },
          "t",
        ),
      ),
    ).toBe("blocked_by_hold");
  });
});

describe("handover (doc 57 §3)", () => {
  it("customer confirms collection: job completes, battery released to owner, no double handover", async () => {
    const ref = await readyJob();
    let j = await jobVersion(mgr, ref);
    expect(j.status).toBe("ready");
    expect(
      await code(
        prepareHandover(
          env.DB,
          mgr,
          {
            bookingReference: ref,
            jobVersion: j.version,
            accessories: ["charger"],
            paymentPolicyConfirmed: false,
          },
          "t",
        ),
      ),
    ).toBe("invalid");
    await prepareHandover(
      env.DB,
      mgr,
      {
        bookingReference: ref,
        jobVersion: j.version,
        accessories: ["charger"],
        paymentPolicyConfirmed: true,
      },
      "t",
    );
    expect(
      await code(
        prepareHandover(
          env.DB,
          mgr,
          {
            bookingReference: ref,
            jobVersion: j.version,
            accessories: [],
            paymentPolicyConfirmed: true,
          },
          "t",
        ),
      ),
    ).toBe("conflict");
    const open = (await customerOpenHandover(env.DB, customer, ref))!;
    expect(open.accessories).toEqual(["charger"]);
    const stranger = actor(await insertUser("wstranger"));
    expect(await customerOpenHandover(env.DB, stranger, ref)).toBeNull();
    expect(
      await code(
        confirmHandoverSelfService(
          env.DB,
          stranger,
          { bookingReference: ref, handoverId: open.id, snapshotHash: open.snapshotHash },
          "t",
        ),
      ),
    ).toBe("not_found");
    const [x, y] = await Promise.all([
      code(
        confirmHandoverSelfService(
          env.DB,
          customer,
          { bookingReference: ref, handoverId: open.id, snapshotHash: open.snapshotHash },
          "a",
        ),
      ),
      code(
        confirmHandoverSelfService(
          env.DB,
          customer,
          { bookingReference: ref, handoverId: open.id, snapshotHash: open.snapshotHash },
          "b",
        ),
      ),
    ]);
    expect([x, y].filter((r) => r === "ok")).toHaveLength(1);
    expect([x, y].find((r) => r !== "ok")).toMatch(/stale|transition_not_allowed/);
    j = await jobVersion(mgr, ref);
    expect(j.status).toBe("completed");
    const tag = (await getRepairDetail(env.DB, mgr, ref))!.assets[0]!.tag;
    const asset = (await getAsset(env.DB, mgr, tag))!;
    expect(asset.custodyState).toBe("released");
    expect(asset.custody[0]).toMatchObject({ type: "released_to_owner", to: "owner" });
    expect(asset.jobs.map((l) => l.role)).toContain("returned");
    expect(
      await code(
        prepareHandover(
          env.DB,
          mgr,
          {
            bookingReference: ref,
            jobVersion: j.version,
            accessories: [],
            paymentPolicyConfirmed: true,
          },
          "t",
        ),
      ),
    ).toBe("transition_not_allowed");
    await expect(
      env.DB.prepare(
        "UPDATE asset_handovers SET status = 'cancelled' WHERE status = 'completed'",
      ).run(),
    ).rejects.toThrow();
  });

  it("a hold placed after preparation blocks completion until it is released", async () => {
    const ref = await readyJob();
    const j = await jobVersion(mgr, ref);
    await prepareHandover(
      env.DB,
      mgr,
      {
        bookingReference: ref,
        jobVersion: j.version,
        accessories: [],
        paymentPolicyConfirmed: true,
      },
      "t",
    );
    const tag = (await getRepairDetail(env.DB, mgr, ref))!.assets[0]!.tag;
    let a = (await getAsset(env.DB, mgr, tag))!;
    await placeHold(
      env.DB,
      mgr,
      { assetTag: tag, assetVersion: a.version, type: "ownership", reason: "ownership_disputed" },
      "t",
    );
    const open = (await customerOpenHandover(env.DB, customer, ref))!;
    expect(
      await code(
        confirmHandoverSelfService(
          env.DB,
          customer,
          { bookingReference: ref, handoverId: open.id, snapshotHash: open.snapshotHash },
          "t",
        ),
      ),
    ).toBe("blocked_by_hold");
    a = (await getAsset(env.DB, mgr, tag))!;
    const hold = a.holds.find((h) => h.state === "active")!;
    await releaseHold(
      env.DB,
      mgr,
      {
        holdId: hold.id,
        holdVersion: hold.version,
        assetVersion: a.version,
        reason: "Ownership confirmed",
        evidenceRef: "DEMO-OWN-1",
      },
      "t",
    );
    expect(
      await code(
        confirmHandoverSelfService(
          env.DB,
          customer,
          { bookingReference: ref, handoverId: open.id, snapshotHash: open.snapshotHash },
          "t",
        ),
      ),
    ).toBe("ok");
  });

  it("assisted handover needs two staff; an unrepaired job returns without completing", async () => {
    // Guest booking whose quote is declined in person → battery returned unrepaired.
    const ref = await approvedJob(null);
    const { recordAssistedAuthorization, executeAssistedDecision } =
      await import("../../src/domains/workshop/quotes");
    const { authorizationId: qa1 } = await recordAssistedAuthorization(
      env.DB,
      mgr,
      {
        bookingReference: ref,
        quoteVersion: 1,
        action: "quote_reject",
        acknowledgementMethod: "in_person_signature",
        ownershipConfirmed: true,
        evidenceRef: "DEMO-Q",
      },
      "t",
    );
    await executeAssistedDecision(
      env.DB,
      reviewer,
      { bookingReference: ref, authorizationId: qa1, authorizationVersion: 1 },
      "t",
    );
    let j = await jobVersion(mgr, ref);
    expect(j.status).toBe("rejected");
    const { handoverId } = await prepareHandover(
      env.DB,
      mgr,
      {
        bookingReference: ref,
        jobVersion: j.version,
        accessories: [],
        paymentPolicyConfirmed: false,
      },
      "t",
    );
    const { authorizationId } = await recordAssistedHandover(
      env.DB,
      mgr,
      {
        bookingReference: ref,
        handoverId,
        acknowledgementMethod: "in_person_signature",
        ownershipConfirmed: true,
        evidenceRef: "DEMO-RECEIPT-1",
      },
      "t",
    );
    expect(
      await code(
        executeAssistedHandover(
          env.DB,
          mgr,
          { bookingReference: ref, authorizationId, authorizationVersion: 1 },
          "t",
        ),
      ),
    ).toBe("forbidden");
    const [x, y] = await Promise.all([
      code(
        executeAssistedHandover(
          env.DB,
          reviewer,
          { bookingReference: ref, authorizationId, authorizationVersion: 1 },
          "a",
        ),
      ),
      code(
        executeAssistedHandover(
          env.DB,
          reviewer,
          { bookingReference: ref, authorizationId, authorizationVersion: 1 },
          "b",
        ),
      ),
    ]);
    expect([x, y]).toContain("ok");
    expect([x, y].filter((r) => r === "ok")).toHaveLength(1);
    j = await jobVersion(mgr, ref);
    expect(j.status).toBe("rejected");
    const tag = (await getRepairDetail(env.DB, mgr, ref))!.assets[0]!.tag;
    expect((await getAsset(env.DB, mgr, tag))!.custodyState).toBe("released");
    const h = await env.DB.prepare(
      "SELECT status, recipient_mode, completed_by FROM asset_handovers WHERE id = ?",
    )
      .bind(handoverId)
      .first();
    expect(h).toMatchObject({
      status: "completed",
      recipient_mode: "assisted",
      completed_by: reviewer.userId,
    });
  });
});
