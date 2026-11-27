/**
 * SYNTHETIC demo data for local development and E2E tests only. All companies, people and emails
 * are fictitious (*.example.com). No data from the historical reference forms is used.
 */
import { CatalogueItem, Clearance, Company, Membership, ModuleSubmission, User } from "../../src/server/models";
import { ensureEventSetup, getConfig } from "../../src/server/services/event";
import { createExhibitorAccount } from "../../src/server/services/accounts";
import { saveDraft, submitModule, getModuleView, markNotRequired } from "../../src/server/services/modules";
import { updateProfile } from "../../src/server/services/profile";
import { ensureEntryPass, savePassDraft, submitPass } from "../../src/server/services/passes";
import { hashPassword } from "../../src/server/security/crypto";
import { runMigrations } from "../../src/server/migrations";
import type { Actor } from "../../src/server/actor";
import type { ModuleKey, Scheme } from "../../src/lib/constants";

export const DEMO = {
  superEmail: "super.admin@futurex.com",
  adminEmail: "ops.admin@futurex.com",
  shellEmail: "shell.exhibitor@futurex.com",
  bareEmail: "bare.exhibitor@futurex.com",
  outdoorEmail: "outdoor.exhibitor@futurex.com",
};

const COMPANIES: { email: string; name: string; stall: string; hall: string; area: number; scheme: Scheme; city: string }[] = [
  { email: DEMO.shellEmail, name: "Demo Drilling Tools Pvt Ltd", stall: "A01", hall: "H1", area: 9, scheme: "indoor_shell", city: "Bhubaneswar" },
  { email: DEMO.bareEmail, name: "Sample Conveyor Systems Ltd", stall: "B10", hall: "H2", area: 36, scheme: "indoor_bare", city: "Kolkata" },
  { email: DEMO.outdoorEmail, name: "Example Earthmovers India Pvt Ltd", stall: "OD05", hall: "OUTDOOR", area: 120, scheme: "outdoor_bare", city: "Pune" },
  { email: "shell.two@demo.example.com", name: "Test Safety Equipment Co", stall: "A02", hall: "H1", area: 12, scheme: "indoor_shell", city: "Raipur" },
  { email: "shell.three@demo.example.com", name: "Mock Mining Software LLP", stall: "A03", hall: "H1", area: 18, scheme: "indoor_shell", city: "Hyderabad" },
  { email: "shell.odd@demo.example.com", name: "Placeholder Pumps Pvt Ltd", stall: "A04", hall: "H1", area: 13, scheme: "indoor_shell", city: "Nagpur" },
  { email: "shell.big@demo.example.com", name: "Illustrative Crushers Ltd", stall: "A20", hall: "H1", area: 45, scheme: "indoor_shell", city: "Chennai" },
  { email: "duplicate.stall@demo.example.com", name: "Duplicate Stall Demo Ltd", stall: "A03", hall: "H1", area: 9, scheme: "indoor_shell", city: "Delhi" },
];

async function ensureUser(email: string, name: string, role: "super_admin" | "admin", password: string) {
  const existing = await User.findOne({ email }).lean();
  if (existing) return existing;
  return (await User.create({ email, name, role, status: "active", passwordHash: await hashPassword(password), passwordChangedAt: new Date() })).toObject();
}

async function submit(actor: Actor, m: ModuleKey, data: unknown) {
  let v = await getModuleView(actor, m);
  await saveDraft(actor, m, data, v.version);
  v = await getModuleView(actor, m);
  await submitModule(actor, m, v.version);
}

export async function seedDemo(password: string) {
  const { event } = await ensureEventSetup();
  await runMigrations();
  const superUser = await ensureUser(DEMO.superEmail, "Demo Super Admin", "super_admin", password);
  await ensureUser(DEMO.adminEmail, "Demo Ops Admin", "admin", password);
  const admin: Actor = { userId: superUser._id.toString(), role: "super_admin", email: superUser.email, name: superUser.name, eventId: event._id.toString(), companyId: null };
  const pwHash = await hashPassword(password);
  const actors: Record<string, Actor> = {};
  for (const c of COMPANIES) {
    let company = await Company.findOne({ eventId: event._id, accountEmail: c.email }).lean();
    if (!company) {
      await createExhibitorAccount(admin, { email: c.email, companyName: c.name, contactName: "Demo Contact", phone: "+91 90000 00000", stallNumber: c.stall, hall: c.hall, areaSqm: c.area, scheme: c.scheme }, { sendInvite: false });
      company = await Company.findOne({ eventId: event._id, accountEmail: c.email }).lean();
      await User.updateOne({ email: c.email }, { $set: { status: "active", passwordHash: pwHash, passwordChangedAt: new Date() } });
    }
    const m = await Membership.findOne({ eventId: event._id, companyId: company!._id }).lean();
    const u = await User.findById(m!.userId).lean();
    actors[c.email] = { userId: u!._id.toString(), role: "exhibitor", email: u!.email, name: u!.name, eventId: event._id.toString(), companyId: company!._id.toString() };
    if (!company!.profileCompletedAt) {
      await updateProfile(actors[c.email], {
        legalName: c.name,
        displayName: c.name.replace(/ (Pvt Ltd|Ltd|LLP|Co)$/, ""),
        address: { line1: "Plot 1, Demo Industrial Estate", line2: "", city: c.city, state: "", postalCode: "000000" },
        country: "India",
        website: "",
        contact: { name: "Demo Contact", designation: "Manager", phone: "+91 90000 00000", email: c.email },
        gstin: "",
        iec: "",
        billingSameAsAddress: true,
        expectedVersion: company!.version,
      });
    }
  }
  // A few realistic states for screens and E2E (idempotent: only when nothing submitted yet)
  const shell = actors[DEMO.shellEmail];
  if (!(await ModuleSubmission.exists({ companyId: shell.companyId, module: "fascia" }))) {
    const chair = await CatalogueItem.findOne({ eventId: event._id, name: "Black Leather Chair" }).lean();
    const table = await CatalogueItem.findOne({ eventId: event._id, name: "Glass Round Table" }).lean();
    await submit(shell, "fascia", { name: "DEMO DRILLING TOOLS" });
    await submit(shell, "furniture", { lines: [{ itemId: chair!._id.toString(), qty: 2 }, { itemId: table!._id.toString(), qty: 1 }] });
    await submit(shell, "power", { single: { buildupKw: "1", showKw: "7" }, three: { buildupKw: "", showKw: "" } });
    const two = actors["shell.two@demo.example.com"];
    const v = await getModuleView(two, "machinery");
    await markNotRequired(two, "machinery", v.version);
    const entry = await ensureEntryPass(shell);
    await savePassDraft(shell, entry._id.toString(), { items: [{ description: "Demo rock drill", qty: "1", unit: "pcs", serial: "DRD-001", remarks: "" }] }, entry.docVersion);
    const p = await (await import("../../src/server/models")).Pass.findById(entry._id).lean();
    await submitPass(shell, entry._id.toString(), p!.docVersion);
    await Clearance.updateOne({ companyId: shell.companyId }, { $set: { "fullPayment.value": true, "fullPayment.byName": "Demo seed", "fullPayment.at": new Date(), "fullPayment.note": "Synthetic demo" } });
  }
  const cfg = await getConfig(event._id);
  return { event, admin, actors, configVersion: cfg.version };
}
