import { z } from "zod";
import {
  DIMENSION_UNITS,
  MAX_PRODUCT_PHOTOS,
  MAX_WORDS,
  REPRESENTATION_TYPES,
  SCHEDULE_CATEGORIES,
  SCHEMES,
  SERVICE_CATEGORIES,
  UNLOADING_METHODS,
  WEIGHT_UNITS,
  type ModuleKey,
} from "./constants";
import { wordCount, validateFascia, isEmail } from "./text";
import { safeHttpsUrl } from "./sanitize";
import { normalizeSocialLink, type SocialPlatform } from "./social-links";

export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, { error: "Invalid id" });
const str = (max: number) => z.string().max(max, { error: `Maximum ${max} characters` });
const optStr = (max: number) => str(max).optional().default("");

export const PHONE_RE = /^\+?[0-9][0-9 \-()]{6,19}$/;
export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const IEC_RE = /^[A-Z0-9]{10}$/;
const KW_RE = /^\d{1,5}(\.\d{1,2})?$/;
const DECIMAL_RE = /^\d{1,7}(\.\d{1,3})?$/;

export interface FieldError {
  path: string;
  message: string;
}

// ---------------------------------------------------------------------------
// Profile & stall
// ---------------------------------------------------------------------------

const addressSchema = z.object({
  line1: optStr(200),
  line2: optStr(200),
  city: optStr(100),
  state: optStr(100),
  postalCode: optStr(20),
});
export type Address = z.infer<typeof addressSchema>;

const socialLink = (platform: SocialPlatform) =>
  str(2048).trim().refine((value) => normalizeSocialLink(platform, value) !== null, {
    error: "Enter a valid HTTPS profile link for this platform.",
  }).transform((value) => normalizeSocialLink(platform, value) ?? "").optional();

export const profileSchema = z
  .object({
    legalName: str(200).trim().min(2, { error: "Legal company name is required" }),
    displayName: str(120).trim().min(2, { error: "Display name is required" }),
    address: addressSchema.refine((a) => a.line1.trim() && a.city.trim(), { error: "Address line 1 and city are required" }),
    country: str(80).trim().min(2, { error: "Country is required" }),
    website: optStr(300),
    socialLinks: z.object({
      facebook: socialLink("facebook"),
      linkedin: socialLink("linkedin"),
      instagram: socialLink("instagram"),
      twitter: socialLink("twitter"),
    }).optional(),
    contact: z.object({
      name: str(120).trim().min(2, { error: "Contact name is required" }),
      designation: optStr(120),
      phone: str(25).trim().regex(PHONE_RE, { error: "Enter a valid phone number" }),
      email: str(254).trim().refine(isEmail, { error: "Enter a valid email" }),
    }),
    gstin: optStr(15).transform((v) => v.trim().toUpperCase()).refine((v) => !v || GSTIN_RE.test(v), { error: "GSTIN must be 15 characters, e.g. 21ABCDE1234F1Z5" }),
    iec: optStr(10).transform((v) => v.trim().toUpperCase()).refine((v) => !v || IEC_RE.test(v), { error: "IEC must be 10 letters/digits" }),
    billingSameAsAddress: z.boolean().default(true),
    billingAddress: addressSchema.optional(),
  })
  .superRefine((p, ctx) => {
    if (!p.billingSameAsAddress && !(p.billingAddress?.line1?.trim() && p.billingAddress?.city?.trim())) {
      ctx.addIssue({ code: "custom", path: ["billingAddress"], message: "Billing address line 1 and city are required" });
    }
  });
export type ProfileInput = z.input<typeof profileSchema>;
export type ProfileData = z.output<typeof profileSchema>;

export const stallSchema = z.object({
  stallNumber: str(20).trim().min(1, { error: "Stall number is required" }).transform((v) => v.toUpperCase()),
  hall: str(40).trim().min(1, { error: "Hall / zone is required" }).transform((v) => v.toUpperCase()),
  zone: optStr(40),
  areaSqm: z
    .union([z.number(), z.string()])
    .transform((v) => String(v).trim())
    .refine((v) => /^\d{1,5}(\.\d{1,2})?$/.test(v) && Number(v) > 0, { error: "Area must be a positive number (max 2 decimals)" })
    .transform((v) => Number(v)),
  scheme: z.enum(SCHEMES, { error: "Select the stall scheme" }),
});
export type StallInput = z.input<typeof stallSchema>;

