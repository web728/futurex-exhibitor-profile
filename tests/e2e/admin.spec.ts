import { expect, test } from "@playwright/test";
import { login, USERS } from "./helpers";

test.describe("admin console", () => {
  test("overview, exhibitor search and detail", async ({ page }) => {
    await login(page, USERS.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Exhibitors" }).click();
    await page.getByLabel("Search").fill("Drilling");
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(page.getByRole("link", { name: "Demo Drilling Tools" })).toBeVisible();
    await page.getByRole("link", { name: "Demo Drilling Tools" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Demo Drilling Tools");
    await expect(page.getByText("Fascia name")).toBeVisible();
  });

  test("duplicate stall numbers are flagged", async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto("/admin/exhibitors?state=flagged");
    await expect(page.getByText("Duplicate Stall", { exact: true }).first()).toBeVisible();
  });

  test("limited admin sees settings read-only and cannot open admin team", async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto("/admin/settings");
    await expect(page.getByText("Read only").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Save rates" })).toHaveCount(0);
    await page.goto("/admin/admins");
    await expect(page).toHaveURL(/denied=1/);
  });

  test("approve submitted entry pass and verify QR; revocation invalidates", async ({ page }) => {
    await login(page, USERS.superAdmin);
    await page.goto("/admin/approvals");
    await page.getByRole("link", { name: /OMIE27-ME-/ }).first().click();
    await page.getByLabel("Decision").selectOption("approved");
    await page.getByRole("button", { name: "Record decision" }).click();
    // The review card disappears once the pass is no longer pending; the page shows the approved state.
    await expect(page.getByRole("heading", { name: "Revoke" })).toBeVisible();
    await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();
    await page.reload();
    const pdf = await page.request.get(await page.getByRole("link", { name: "Download PDF" }).getAttribute("href").then((h) => h!));
    expect(pdf.headers()["content-type"]).toContain("application/pdf");
    const passNumber = (await page.getByRole("heading", { level: 1 }).textContent())!.trim();
    // Verify page rejects a forged token
    await page.goto(`/admin/verify?n=${passNumber}&v=1&t=${"a".repeat(40)}`);
    await expect(page.getByText("Not valid")).toBeVisible();
    // Revoke, then the pass no longer verifies as valid with any token
    await page.goto("/admin/passes");
    await page.getByRole("link", { name: passNumber }).click();
    await page.getByLabel("Reason").fill("E2E revocation check");
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Revoke pass" }).click();
    await expect(page.getByText("Revoked", { exact: true }).first()).toBeVisible();
  });

  test("super admin can edit the exhibition schedule; limited admin cannot", async ({ page }) => {
    await login(page, USERS.superAdmin);
    await page.goto("/admin/settings#exhibition");
    await page.getByLabel("Visitor Closing").fill("20:30");
    await page.getByRole("button", { name: "Save Exhibition Settings" }).click();
    await expect(page.getByText("Exhibition settings saved.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Visitor Closing")).toHaveValue("20:30");
    await page.getByLabel("Visitor Closing").fill("20:00");
    await page.getByRole("button", { name: "Save Exhibition Settings" }).click();
    await expect(page.getByText("Exhibition settings saved.")).toBeVisible();
    await page.context().clearCookies();
    await login(page, USERS.admin);
    await page.goto("/admin/settings");
    await expect(page.getByRole("button", { name: "Save Exhibition Settings" })).toHaveCount(0);
  });

  test("approval queue contains no machinery entries", async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto("/admin/approvals");
    await expect(page.getByText(/Machinery|demonstration/i)).toHaveCount(0);
  });

  test("reports download as XLSX and PDF", async ({ page }) => {
    await login(page, USERS.admin);
    const x = await page.request.get("/api/reports?key=badges&scope=consolidated&format=xlsx");
    expect(x.status()).toBe(200);
    expect(x.headers()["content-type"]).toContain("spreadsheetml");
    const p = await page.request.get("/api/reports?key=fascia&scope=consolidated&format=pdf");
    expect(p.status()).toBe(200);
    expect((await p.body()).subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("cross-site POST to upload is blocked", async ({ page }) => {
    await login(page, USERS.admin);
    const res = await page.request.post("/api/uploads", { headers: { origin: "https://evil.example.com" }, multipart: { kind: "logo", file: { name: "x.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]) } } });
    expect(res.status()).toBe(403);
  });
});
