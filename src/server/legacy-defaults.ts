/**
 * Phase 1 default texts, kept verbatim ONLY so the Phase 2 migration can recognise configuration that
 * an administrator never edited (and therefore may be replaced safely). Not used for new installs.
 */
// Schedule labels from the historical manual with dates left unpublished (null) until configured.
export const LEGACY_ILLUSTRATION_CREDIT = "Illustrative image – original drawing created for Futurex Exhibitor Connect (not supplier stock).";

export const LEGACY_DEFAULT_SCHEDULE = [
  { label: "Exhibition open days", start: new Date("2027-01-07T00:00:00+05:30"), end: new Date("2027-01-10T00:00:00+05:30"), allDay: true, notes: "Daily visitor timings to be announced." },
  { label: "Stall possession – outdoor bare space", start: null, end: null, allDay: false, notes: "" },
  { label: "Stall possession – indoor bare (raw) space", start: null, end: null, allDay: false, notes: "" },
  { label: "Stall possession – shell scheme", start: null, end: null, allDay: false, notes: "" },
  { label: "Machinery placement – outdoor", start: null, end: null, allDay: false, notes: "" },
  { label: "Machinery placement – indoor", start: null, end: null, allDay: false, notes: "" },
  { label: "Fabrication structure to be completed", start: null, end: null, allDay: false, notes: "" },
  { label: "Exit of fabrication personnel from halls", start: null, end: null, allDay: false, notes: "" },
  { label: "Dismantling start & completion", start: null, end: null, allDay: false, notes: "" },
];

export const LEGACY_DESIGN_TERMS_TITLE = "Stand design, fabrication & conduct declaration";
export const LEGACY_DESIGN_TERMS_BODY = `By submitting this form the exhibitor confirms, for itself and its appointed fabricator/contractor:

1. Design. The uploaded PDF shows the plan, elevation and perspective of the stand. Construction and display will strictly conform to the design approved by the organiser.
2. Height. Indoor bare stands must not exceed {{indoorMaxHeightFeet}} feet. Outdoor stand heights are subject to organiser approval.
3. Prefabrication. Stands will not be fabricated or built from scratch inside the halls. Sub-sections will be prefabricated and fitted inside. Only finishing and touch-up painting (not complete painting) is permitted inside the hall, without spillage.
4. Debris. Cut-offs, packing material and debris will be removed from the stand and hall every day of build-up and dismantling.
5. Aisles. Aisles will not be blocked. Packing cases, crates and material left in aisles may be removed on the organiser's instruction at the exhibitor's cost.
6. Boundaries. No part of any structure or exhibit will extend beyond the allocated stand boundary. No suspension from the hall ceiling, no fixings to floors, walls or other parts of the building, and no grouting or digging.
7. Back wall and neighbours. A finished back wall will be provided (except island or peninsula stands). The design will not block or box in neighbouring stands, and visible rear surfaces will be finished.
8. Adjacent shell stands. Walls of adjacent shell-scheme stands will not be used; the bare stand will build its own partition walls. Shell panels will not be nailed, drilled or punctured.
9. Carpet and floor protection. Carpets and aisles will be protected (plastic sheet, plywood or used carpet) during build-up, move-in and move-out. Bare stands lay their own floor covering.
10. Damage. The exhibitor is responsible for any damage to venue property, walls, flooring or shell structures caused by itself or its contractor, and for any charges levied by the venue.
11. Contractor conduct. The exhibitor is responsible for the behaviour of its appointed contractor and for completing work within the build-up schedule published by the organiser.
12. Security deposit. A refundable security deposit of {{depositINR}} per stall is payable to the organiser offline before stall possession. Deductions may apply if these rules or the published schedule are not followed.
13. Electrical work. Electrical work will be carried out by licensed personnel; power is energised only after organiser inspection.`;

export const LEGACY_GENERAL_TERMS_TITLE = "Exhibitor rules & manual summary (2027)";
export const LEGACY_GENERAL_TERMS_BODY = `This summary is adapted from the organiser's exhibitor manual. Dates, timings and official contractors for 2027 are published in the portal schedule and support directory once confirmed.

Badges. Exhibitor badges are free, non-transferable and for staff manning the stand only. They must not be given to contractors or suppliers.

Bonafide exhibitor certificate. Issued in the portal after the organiser confirms full payment.

Possession of stands. Given only after full payment of all dues, a possession authorisation naming your representative (submitted in this portal) and, for bare space, an approved stand design.

Shell scheme. Facilities are allocated by stall area; no credit is given for unused items. Shell panels must not be painted, nailed, drilled or punctured; use adhesive tape or cyma hooks. The standard socket is for laptops, TVs and phones, not machinery.

Construction and display. Nothing may project beyond the stand boundary. Stand entries should allow safe visitor movement. Naked lights, flashing lights and neon signs are not permitted. Audio-visual sound levels must not disturb neighbours.

Demonstrations and working exhibits. Provide full details of moving parts, naked flame/heat, lasers, load and noise in the machinery form. Controls must be isolated from visitors. Organiser approval of a demonstration is not a safety certification; the exhibitor remains responsible for safe operation.

Electrical supply. Three phase 400/440 V and single phase 230 V, ±10%. Use distribution boards, isolation switches and armoured cables or metal conduits. Connected load must not exceed the load applied for. Install stabilisers/UPS for sensitive equipment.

Freight handling. Only the organiser-appointed official freight forwarder may handle goods inside the halls and operate lifting equipment, unless items can be hand-carried by one person.

Removal of exhibits. No goods may be removed during open hours. Removing an item during show days requires an approved temporary goods removal pass. Final exit requires an exit pass, issued only after organiser and applicable contractor dues are cleared.

Liability and insurance. The organiser accepts no liability for loss or damage to exhibits or injury to personnel. Exhibitors are strongly advised to insure machinery, transit, loading/unloading, personnel and third-party liability.

Force majeure. The exhibition may be postponed, shortened or extended for causes outside the organiser's control.

Conduct and cleaning. Stands must be staffed during open hours. The exhibition area is a no-smoking zone. Exhibitors are responsible for damage or dilapidation caused by themselves or their contractors.

Sale of exhibits. Goods brought for exhibition may not be sold at the venue.`;

export const LEGACY_DEFAULT_FAQ = [
  {
    question: "How many exhibitor badges do we get?",
    answer: "By default 2 badges per 9 m² of stall area, rounded up (9 m² → 2, 12 m² → 3, 18 m² → 4). The organiser may adjust your entitlement. Badges are free and printed by the organiser.",
  },
  {
    question: "Are furniture and extra power chargeable?",
    answer: "Yes. Items are charged at the listed rates plus 18% GST. The organiser issues a proforma invoice and payment is made offline. There is no online payment in this portal.",
  },
  {
    question: "Is power charged per day?",
    answer: "No. For each phase, build-up kW and show kW are added together and multiplied by the rate once.",
  },
  {
    question: "Can we change a form after submitting?",
    answer: "Yes, until the form's deadline. Every re-submission is recorded as a new revision and the organiser is notified. After the deadline the form locks; contact the organiser if you need an unlock.",
  },
  {
    question: "We have a bare space stall. Can we use our own fabricator?",
    answer: "Yes. Choose self or external fabrication in the stand design form, upload your design PDF and accept the declaration. Possession is given after design approval, full payment and the refundable security deposit (paid offline).",
  },
  {
    question: "Who can see our catalogue entry and marketing assets?",
    answer: "Only the organiser team. Nothing is published unless you give marketing consent, which you can withdraw at any time from your profile.",
  },
];