// ---------------------------------------------------------------------------
// Module drafts (lenient; autosave accepts incomplete data but enforces types and bounds)
// ---------------------------------------------------------------------------

export const fasciaDraft = z.object({ name: optStr(120) });
export type FasciaData = z.infer<typeof fasciaDraft>;

export const furnitureDraft = z.object({
  lines: z
    .array(z.object({ itemId: objectId, qty: z.number().int().min(0).max(999) }))
    .max(100)
    .default([]),
});
export type FurnitureData = z.infer<typeof furnitureDraft>;

const kwField = optStr(10).refine((v) => !v || KW_RE.test(v.trim()), { error: "Use a number with at most 2 decimals" });
const phaseDraft = z.object({ buildupKw: kwField, showKw: kwField }).default({ buildupKw: "", showKw: "" });
export const powerDraft = z.object({ single: phaseDraft, three: phaseDraft });
export type PowerData = z.infer<typeof powerDraft>;

const representedSchema = z
  .object({
    companyName: optStr(200),
    address: optStr(400),
    country: optStr(80),
    contactName: optStr(120),
    phone: optStr(25),
    email: optStr(254),
    website: optStr(300),
  })
  .default({ companyName: "", address: "", country: "", contactName: "", phone: "", email: "", website: "" });

export const catalogueDraft = z.object({
  representation: z.enum(REPRESENTATION_TYPES).nullable().default(null),
  represented: representedSchema,
  productsDescription: optStr(1500),
  productsDisplayed: optStr(1500),
  targetBuyers: optStr(1000),
  videoLink: optStr(2048),
  logoAssetId: objectId.nullable().default(null),
  brochureAssetId: objectId.nullable().default(null),
  videoAssetId: objectId.nullable().default(null),
  productPhotoAssetIds: z.array(objectId).max(MAX_PRODUCT_PHOTOS, { error: `Maximum ${MAX_PRODUCT_PHOTOS} product photos` }).default([]),
});
export type CatalogueData = z.infer<typeof catalogueDraft>;

export const designDraft = z.object({
  fabricatorType: z.enum(["self", "external"]).nullable().default(null),
  fabricator: z
    .object({
      companyName: optStr(200),
      contactName: optStr(120),
      phone: optStr(25),
      email: optStr(254),
      address: optStr(400),
    })
    .default({ companyName: "", contactName: "", phone: "", email: "", address: "" }),
  designPdfAssetId: objectId.nullable().default(null),
  heightFeet: optStr(8),
  notes: optStr(1000),
  declarationAccepted: z.boolean().default(false),
  /** Terms version displayed when the box was ticked; the server only keeps acceptance for the current version. */
  declarationTermsVersion: optStr(60),
});
export type DesignData = z.infer<typeof designDraft>;

/**
 * Backward compatibility for machinery items saved before Phase 2:
 * - `arrivalAt` ("YYYY-MM-DDTHH:mm") is split into `arrivalDate` / `arrivalTime`;
 * - `unloadingOther` becomes `handlingDetails`;
 * - removed Live Demonstration fields (`liveDemo`, `demo`) are dropped by the object schema (unknown keys are stripped).
 */
function upgradeLegacyMachineryItem(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const r = { ...(raw as Record<string, unknown>) };
  if (typeof r.arrivalAt === "string" && !r.arrivalDate) {
    const [date = "", time = ""] = r.arrivalAt.split("T");
    r.arrivalDate = date;
    r.arrivalTime = time.slice(0, 5);
  }
  if (typeof r.unloadingOther === "string" && !r.handlingDetails) r.handlingDetails = r.unloadingOther;
  delete r.arrivalAt;
  delete r.unloadingOther;
  delete r.liveDemo;
  delete r.demo;
  return r;
}

