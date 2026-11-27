/**
 * 2027 defaults derived from CONFIG.json, REQUIREMENTS.md and the Phase 2 instructions. The provisional schedule
 * is calculated from the 2025 manual's offsets relative to the opening day (see docs/2027_PROVISIONAL_SCHEDULE.md).
 * Old bank details, sample exhibitor data and the 12 ft height are intentionally NOT included.
 */
import { MODULE_KEYS, type ModuleKey, type ScheduleCategory } from "@/lib/constants";
import type { ShellBand } from "@/lib/calc";

const ist = (local: string) => new Date(`${local}+05:30`);

export const DEFAULT_EVENT = {
  slug: "omie-2027",
  name: "Odisha Mining & Infrastructure International Expo 2027",
  shortName: "5th Odisha Mining & Infrastructure International Expo 2027",
  edition: 5,
  // 7–10 Jan 2027, IST
  startDate: ist("2027-01-07T00:00:00"),
  endDate: ist("2027-01-10T23:59:59"),
  venue: "Baramunda Ground, Bhubaneswar, Odisha, India",
  timezone: "Asia/Kolkata",
  currency: "INR",
  passPrefix: "OMIE27",
};

export const DEFAULT_VISITOR_HOURS = { open: "11:00", close: "20:00" };

export const DEFAULT_SHELL_BANDS: ShellBand[] = [
  { minArea: 9, maxArea: 12, table: 1, chair: 2, spotlight: 3, dustbin: 1, socket: 1, provisional: false },
  { minArea: 15, maxArea: 18, table: 2, chair: 4, spotlight: 6, dustbin: 2, socket: 2, provisional: false },
  { minArea: 20, maxArea: 36, table: 3, chair: 6, spotlight: 12, dustbin: 3, socket: 3, provisional: false },
  { minArea: 45, maxArea: 45, table: 4, chair: 8, spotlight: 15, dustbin: 4, socket: 4, provisional: true },
  { minArea: 54, maxArea: 54, table: 5, chair: 10, spotlight: 18, dustbin: 5, socket: 5, provisional: true },
];

export const DEFAULT_FURNITURE: { name: string; priceINR: number; description: string; image: string }[] = [
  { name: "Black Leather Chair", priceINR: 800, description: "Visitor chair, black upholstery.", image: "/furniture/chair.svg" },
  { name: "Glass Round Table", priceINR: 2500, description: "Round table with glass top.", image: "/furniture/glass-table.svg" },
  { name: "Information Counter", priceINR: 2000, description: "Lockable information counter.", image: "/furniture/counter.svg" },
  { name: "Shelf", priceINR: 1000, description: "Wall-mounted display shelf.", image: "/furniture/shelf.svg" },
  { name: "Folding Brochure Rack", priceINR: 2000, description: "Free-standing literature rack.", image: "/furniture/brochure-rack.svg" },
  { name: "100W Spot Light", priceINR: 1000, description: "Additional 100 W spot light.", image: "/furniture/spotlight.svg" },
  { name: "5A Power Socket", priceINR: 1000, description: "For laptops, TVs and phones (not machinery).", image: "/furniture/socket.svg" },
  { name: "150W Metal Light", priceINR: 2500, description: "150 W metal halide flood light.", image: "/furniture/metal-light.svg" },
  { name: "TV", priceINR: 10000, description: "Screen size and mounting to be confirmed by the organizers.", image: "/furniture/tv.svg" },
];

export const ILLUSTRATION_CREDIT = "Representative illustration";

export function emptyDeadlines(): Record<ModuleKey, Date | null> {
  const d = {} as Record<ModuleKey, Date | null>;
  for (const k of MODULE_KEYS) d[k] = null;
  return d;
}

/** Provisional 2027 form deadlines (IST, end of day). Opening day D0 = 7 Jan 2027. */
export const PROVISIONAL_DEADLINES: Record<ModuleKey, Date> = {
  design: ist("2026-12-14T23:59:00"), // D-24, as Form B (10 Feb 2025 = D-24)
  machinery: ist("2026-12-14T23:59:00"), // D-24, as manual §5f (machine specifications)
  catalogue: ist("2026-12-15T23:59:00"), // D-23, directory print lead time
  fascia: ist("2026-12-18T23:59:00"), // D-20, fascia lettering lead time
  furniture: ist("2026-12-18T23:59:00"), // D-20
  power: ist("2026-12-18T23:59:00"), // D-20
  badges: ist("2026-12-28T23:59:00"), // D-10, badge printing
  possession: ist("2026-12-28T23:59:00"), // before outdoor possession on 30 Dec
};

