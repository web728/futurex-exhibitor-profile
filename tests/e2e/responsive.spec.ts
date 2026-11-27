import { expect, test } from "@playwright/test";
import { login, PASSWORD, USERS } from "./helpers";

test("mobile: drawer navigation works and is keyboard accessible", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Drawer is only shown below the lg breakpoint");
  await login(page, USERS.shell);
  const open = page.getByRole("button", { name: "Open menu" });
  await expect(open).toBeVisible();
  await open.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("link", { name: "Company Profile" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await open.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").getByRole("link", { name: "Material Entry Pass" }).click();
  await expect(page).toHaveURL(/\/portal\/passes\/entry/);
});

test("keyboard: skip link and login form are operable without a mouse", async ({ page }) => {
  await page.goto("/login");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email")).toBeFocused();
  await page.keyboard.type(USERS.shell);
  await page.keyboard.press("Tab");
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/portal/);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
});