export const machineryItemDraft = z.preprocess(
  upgradeLegacyMachineryItem,
  z.object({
    name: optStr(200),
    type: optStr(120),
    quantity: optStr(5),
    length: optStr(12),
    width: optStr(12),
    height: optStr(12),
    dimensionUnit: z.enum(DIMENSION_UNITS).default("m"),
    weight: optStr(12),
    weightUnit: z.enum(WEIGHT_UNITS).default("kg"),
    placement: z.enum(["indoor", "outdoor"]).default("indoor"),
    arrivalDate: optStr(10),
    arrivalTime: optStr(5),
    unloading: z.enum(UNLOADING_METHODS).default("none"),
    handlingDetails: optStr(300),
    transport: optStr(300),
    remarks: optStr(500),
  }),
);
export type MachineryItem = z.infer<typeof machineryItemDraft>;
export const machineryDraft = z.object({ items: z.array(machineryItemDraft).max(50).default([]) });
export type MachineryData = z.infer<typeof machineryDraft>;

export const badgesDraft = z.object({
  persons: z.array(z.object({ name: optStr(120), designation: optStr(120) })).max(500).default([]),
});
export type BadgesData = z.infer<typeof badgesDraft>;

export const possessionDraft = z.object({
  representativeName: optStr(120),
  designation: optStr(120),
  phone: optStr(25),
  email: optStr(254),
});
export type PossessionData = z.infer<typeof possessionDraft>;

export const MODULE_DRAFT_SCHEMAS = {
  catalogue: catalogueDraft,
  fascia: fasciaDraft,
  furniture: furnitureDraft,
  power: powerDraft,
  design: designDraft,
  machinery: machineryDraft,
  badges: badgesDraft,
  possession: possessionDraft,
} as const satisfies Record<ModuleKey, z.ZodType>;

export type ModuleDataMap = {
  catalogue: CatalogueData;
  fascia: FasciaData;
  furniture: FurnitureData;
  power: PowerData;
  design: DesignData;
  machinery: MachineryData;
  badges: BadgesData;
  possession: PossessionData;
};

export function emptyModuleData<K extends ModuleKey>(key: K): ModuleDataMap[K] {
  return MODULE_DRAFT_SCHEMAS[key].parse({}) as ModuleDataMap[K];
}

export function parseDraft<K extends ModuleKey>(key: K, data: unknown): { ok: true; data: ModuleDataMap[K] } | { ok: false; errors: FieldError[] } {
  const r = MODULE_DRAFT_SCHEMAS[key].safeParse(data ?? {});
  if (r.success) return { ok: true, data: r.data as ModuleDataMap[K] };
  return { ok: false, errors: r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) };
}

// ---------------------------------------------------------------------------
// Submit validation (strict, pure). Server adds DB-dependent checks (asset ownership, catalogue).
// ---------------------------------------------------------------------------

export interface SubmitContext {
  scheme: "indoor_shell" | "indoor_bare" | "outdoor_bare" | null;
  badgeCap: number;
  indoorMaxHeightFeet: number;
}

const isPhone = (v: string) => PHONE_RE.test(v.trim());

