import { expect, type Page } from "@playwright/test";

/** Random per-run password generated in playwright.config.ts and seeded by scripts/e2e-server.ts. */
export const PASSWORD = process.env.E2E_PASSWORD ?? "";
export const USERS = {
  superAdmin: "super.admin@demo.example.com",
  admin: "ops.admin@demo.example.com",
  shell: "shell.exhibitor@demo.example.com",
  shellTwo: "shell.two@demo.example.com",
  bare: "bare.exhibitor@demo.example.com",
};

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
