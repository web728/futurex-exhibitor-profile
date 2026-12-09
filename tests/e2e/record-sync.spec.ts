import { expect, test } from "@playwright/test";
import { login, USERS } from "./helpers";

test("badge revisions can be submitted twice without a page reload", async ({ page }) => {
  await login(page, USERS.shellTwo);
  await page.goto("/portal/badges");
  const name = page.getByLabel("Full Name").first();
  await name.fill("Sync Test One");
  await page.getByLabel("Designation").first().fill("Manager");
  await page.getByRole("button", { name: /^Submit/ }).click();
  await expect(page.getByText("Submitted. The organizer has been notified.")).toBeVisible();
  await name.fill("Sync Test Two");
  await page.getByRole("button", { name: /^Submit/ }).click();
  await expect(page.getByText("Submitted. The organizer has been notified.")).toBeVisible();
  await expect(name).toHaveValue("Sync Test Two");
  await expect(page.getByText(/A newer version is saved on the server/)).toHaveCount(0);
  await page.goto("/portal/badges");
  await expect(page.getByLabel("Full Name").first()).toHaveValue("Sync Test Two");
});

test("Exit Gate Pass has a resource card on Downloads", async ({ page }) => {
  await login(page, USERS.shell);
  await page.goto("/portal/downloads");
  await expect(page.getByRole("heading", { name: "Exit Gate Pass", exact: true })).toBeVisible();
  const card = page.locator("article").filter({ has: page.getByRole("heading", { name: "Exit Gate Pass", exact: true }) });
  await expect(card.getByRole("link", { name: /Prepare Exit Gate Pass|Open Exit Gate Pass|Download PDF/ })).toBeVisible();
});