export function validateSubmit<K extends ModuleKey>(key: K, data: ModuleDataMap[K], ctx: SubmitContext): FieldError[] {
  const e: FieldError[] = [];
  const req = (cond: boolean, path: string, message: string) => {
    if (!cond) e.push({ path, message });
  };
  switch (key) {
    case "fascia": {
      const d = data as FasciaData;
      const r = validateFascia(d.name);
      if (!r.ok) e.push({ path: "name", message: r.error });
      break;
    }
    case "furniture": {
      const d = data as FurnitureData;
      const ordered = d.lines.filter((l) => l.qty > 0);
      req(ordered.length > 0, "lines", "Add at least one item, or choose Not Required.");
      const ids = new Set<string>();
      for (const l of ordered) {
        if (ids.has(l.itemId)) e.push({ path: "lines", message: "Each item can appear only once." });
        ids.add(l.itemId);
      }
      break;
    }
    case "power": {
      const d = data as PowerData;
      const vals = [d.single.buildupKw, d.single.showKw, d.three.buildupKw, d.three.showKw];
      const any = vals.some((v) => v.trim() && Number(v) > 0);
      req(any, "single.buildupKw", "Enter the kW required, or choose Not Required.");
      break;
    }
    case "catalogue": {
      const d = data as CatalogueData;
      req(!!d.representation, "representation", "Select how your company is represented.");
      if (d.representation === "agent" || d.representation === "indian_office") {
        req(!!d.represented.companyName.trim(), "represented.companyName", "Represented company name is required.");
        req(!!d.represented.country.trim(), "represented.country", "Represented company country is required.");
        if (d.represented.email.trim()) req(isEmail(d.represented.email.trim()), "represented.email", "Enter a valid email.");
        if (d.represented.phone.trim()) req(isPhone(d.represented.phone), "represented.phone", "Enter a valid phone number.");
      }
      req(!!d.productsDescription.trim(), "productsDescription", "Describe your products / services.");
      req(wordCount(d.productsDescription) <= MAX_WORDS, "productsDescription", `Maximum ${MAX_WORDS} words.`);
      req(!!d.productsDisplayed.trim(), "productsDisplayed", "List the products you will display.");
      req(wordCount(d.productsDisplayed) <= MAX_WORDS, "productsDisplayed", `Maximum ${MAX_WORDS} words.`);
      req(!!d.logoAssetId, "logoAssetId", "Upload your company logo.");
      if (d.videoLink.trim()) req(!!safeHttpsUrl(d.videoLink), "videoLink", "Video link must be a full https:// address.");
      break;
    }
    case "design": {
      const d = data as DesignData;
      req(!!d.fabricatorType, "fabricatorType", "Select who will fabricate the stand.");
      if (d.fabricatorType === "external") {
        req(!!d.fabricator.companyName.trim(), "fabricator.companyName", "Fabricator company is required.");
        req(!!d.fabricator.contactName.trim(), "fabricator.contactName", "Fabricator contact name is required.");
        req(isPhone(d.fabricator.phone), "fabricator.phone", "Enter a valid fabricator phone.");
        req(isEmail(d.fabricator.email.trim()), "fabricator.email", "Enter a valid fabricator email.");
        req(!!d.fabricator.address.trim(), "fabricator.address", "Fabricator address is required.");
      }
      req(!!d.designPdfAssetId, "designPdfAssetId", "Upload the stall design PDF (plan, elevation and perspective).");
      const h = d.heightFeet.trim();
      req(/^\d{1,3}(\.\d{1,2})?$/.test(h) && Number(h) > 0, "heightFeet", "Enter the maximum stand height in feet.");
      if (ctx.scheme === "indoor_bare" && /^\d/.test(h)) {
        req(Number(h) <= ctx.indoorMaxHeightFeet, "heightFeet", `Indoor stands may not exceed ${ctx.indoorMaxHeightFeet} feet.`);
      }
      req(d.declarationAccepted, "declarationAccepted", "You must accept the fabrication declaration.");
      break;
    }
    case "machinery": {
      const d = data as MachineryData;
      req(d.items.length > 0, "items", "Add at least one item, or choose Not Required.");
      d.items.forEach((it, i) => {
        const p = `items.${i}`;
        req(!!it.name.trim(), `${p}.name`, "Machine name is required.");
        req(/^\d{1,4}$/.test(it.quantity.trim()) && Number(it.quantity) > 0, `${p}.quantity`, "Quantity must be a whole number.");
        for (const f of ["length", "width", "height"] as const) {
          req(DECIMAL_RE.test(it[f].trim()) && Number(it[f]) > 0, `${p}.${f}`, `Enter ${f}.`);
        }
        req(DECIMAL_RE.test(it.weight.trim()) && Number(it.weight) > 0, `${p}.weight`, "Enter weight.");
        req(/^\d{4}-\d{2}-\d{2}$/.test(it.arrivalDate.trim()), `${p}.arrivalDate`, "Enter the expected arrival date.");
        if (it.arrivalTime.trim()) req(/^([01]\d|2[0-3]):[0-5]\d$/.test(it.arrivalTime.trim()), `${p}.arrivalTime`, "Enter a valid time.");
        if (it.unloading === "other") req(!!it.handlingDetails.trim(), `${p}.handlingDetails`, "Describe the handling requirement.");
      });
      break;
    }
    case "badges": {
      const d = data as BadgesData;
      const persons = d.persons.filter((p) => p.name.trim() || p.designation.trim());
      req(persons.length > 0, "persons", "Add at least one person.");
      req(persons.length <= ctx.badgeCap, "persons", `Your entitlement is ${ctx.badgeCap} badge(s).`);
      persons.forEach((p, i) => {
        req(!!p.name.trim(), `persons.${i}.name`, "Name is required.");
        req(!!p.designation.trim(), `persons.${i}.designation`, "Designation is required.");
      });
      break;
    }
    case "possession": {
      const d = data as PossessionData;
      req(!!d.representativeName.trim(), "representativeName", "Representative name is required.");
      req(isPhone(d.phone), "phone", "Enter a valid phone number.");
      if (d.email.trim()) req(isEmail(d.email.trim()), "email", "Enter a valid email.");
      break;
    }
  }
  return e;
}

