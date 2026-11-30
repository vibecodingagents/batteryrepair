import { expect, test } from "@playwright/test";

test("finder: step-by-step selection, year filter and honest result", async ({ page }) => {
  await page.goto("/find-my-battery");
  await page.getByRole("button", { name: "Electric scooters" }).click();
  await page.getByRole("button", { name: /Demo Motors/ }).click();
  await page.getByRole("button", { name: "Sample S1" }).click();
  await page.getByLabel("Model year (optional)").selectOption("2023");
  await expect(page.getByRole("button", { name: "Long Range" })).toHaveCount(0);
  await page.getByRole("button", { name: "Standard" }).click();
  await page.getByRole("button", { name: "Replace my battery" }).click();
  await expect(page.locator('[data-fitment="verified"]')).toHaveText("Fitment verified");
  await expect(page.locator('[data-fitment="pending"]')).toHaveText(
    "Fitment verification required",
  );
  await expect(
    page.getByText("A matching voltage or capacity alone never means a battery fits."),
  ).toBeVisible();
});

test("finder: 'Not sure' leads to verification, never a guessed default", async ({ page }) => {
  await page.goto("/find-my-battery");
  await page.getByRole("button", { name: "Electric scooters" }).click();
  await page.getByRole("button", { name: "Not sure / not listed" }).click();
  await expect(page.getByText("we'll verify it for you")).toBeVisible();
  await expect(page.getByRole("link", { name: "Request a fitment check" })).toHaveAttribute(
    "href",
    "/request-quote",
  );
});
