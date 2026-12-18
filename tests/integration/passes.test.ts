import { beforeAll, describe, expect, it } from "vitest";
import { Pass } from "@/server/models";
import {
  createRemovalPass,
  ensureEntryPass,
  ensureExitPass,
  getCompanyPasses,
  passToken,
  reviewPass,
  revokePass,
  savePassDraft,
  submitPass,
  verificationPath,
  verifyPass,
} from "@/server/services/passes";
import { setClearance } from "@/server/services/clearance";
import { renderPassPdf } from "@/server/pdf/documents";
import { makeAdmin, makeExhibitor, setupEvent } from "../support/factory";
import type { Actor } from "@/server/actor";

let admin: Actor;
beforeAll(async () => {
  await setupEvent();
  admin = await makeAdmin("admin");
});

const items = [
  { description: "Slurry pump", qty: "2", unit: "pcs", serial: "SP-1", remarks: "" },
  { description: "Brochures", qty: "10", unit: "box", serial: "", remarks: "" },
];

async function submitted(e: Actor, passId: string, draft: object) {
  const p = await Pass.findById(passId).lean();
  await savePassDraft(e, passId, draft, p!.docVersion);
  const p2 = await Pass.findById(passId).lean();
  return submitPass(e, passId, p2!.docVersion);
}

function qrParts(path: string) {
  const u = new URL(`https://x${path}`);
  return { n: u.searchParams.get("n")!, v: Number(u.searchParams.get("v")), t: u.searchParams.get("t")! };
}

describe("pass numbering", () => {
  it("assigns unique numbers under concurrency and one entry pass per company", async () => {
    const companies = await Promise.all(Array.from({ length: 12 }, () => makeExhibitor(admin)));
    const passes = await Promise.all(companies.map((c) => ensureEntryPass(c)));
    const numbers = passes.map((p) => p.passNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers.every((n) => /^OMIE27-ME-\d{4}$/.test(n))).toBe(true);
    // same company racing itself still yields exactly one pass
    const same = await Promise.all(Array.from({ length: 6 }, () => ensureEntryPass(companies[0])));
    expect(new Set(same.map((p) => p._id.toString())).size).toBe(1);
    expect(await Pass.countDocuments({ companyId: companies[0].companyId, type: "material_entry" })).toBe(1);
  });
});

describe("entry pass lifecycle and QR", () => {
  it("approval issues a QR; revision keeps number but invalidates old QR; revocation invalidates", async () => {
    const e = await makeExhibitor(admin);
    const pass = await ensureEntryPass(e);
    await expect(submitted(e, pass._id.toString(), { items: [] })).rejects.toMatchObject({ code: "validation" });
    await submitted(e, pass._id.toString(), { items, vehicleNumber: "OD02AB1234", driverName: "Ram", driverPhone: "+91 90000 00000" });
    await reviewPass(admin, pass._id.toString(), "approved", 1, "");
    let p = await Pass.findById(pass._id).lean();
    const v1 = qrParts(verificationPath(p!)!);
    expect(v1.v).toBe(1);
    expect((await verifyPass(admin, v1.n, v1.v, v1.t)).valid).toBe(true);
    // exhibitors cannot verify (no security/public login)
    await expect(verifyPass(e, v1.n, v1.v, v1.t)).rejects.toThrow();
    // forged token
    expect((await verifyPass(admin, v1.n, v1.v, "a".repeat(40))).valid).toBe(false);

    // revision: same number, version 2, old QR invalid immediately
    await submitted(e, pass._id.toString(), { items: [...items, { description: "Banner", qty: "1", unit: "pcs", serial: "", remarks: "" }] });
    p = await Pass.findById(pass._id).lean();
    expect(p!.passNumber).toBe(pass.passNumber);
    expect(p!.version).toBe(2);
    expect(p!.status).toBe("submitted");
    expect((await verifyPass(admin, v1.n, v1.v, v1.t)).valid).toBe(false);
    await expect(reviewPass(admin, pass._id.toString(), "approved", 1, "")).rejects.toMatchObject({ code: "conflict" });
    await reviewPass(admin, pass._id.toString(), "approved", 2, "");
    p = await Pass.findById(pass._id).lean();
    const v2 = qrParts(verificationPath(p!)!);
    expect((await verifyPass(admin, v2.n, v2.v, v2.t)).valid).toBe(true);
    const stale = await verifyPass(admin, v1.n, v1.v, v1.t);
    expect(stale.valid).toBe(false);

    const pdf = await renderPassPdf(p!);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

    await revokePass(admin, pass._id.toString(), "Vehicle mismatch");
    const revoked = await verifyPass(admin, v2.n, v2.v, v2.t);
    expect(revoked.valid).toBe(false);
    if (!revoked.valid) expect(revoked.reason).toMatch(/revoked/i);
    // token derivation is bound to the nonce
    expect(passToken(pass._id.toString(), 2, "n1")).not.toBe(passToken(pass._id.toString(), 2, "n2"));
  });

  it("temporary removal requires a reason and gets its own number", async () => {
    const e = await makeExhibitor(admin);
    const r = await createRemovalPass(e);
    expect(r.passNumber).toMatch(/-TR-/);
    await expect(submitted(e, r._id.toString(), { items })).rejects.toMatchObject({ code: "validation" });
    await submitted(e, r._id.toString(), { items, reason: "Demo at client site" });
    const r2 = await createRemovalPass(e);
    expect(r2.passNumber).not.toBe(r.passNumber);
  });
});

