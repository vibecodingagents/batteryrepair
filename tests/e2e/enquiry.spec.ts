import { expect, test } from "@playwright/test";

// Synthetic phone numbers only; one per project so per-phone limits never collide.
const phoneFor = (project: string) => (project === "desktop" ? "9000000101" : "9000000102");

test("guest books a repair step by step and sees an owner-only confirmation", async ({
  page,
  browser,
}, info) => {
  await page.goto("/book-repair");
  await expect(page.getByRole("heading", { level: 1, name: "Book a repair" })).toBeVisible();

  // Step 1: vehicle
  await page.getByLabel("Vehicle type", { exact: true }).selectOption("electric-scooters");
  await page.getByLabel("Brand", { exact: true }).selectOption("demo-motors");
  await page.getByLabel("Model", { exact: true }).selectOption("sample-s1");
  await page.getByLabel("Variant", { exact: true }).selectOption("standard");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: issue + safety
  await expect(page.getByRole("heading", { name: "Issue and safety" })).toBeFocused();
  await page.getByLabel("Not charging").check();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: location — validation first
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Choose a state.")).toBeVisible();
  await page.getByLabel("State", { exact: true }).selectOption("karnataka");
  await page.getByLabel("City", { exact: true }).selectOption("bangalore");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4: contact + consent
  await page.getByLabel("Name", { exact: true }).fill("Demo Guest");
  await page.getByLabel("Mobile number", { exact: true }).fill(phoneFor(info.project.name));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByText("Please confirm you have read how we use your details."),
  ).toBeVisible();
  await page.getByLabel(/I agree that BatteryRepair.in may use these details/).check();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 5: review + send
  await expect(page.getByText("Demo Guest ·")).toBeVisible();
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page).toHaveURL(/\/enquiry-received$/);
  const ref = page.getByTestId("enquiry-reference");
  await expect(ref).toHaveText(/^BR-[0-9A-Z]{8}$/);
  await expect(page.getByText("+91 ••••• 10")).toBeVisible();
  const reference = (await ref.textContent())!;

  // A different browser (no guest cookie) cannot read it, even with the reference.
  const other = await browser.newContext({ storageState: "tests/e2e/consent-declined.json" });
  const res = await other.request.get(`/api/v1/leads/${reference}`);
  expect(res.status()).toBe(404);
  const otherPage = await other.newPage();
  await otherPage.goto("/enquiry-received");
  await expect(
    otherPage.getByText("Details are only shown in the browser that sent the request."),
  ).toBeVisible();
  await other.close();
});

test("safety screen shows the hazard warning and disables pickup", async ({ page }) => {
  await page.goto("/book-repair");
  await page.getByLabel("Vehicle type", { exact: true }).selectOption("electric-scooters");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Swollen or bulging pack").check();
  await expect(page.getByTestId("urgent-warning")).toContainText("call emergency services (112)");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel(/Pickup \(not available for this request\)/)).toBeDisabled();
});

test("fleet and quote pages render the enquiry form; no ad or third-party script", async ({
  page,
}) => {
  for (const [path, heading] of [
    ["/fleet-services", "Fleet services"],
    ["/request-quote", "Request a quote"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
    expect(
      await page
        .locator('script[src*="googlesyndication"], script[src*="googletagmanager"]')
        .count(),
    ).toBe(0);
  }
});

test("lead intake API rejects cross-origin posts", async ({ request }) => {
  const res = await request.post("/api/v1/leads", {
    headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
    data: {},
  });
  expect(res.status()).toBe(403);
});