export interface DefaultScheduleEntry {
  label: string;
  category: ScheduleCategory;
  start: Date | null;
  end: Date | null;
  allDay: boolean;
  notes: string;
}

/** Provisional 2027 operational schedule (IST). Offsets from the 2025 manual; see docs/2027_PROVISIONAL_SCHEDULE.md. */
export const DEFAULT_SCHEDULE: DefaultScheduleEntry[] = [
  { label: "Outdoor Bare Space Possession", category: "possession", start: ist("2026-12-30T11:00:00"), end: ist("2027-01-04T22:00:00"), allDay: false, notes: "Outdoor construction to be completed by the end time." },
  { label: "Indoor Bare Space Possession", category: "possession", start: ist("2027-01-02T11:00:00"), end: null, allDay: false, notes: "" },
  { label: "Shell Scheme Possession", category: "possession", start: ist("2027-01-05T13:00:00"), end: null, allDay: false, notes: "" },
  { label: "Heavy Machinery Placement – Outdoor", category: "machinery", start: ist("2027-01-02T11:00:00"), end: ist("2027-01-04T19:00:00"), allDay: false, notes: "" },
  { label: "Heavy Machinery Placement – Indoor", category: "machinery", start: ist("2027-01-02T11:00:00"), end: ist("2027-01-04T19:00:00"), allDay: false, notes: "" },
  { label: "Material Entry by Vehicle", category: "material", start: ist("2027-01-02T11:00:00"), end: ist("2027-01-05T20:00:00"), allDay: false, notes: "No vehicle movement into halls after the end time." },
  { label: "Fabrication Completion (Structure)", category: "fabrication", start: null, end: ist("2027-01-05T18:00:00"), allDay: false, notes: "" },
  { label: "Exit of Fabrication Personnel", category: "fabrication", start: null, end: ist("2027-01-05T23:00:00"), allDay: false, notes: "No contractor work on 6 January." },
  { label: "Final Stall Readiness", category: "exhibition", start: null, end: ist("2027-01-06T18:00:00"), allDay: false, notes: "Exhibits and displays in place." },
  { label: "Exhibition Opening", category: "exhibition", start: ist("2027-01-07T11:00:00"), end: null, allDay: false, notes: "Exhibitor access from 10:00 AM daily." },
  { label: "Exhibition Closing", category: "exhibition", start: ist("2027-01-10T20:00:00"), end: null, allDay: false, notes: "Stalls must remain manned until closing." },
  { label: "Utilities Disconnection", category: "dismantling", start: ist("2027-01-10T20:15:00"), end: null, allDay: false, notes: "" },
  { label: "Shell Scheme Material Removal", category: "material", start: ist("2027-01-10T20:00:00"), end: ist("2027-01-10T23:00:00"), allDay: false, notes: "Exit Gate Pass required." },
  { label: "Dismantling", category: "dismantling", start: ist("2027-01-10T20:00:00"), end: ist("2027-01-11T12:00:00"), allDay: false, notes: "" },
  { label: "Final Material Removal (Bare and Outdoor Space)", category: "material", start: ist("2027-01-10T20:00:00"), end: ist("2027-01-11T12:00:00"), allDay: false, notes: "Exit Gate Pass required." },
  { label: "Venue Handover", category: "dismantling", start: null, end: ist("2027-01-11T18:00:00"), allDay: false, notes: "" },
];

export const DESIGN_TERMS_TITLE = "Stall Design, Fabrication and Conduct Declaration";
export const DESIGN_TERMS_BODY = `By submitting this form the exhibitor confirms, for itself and its appointed fabricator/contractor:

1. Design. The uploaded PDF shows the plan, elevation and perspective of the stall. Construction and display will strictly conform to the design approved by the organizers.
2. Height. Indoor bare stalls must not exceed {{indoorMaxHeightFeet}} feet. Outdoor stall heights are subject to organizer approval.
3. Prefabrication. Stalls will not be fabricated or built from scratch inside the halls. Sub-sections will be prefabricated and fitted inside. Only finishing and touch-up painting (not complete painting) is permitted inside the hall, without spillage.
4. Debris. Cut-offs, packing material and debris will be removed from the stall and hall every day of buildup and dismantling.
5. Aisles. Aisles will not be blocked. Packing cases, crates and material left in aisles may be removed on the organizers' instruction at the exhibitor's cost.
6. Boundaries. No part of any structure or exhibit will extend beyond the allocated stall boundary. No suspension from the hall ceiling, no fixings to floors, walls or other parts of the building, and no grouting or digging.
7. Back wall and neighbours. A finished back wall will be provided (except island or peninsula stalls). The design will not block or box in neighbouring stalls, and visible rear surfaces will be finished.
8. Adjacent shell stalls. Walls of adjacent shell scheme stalls will not be used; the bare stall will build its own partition walls. Shell panels will not be nailed, drilled or punctured.
9. Carpet and floor protection. Carpets and aisles will be protected (plastic sheet, plywood or used carpet) during buildup, move-in and move-out. Bare stalls lay their own floor covering.
10. Damage. The exhibitor is responsible for any damage to venue property, walls, flooring or shell structures caused by itself or its contractor, and for any charges levied by the venue.
11. Contractor conduct. The exhibitor is responsible for the behaviour of its appointed contractor and for completing work within the published buildup schedule.
12. Security deposit. A refundable security deposit of {{depositINR}} per stall is payable to the organizers before stall possession. Deductions may apply if these rules or the published schedule are not followed.
13. Electrical work. Electrical work will be carried out by licensed personnel; power is energised only after organizer inspection.`;