describe("exit pass", () => {
  it("allows submission before clearance, but requires release for approval; prefills entry items", async () => {
    const e = await makeExhibitor(admin);
    const entry = await ensureEntryPass(e);
    await submitted(e, entry._id.toString(), { items });
    expect((await getCompanyPasses(e)).exitUnlocked).toBe(false);
    await expect(setClearance(admin, e.companyId!, "exitReleased", true)).rejects.toThrow(/organizer dues/);
    const exit = await ensureExitPass(e);
    expect(exit.passNumber).toMatch(/-EX-/);
    expect(exit.draft.items.map((i) => i.description)).toEqual(["Slurry pump", "Brochures"]);
    const res = await submitted(e, exit._id.toString(), { items: [{ ...items[0] }, { ...items[1], qty: "4" }, { description: "Sample kit", qty: "1", unit: "pcs", serial: "", remarks: "" }] });
    expect(res.warnings.map((w) => w.kind).sort()).toEqual(["not_on_entry", "quantity_differs"]);
    const pending = (await Pass.findById(exit._id).lean())!;
    expect(pending.status).toBe("submitted");
    expect(verificationPath(pending)).toBeNull();
    expect((await verifyPass(admin, pending.passNumber, 1, "a".repeat(40))).valid).toBe(false);
    await expect(reviewPass(admin, exit._id.toString(), "approved", 1, "")).rejects.toThrow(/clearance/i);
    await reviewPass(admin, exit._id.toString(), "changes_requested", 1, "Confirm transport");
    await submitted(e, exit._id.toString(), { items });
    await reviewPass(admin, exit._id.toString(), "rejected", 2, "Update material details");
    await submitted(e, exit._id.toString(), { items });
    await setClearance(admin, e.companyId!, "organizerDues", true, "Cleared at site office");
    await expect(setClearance(admin, e.companyId!, "exitReleased", true)).rejects.toThrow(/contractor dues/);
    await setClearance(admin, e.companyId!, "contractorDues", false, "No contractor services", true);
    await setClearance(admin, e.companyId!, "exitReleased", true);
    await reviewPass(admin, exit._id.toString(), "approved", 3, "");
    const approved = (await Pass.findById(exit._id).lean())!;
    expect(approved.status).toBe("approved");
    const qr = qrParts(verificationPath(approved)!);
    expect((await verifyPass(admin, qr.n, qr.v, qr.t)).valid).toBe(true);
    await setClearance(admin, e.companyId!, "organizerDues", false, "Dues correction");
    expect((await Pass.findById(exit._id).lean())?.status).toBe("revoked");
    expect((await verifyPass(admin, qr.n, qr.v, qr.t)).valid).toBe(false);
    expect((await getCompanyPasses(e)).exitUnlocked).toBe(false);
  });

  it("allows exit first and reconciles against an entry submitted later", async () => {
    const e = await makeExhibitor(admin);
    const other = await makeExhibitor(admin);
    const exit = await ensureExitPass(e);
    expect(exit.draft.items).toEqual([]);
    expect((await ensureExitPass(e))._id.toString()).toBe(exit._id.toString());
    await expect(savePassDraft(other, exit._id.toString(), { items }, exit.docVersion)).rejects.toThrow();
    await expect(ensureExitPass(admin)).rejects.toThrow();
    const first = await submitted(e, exit._id.toString(), { items });
    expect(first.warnings).toHaveLength(items.length);
    const entry = await ensureEntryPass(e);
    await submitted(e, entry._id.toString(), { items });
    await setClearance(admin, e.companyId!, "organizerDues", true);
    await setClearance(admin, e.companyId!, "contractorDues", true);
    await setClearance(admin, e.companyId!, "exitReleased", true);
    await reviewPass(admin, exit._id.toString(), "approved", 1, "");
    expect((await Pass.findById(exit._id).lean())!.warnings).toEqual([]);
  });
});