// ---------------------------------------------------------------------------
// Passes
// ---------------------------------------------------------------------------

export const passItemSchema = z.object({
  description: optStr(200),
  qty: optStr(7),
  unit: optStr(20),
  serial: optStr(100),
  remarks: optStr(300),
});
export type PassItemDraft = z.infer<typeof passItemSchema>;

export const passDraftSchema = z.object({
  items: z.array(passItemSchema).max(200).default([]),
  vehicleType: z.enum(["", "Truck", "Car", "Van", "Tempo / Pickup", "Other"]).default(""),
  driverName: optStr(120),
  driverPhone: optStr(25),
  vehicleNumber: optStr(30),
  reason: optStr(500),
  remarks: optStr(500),
});
export type PassDraft = z.infer<typeof passDraftSchema>;

export function validatePassSubmit(type: "material_entry" | "temporary_removal" | "exit", d: PassDraft): FieldError[] {
  const e: FieldError[] = [];
  const items = d.items.filter((i) => i.description.trim() || i.qty.trim());
  if (items.length === 0) e.push({ path: "items", message: "Add at least one item." });
  items.forEach((it, i) => {
    if (!it.description.trim()) e.push({ path: `items.${i}.description`, message: "Description is required." });
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(it.qty.trim()) || Number(it.qty) <= 0) e.push({ path: `items.${i}.qty`, message: "Quantity must be positive." });
    if (!it.unit.trim()) e.push({ path: `items.${i}.unit`, message: "Unit is required (e.g. pcs, boxes)." });
  });
  if (type === "temporary_removal" && !d.reason.trim()) e.push({ path: "reason", message: "Reason for removal is required." });
  if (d.driverPhone.trim() && !PHONE_RE.test(d.driverPhone.trim())) e.push({ path: "driverPhone", message: "Enter a valid phone number." });
  return e;
}

// ---------------------------------------------------------------------------
// Configuration pieces
// ---------------------------------------------------------------------------

export const serviceEntrySchema = z.object({
  category: z.enum(SERVICE_CATEGORIES),
  name: str(200).trim().min(1),
  contactName: optStr(120),
  phone: optStr(60),
  email: optStr(254),
  address: optStr(400),
  website: optStr(300),
  notes: optStr(500),
  published: z.boolean().default(false),
  verified: z.boolean().default(false),
});

export const contactEntrySchema = z.object({
  name: str(120).trim().min(1),
  role: optStr(120),
  phone: optStr(60),
  email: optStr(254),
  published: z.boolean().default(false),
  verified: z.boolean().default(false),
});

export const faqEntrySchema = z.object({ question: str(300).trim().min(3), answer: str(3000).trim().min(1), published: z.boolean().default(true) });

export const scheduleEntrySchema = z.object({
  label: str(150).trim().min(1),
  category: z.enum(SCHEDULE_CATEGORIES).default("other"),
  start: z.string().nullable().default(null),
  end: z.string().nullable().default(null),
  notes: optStr(300),
});