export const GENERAL_TERMS_TITLE = "Exhibitor Rules";
export const GENERAL_TERMS_BODY = `Badges. Exhibitor badges are free, non-transferable and for staff manning the stall only. They must not be given to contractors or suppliers.

Bonafide Exhibitor Certificate. Issued after the organizers confirm full payment.

Stall possession. Given only after full payment of all dues, a Stall Possession Authorization naming your representative and, for bare space, an approved stall design.

Shell scheme. Facilities are allocated by stall area; no credit is given for unused items. Shell panels must not be painted, nailed, drilled or punctured; use adhesive tape or cyma hooks. The standard socket is for laptops, TVs and phones, not machinery.

Construction and display. Nothing may project beyond the stall boundary. Stall entries should allow safe visitor movement. Naked lights, flashing lights and neon signs are not permitted. Audio-visual sound levels must not disturb neighbours.

Machinery and working exhibits. Machinery must be installed and operated safely in line with venue regulations, with controls isolated from visitors. The organizers may stop any activity they consider unsafe. The exhibitor remains responsible for safe operation.

Electrical supply. Three phase 400/440 V and single phase 230 V, ±10%. Use distribution boards, isolation switches and armoured cables or metal conduits. Connected load must not exceed the load applied for. Install stabilisers/UPS for sensitive equipment.

Freight handling. Only the official freight forwarder appointed by the organizers may handle goods inside the halls and operate lifting equipment, unless items can be hand-carried by one person.

Removal of exhibits. No goods may be removed during visitor hours. Removing an item during exhibition days requires an approved Temporary Material Removal Pass. Final removal requires an Exit Gate Pass, issued after organizer and applicable contractor dues are cleared.

Liability and insurance. The organizers accept no liability for loss or damage to exhibits or injury to personnel. Exhibitors are strongly advised to insure machinery, transit, loading/unloading, personnel and third-party liability.

Force majeure. The exhibition may be postponed, shortened or extended for causes outside the organizers' control.

Conduct and cleaning. Stalls must be staffed during visitor hours. The exhibition area is a no-smoking zone. Exhibitors are responsible for damage or dilapidation caused by themselves or their contractors.

Sale of exhibits. Goods brought for exhibition may not be sold at the venue.`;

export const DEFAULT_FAQ = [
  {
    question: "How many exhibitor badges do we get?",
    answer: "Two badges per 9 m² of stall area, rounded up (9 m² → 2, 12 m² → 3, 18 m² → 4). The organizers may adjust the entitlement. Badges are free.",
  },
  {
    question: "Are furniture and additional power chargeable?",
    answer: "Yes, at the listed rates plus 18% GST. A pro forma invoice will be issued by the organizers.",
  },
  {
    question: "Is power charged per day?",
    answer: "No. For each phase, buildup and exhibition-period kW are added together and charged once.",
  },
  {
    question: "Can we change a form after submitting?",
    answer: "Yes, until the form's deadline. Each change is recorded as a new revision. After the deadline the form locks; contact the organizers if you need it reopened.",
  },
  {
    question: "Can we use our own fabricator for a bare space stall?",
    answer: "Yes. Register your fabricator and upload your design in Stall Design and Fabricator Registration. Possession is given after design approval, full payment and the refundable security deposit.",
  },
  {
    question: "Who can see our directory entry and marketing assets?",
    answer: "Only the organizers. Nothing is published without your marketing consent, which you can withdraw at any time in Directory and Marketing.",
  },
];

/** Substitute configuration values into terms text. */
export function renderTerms(body: string, values: { indoorMaxHeightFeet: number; depositINR: string }): string {
  return body.replaceAll("{{indoorMaxHeightFeet}}", String(values.indoorMaxHeightFeet)).replaceAll("{{depositINR}}", values.depositINR);
}
