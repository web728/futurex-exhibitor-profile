import { beforeAll, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { AuthToken, Company, Outbox, Notification, CatalogueItem, Asset } from "@/server/models";
import { generateReport } from "@/server/reports/render";
import { REPORTS } from "@/server/reports/definitions";
import { getModuleView, saveDraft, submitModule } from "@/server/services/modules";
import { enqueue, processOutbox, retryOutboxMessage } from "@/server/messaging/outbox";
import { AiSenseWhatsAppAdapter, type EmailAdapter } from "@/server/messaging/adapters";
import { createExhibitorAccount, requestPasswordReset } from "@/server/services/accounts";
import { sendAnnouncement } from "@/server/services/announcements";
import { setCommsOptOut } from "@/server/services/profile";
import { uploadAsset } from "@/server/services/assets";
import { makeAdmin, makeExhibitor, pngBuffer, setupEvent } from "../support/factory";
import type { Actor } from "@/server/actor";

let admin: Actor;
let a: Actor;
let b: Actor;

async function readXlsx(buf: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb;
}

beforeAll(async () => {
  await setupEvent();
  admin = await makeAdmin("admin");
  a = await makeExhibitor(admin, { scheme: "indoor_shell", area: 18, companyName: "=HYPERLINK(\"http://evil\",\"x\")", stallNumber: "R1", hall: "R" });
  b = await makeExhibitor(admin, { scheme: "indoor_shell", area: 9, companyName: "Bravo Pvt Ltd", stallNumber: "R2", hall: "R" });
  for (const [actor, persons] of [
    [a, [{ name: "+Alice", designation: "CEO" }, { name: "Bob", designation: "@Sales" }, { name: "Cid", designation: "Eng" }, { name: "Dan", designation: "Eng" }]],
    [b, [{ name: "Eve", designation: "Owner" }]],
  ] as const) {
    let v = await getModuleView(actor, "badges");
    await saveDraft(actor, "badges", { persons }, v.version);
    v = await getModuleView(actor, "badges");
    await submitModule(actor, "badges", v.version);
  }
  const chair = await CatalogueItem.findOne({ name: "Black Leather Chair" }).lean();
  for (const actor of [a, b]) {
    let v = await getModuleView(actor, "furniture");
    await saveDraft(actor, "furniture", { lines: [{ itemId: chair!._id.toString(), qty: 2 }] }, v.version);
    v = await getModuleView(actor, "furniture");
    await submitModule(actor, "furniture", v.version);
  }
});

describe("reports", () => {
  it("every report renders as XLSX and PDF for consolidated scope", async () => {
    for (const r of REPORTS) {
      const x = await generateReport(admin, r.key, { kind: "consolidated" }, "xlsx");
      expect(x.body.subarray(0, 2).toString()).toBe("PK");
      const p = await generateReport(admin, r.key, { kind: "consolidated" }, "pdf");
      expect(p.body.subarray(0, 5).toString()).toBe("%PDF-");
    }
  });

  it("badge export: one row per person with company, stall and total; formula injection escaped", async () => {
    const x = await generateReport(admin, "badges", { kind: "selected", companyIds: [a.companyId!, b.companyId!] }, "xlsx");
    const ws = (await readXlsx(x.body)).worksheets[0];
    const rows = ws.getSheetValues().slice(2).filter(Boolean) as unknown[][];
    expect(rows).toHaveLength(5);
    const alice = rows.find((r) => String(r[4]).includes("Alice"))!;
    expect(alice[1]).toBe("'=HYPERLINK(\"http://evil\",\"x\")");
    expect(alice[4]).toBe("'+Alice");
    expect(alice[6]).toBe(4); // total requested
    expect(rows.find((r) => r[4] === "Bob")![5]).toBe("'@Sales");
  });

  it("scopes: individual / selected / consolidated", async () => {
    const one = await readXlsx((await generateReport(admin, "master", { kind: "individual", companyId: b.companyId! }, "xlsx")).body);
    expect(one.worksheets[0].rowCount).toBe(2);
    const sel = await readXlsx((await generateReport(admin, "master", { kind: "selected", companyIds: [a.companyId!, b.companyId!] }, "xlsx")).body);
    expect(sel.worksheets[0].rowCount).toBe(3);
    const all = await readXlsx((await generateReport(admin, "master", { kind: "consolidated" }, "xlsx")).body);
    expect(all.worksheets[0].rowCount).toBe((await Company.countDocuments()) + 1);
    await expect(generateReport(a, "master", { kind: "consolidated" }, "xlsx")).rejects.toThrow();
  });

  it("furniture procurement totals aggregate across companies", async () => {
    const wb = await readXlsx((await generateReport(admin, "furniture", { kind: "selected", companyIds: [a.companyId!, b.companyId!] }, "xlsx")).body);
    const totals = wb.worksheets[0].getRow(2).values as unknown[];
    expect(totals[1]).toBe("INR");
    expect(totals[2]).toBe("Black Leather Chair");
    expect(totals[3]).toBe("800.00");
    expect(totals[4]).toBe(4);
    expect(totals[5]).toBe("3200.00");
  });

  it("PDF paginates long reports and embeds the logos", async () => {
    for (let i = 0; i < 35; i++) await makeExhibitor(admin, { scheme: "indoor_shell", companyName: `Pagination Test Company Number ${i} With A Long Name Pvt Ltd` });
    const pdf = (await generateReport(admin, "master", { kind: "consolidated" }, "pdf")).body.toString("latin1");
    const pages = (pdf.match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages).toBeGreaterThan(1);
    expect(pdf).toMatch(/\/Subtype \/Image/);
  });
});

describe("communications", () => {
  it("does not deliver an expired invitation even if the queue is retried", async () => {
    const account = await createExhibitorAccount(admin, { email: "expired-queue@example.com", companyName: "Expired queue Ltd" });
    await AuthToken.updateMany({ userId: account.userId, type: "invite" }, { $set: { expiresAt: new Date(0) } });
    const recipients: string[] = [];
    const adapter: EmailAdapter = { name: "test", send: async (message) => { recipients.push(message.to); return { status: "simulated", provider: "test", providerMessageId: "test-id" }; } };
    await processOutbox({ email: adapter, limit: 500 });
    const message = await Outbox.findOne({ userId: account.userId, template: "invite" }).lean();
    expect(message?.status).toBe("failed");
    expect(message?.lastError).toMatch(/expired, used or replaced/);
    expect(recipients).not.toContain("expired-queue@example.com");
  });

  it("enqueue is idempotent; local adapter reports simulated, never sent", async () => {
    expect(await enqueue({ channel: "email", to: "x@example.com", text: "hi", template: "t", idempotencyKey: "idem-1" })).toBe(true);
    expect(await enqueue({ channel: "email", to: "x@example.com", text: "hi", template: "t", idempotencyKey: "idem-1" })).toBe(false);
    await processOutbox({ limit: 500 });
    const m = await Outbox.findOne({ idempotencyKey: "idem-1" }).lean();
    expect(m?.status).toBe("simulated");
    expect(await Outbox.countDocuments({ status: "sent" })).toBe(0);
  });

  it("prioritizes a valid password reset over older bulk mail", async () => {
    await processOutbox({ limit: 500 });
    await enqueue({ channel: "email", to: "bulk-priority@example.com", text: "bulk", template: "announcement", idempotencyKey: "old-bulk-priority" });
    await requestPasswordReset(a.email, "priority-test");
    const sent: string[] = [];
    const adapter: EmailAdapter = { name: "test", send: async (message) => { sent.push(message.idempotencyKey); return { status: "simulated", provider: "test", providerMessageId: "test-id" }; } };
    await processOutbox({ email: adapter, limit: 1 });
    expect(sent[0]).toMatch(/^reset:/);
    expect((await Outbox.findOne({ idempotencyKey: "old-bulk-priority" }).lean())?.status).toBe("pending");
    await processOutbox({ limit: 500 });
  });

  it("AI Sense WhatsApp adapter is skipped with a reason (no invented endpoint)", async () => {
    await enqueue({ channel: "whatsapp", to: "+919000000000", text: "hi", template: "t", idempotencyKey: "wa-1" });
    await processOutbox({ whatsapp: new AiSenseWhatsAppAdapter() });
    const m = await Outbox.findOne({ idempotencyKey: "wa-1" }).lean();
    expect(m?.status).toBe("skipped");
    expect(m?.lastError).toMatch(/pending API documentation/);
  });

  it("failures retry with backoff, then fail; admin retry re-queues", async () => {
    const failing: EmailAdapter = { name: "fail", send: async () => Promise.reject(new Error("provider down")) };
    await enqueue({ channel: "email", to: "f@example.com", text: "x", template: "t", idempotencyKey: "fail-1" });
    await processOutbox({ email: failing });
    let m = await Outbox.findOne({ idempotencyKey: "fail-1" }).lean();
    expect(m?.status).toBe("pending");
    expect(m!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    for (let i = 0; i < 5; i++) {
      await Outbox.updateOne({ idempotencyKey: "fail-1" }, { $set: { nextAttemptAt: new Date(0) } });
      await processOutbox({ email: failing });
    }
    m = await Outbox.findOne({ idempotencyKey: "fail-1" }).lean();
    expect(m?.status).toBe("failed");
    expect(await retryOutboxMessage(m!._id.toString())).toBe(true);
    await processOutbox();
    expect((await Outbox.findOne({ idempotencyKey: "fail-1" }).lean())?.status).toBe("simulated");
  });

  it("marketing announcements skip opted-out companies; transactional ones do not; double submit is idempotent", async () => {
    await setCommsOptOut(b, true);
    const req = { title: "Visitor promotion", body: "Share your booth on social media.", category: "marketing" as const, audience: "selected" as const, companyIds: [a.companyId!, b.companyId!], channels: ["in_app" as const, "email" as const], requestId: "req-marketing-1" };
    const r1 = await sendAnnouncement(admin, req);
    expect(r1).toMatchObject({ recipients: 1, skippedOptOut: 1 });
    const r2 = await sendAnnouncement(admin, req);
    expect(r2.duplicate).toBe(true);
    expect(await Notification.countDocuments({ userId: b.userId, title: "Visitor promotion" })).toBe(0);
    expect(await Notification.countDocuments({ userId: a.userId, title: "Visitor promotion" })).toBe(1);
    const t = await sendAnnouncement(admin, { ...req, title: "Venue gate change", category: "transactional", requestId: "req-tx-1" });
    expect(t).toMatchObject({ recipients: 2, skippedOptOut: 0 });
  });
});

describe("uploads", () => {
  it("accepts a small valid brochure and persists its attachment metadata", async () => {
    const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(90 * 1024 - 9)]);
    const asset = await uploadAsset(a, { kind: "brochure", filename: "brochure.pdf", data: pdf });
    expect(asset.mime).toBe("application/pdf");
    expect(asset.size).toBe(90 * 1024);
    expect(await Asset.exists({ _id: asset._id, companyId: a.companyId, kind: "brochure" })).toBeTruthy();
  });

  it("rejects spoofed types and oversize files; stores sanitized names under random keys", async () => {
    await expect(uploadAsset(a, { kind: "logo", filename: "logo.png", data: Buffer.from("%PDF-1.4 not an image") })).rejects.toThrow(/Invalid file type/);
    await expect(uploadAsset(a, { kind: "logo", filename: "x.png", data: Buffer.concat([pngBuffer(), Buffer.alloc(5 * 1024 * 1024)]) })).rejects.toThrow(/at most 5 MB/);
    await expect(uploadAsset(a, { kind: "brochure", filename: "x.pdf", data: Buffer.from("%PDF-1.4 /JavaScript (app.alert(1))") })).rejects.toThrow(/scripts/);
    const ok = await uploadAsset(a, { kind: "logo", filename: "../../evil<script>.png", data: pngBuffer() });
    expect(ok.originalName).toBe("evil_script_.png");
    expect(ok.storageKey).toMatch(/^[a-f0-9]{24}\/[a-f0-9]{24}\/logo\/[0-9a-f-]{36}\.png$/);
    await expect(uploadAsset(a, { kind: "catalogue_image", filename: "x.png", data: pngBuffer() })).rejects.toThrow();
  });
});
