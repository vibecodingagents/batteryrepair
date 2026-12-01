import { expect, test } from "@playwright/test";
import { createHmac } from "node:crypto";

// Stateful workshop flow; runs once (desktop) with synthetic data only.
const DEMO_PASSWORD = "Local-Demo-Only-2026!";
function totp(secretB32: string) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0,
    value = 0;
  const out: number[] = [];
  for (const ch of secretB32.replace(/=+$/, "").toUpperCase()) {
    value = (value << 5) | A.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", Buffer.from(out)).update(msg).digest();
  const o = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("workshop: lead → booking → schedule → check-in with safety hold → reviewed release → diagnosis", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "stateful workshop flow runs once");
  const origin = `http://localhost:${process.env.E2E_PORT ?? 4322}`;
  const created = await page.request.post("/api/v1/leads", {
    headers: { Origin: origin, "x-turnstile-token": "local-synthetic-turnstile-pass" },
    data: {
      kind: "repair",
      idempotencyKey: crypto.randomUUID(),
      categorySlug: "electric-scooters",
      symptom: "physical_damage",
      safety: { heat: false, smoke: false, swelling: false, water: false, fire: false },
      stateSlug: "karnataka",
      citySlug: "bangalore",
      serviceMode: "workshop",
      preferredWindow: "this_week",
      name: "Workshop Flow Demo",
      phone: "9000000301",
      email: "",
      noticeAccepted: true,
      noticeVersion: "2026-12-draft-1",
      marketingOptIn: false,
      referralInterest: false,
      website: "",
    },
  });
  expect(created.status()).toBe(201);
  const { reference: leadRef } = (await created.json()) as { reference: string };

  await page.goto(`/login?returnTo=/admin/leads/${leadRef}`);
  await page.getByLabel("Email").fill("workshop@demo.batteryrepair.test");
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/mfa\?returnTo=/);
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  const secret = (await page.getByLabel("Authenticator setup key").textContent())!.trim();
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/leads/${leadRef}$`));

  // Qualify, then create the booking at a demo branch.
  await page.getByLabel("New status").selectOption("qualified");
  await page.getByRole("button", { name: "Update status" }).click();
  await page.getByRole("button", { name: "Create repair booking" }).click();
  await expect(page).toHaveURL(/\/admin\/repairs\/RB-[0-9A-Z]{8}\?ok=1$/);
  await expect(page.getByTestId("booking-status")).toHaveText("triage");

  // Schedule a confirmed appointment (tomorrow 10:30 IST).
  const t = new Date(Date.now() + 86400_000 + 5.5 * 3600_000).toISOString().slice(0, 10);
  await page.getByLabel("Confirmed appointment (IST)").fill(`${t}T10:30`);
  await page.getByRole("button", { name: "Schedule" }).click();
  await expect(page.getByTestId("booking-status")).toHaveText("scheduled");

  // Check-in: unreadable serial stays unknown; swollen pack goes on safety hold.
  const form = page.getByTestId("check-in-form");
  await form.getByLabel("Condition on receipt").selectOption("swollen");
  await form.getByLabel("charger", { exact: true }).check();
  await form.getByLabel(/intake acknowledgment reference/).fill("DEMO-INTAKE-FORM-1");
  await form.getByRole("button", { name: "Record check-in" }).click();
  await expect(page.getByTestId("job-status")).toHaveText("safety hold");
  await expect(page.getByTestId("holds")).toContainText(
    "safety: hazard condition at intake — active",
  );
  await expect(page.getByRole("button", { name: "Start diagnosis" })).toHaveCount(0);

  // Reviewed release from the battery record requires evidence.
  await page.getByTestId("job-asset").getByRole("link", { name: /^AT-/ }).first().click();
  await expect(page.getByTestId("asset-serial")).toHaveText("Unknown");
  await expect(page.getByTestId("asset-identity")).toHaveText("unknown");
  await expect(page.getByTestId("custody-history")).toContainText("#1");
  await page
    .getByLabel("Review outcome")
    .fill("Assessed by trained technician; safe to proceed with diagnosis");
  await page.getByLabel("Evidence reference", { exact: true }).fill("DEMO-SAFETY-REVIEW-1");
  await page.getByRole("button", { name: "Release this hold" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByTestId("custody-history")).toContainText("hold released");

  // Back on the job: assign technician and start diagnosis.
  await page.getByRole("link", { name: /^RB-/ }).click();
  await expect(page.getByTestId("job-status")).toHaveText("checked in");
  await page.getByRole("button", { name: "Assign" }).click();
  await expect(page.getByTestId("job-technician")).not.toHaveText("Unassigned");
  await page.getByRole("button", { name: "Start diagnosis" }).click();
  await expect(page.getByTestId("job-status")).toHaveText("diagnosing");

  // Diagnosis: internal findings stay internal; publishing moves to quote preparation.
  const report = page.getByTestId("report-form");
  await report.getByLabel("Findings (internal)").fill("DEMO internal finding: one cell group weak");
  await report.getByLabel(/Measurements with units/).fill("DEMO 48.1 V");
  await report
    .getByLabel(/Customer summary/)
    .fill("One section of the battery is weak and can be repaired.");
  await report.getByRole("button", { name: "Save report version" }).click();
  await page.getByRole("button", { name: "Publish customer summary" }).click();
  await expect(page.getByTestId("job-status")).toHaveText("quote pending");

  // Quote: amounts in rupees become exact paise; sending freezes it.
  const quote = page.getByTestId("quote-form");
  await quote.getByLabel("Line 1 description").fill("Battery section repair (demo)");
  await quote.getByLabel("Line 1 unit price (₹)").fill("2500");
  await quote.getByLabel("Line 2 type").selectOption("part");
  await quote.getByLabel("Line 2 description").fill("Replacement cell group (demo)");
  await quote.getByLabel("Line 2 quantity").fill("2");
  await quote.getByLabel("Line 2 unit price (₹)").fill("1200.50");
  await quote.getByRole("button", { name: "Save draft quote" }).click();
  await expect(page.getByTestId("quote-v1")).toContainText("total ₹4,901.00");
  await page.getByRole("button", { name: "Send to customer" }).click();
  await expect(page.getByTestId("job-status")).toHaveText("awaiting approval");
  await expect(page.getByTestId("quote-v1").getByTestId("quote-status")).toHaveText("sent");

  // Assisted in-person decision: the recorder cannot confirm their own record.
  const assisted = page.getByTestId("assisted-form");
  await assisted.getByLabel("Evidence reference").fill("DEMO-SIGNED-QUOTE-1");
  await assisted.getByLabel(/Person matched to this booking/).check();
  await assisted.getByRole("button", { name: "Record acknowledgment" }).click();
  await expect(page.getByTestId("pending-assisted")).toContainText(
    "Waiting for review by another team member.",
  );
  await expect(
    page.getByRole("button", { name: "Review and confirm customer decision" }),
  ).toHaveCount(0);
  await expect(page.getByTestId("job-status")).toHaveText("awaiting approval");
});
