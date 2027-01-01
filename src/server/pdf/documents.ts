import QRCode from "qrcode";
import { Company, Event, EventConfig, ModuleSubmission, Stall, type CompanyDoc, type EventConfigDoc, type EventDoc, type ModuleSubmissionDoc, type PassDoc, type StallDoc } from "@/server/models";
import { PASS_TYPE_LABELS, SCHEME_LABELS } from "@/lib/constants";
import { formatDateRange, formatIST, formatISTDate } from "@/lib/dates";
import type { PassDraft, PossessionData } from "@/lib/schemas";
import { appUrl } from "@/server/messaging/templates";
import { verificationPath } from "@/server/services/passes";
import { BRAND, createDoc, decoratePages, docToBuffer, drawTable, font, keyValue, pdfText } from "./kit";

async function loadContext(eventId: PassDoc["eventId"], companyId: PassDoc["companyId"]) {
  const [event, company, stall, config] = await Promise.all([
    Event.findById(eventId).lean<EventDoc>(),
    Company.findById(companyId).lean<CompanyDoc>(),
    Stall.findOne({ eventId, companyId }).lean<StallDoc>(),
    EventConfig.findOne({ eventId }, { schedule: 1 }).lean<EventConfigDoc>(),
  ]);
  return { event, company, stall, config };
}

function companyName(c: CompanyDoc | null) {
  return c ? c.displayName || c.legalName : "—";
}

function stallText(s: StallDoc | null) {
  return s ? `Hall ${s.hall} · Stall ${s.stallNumber} · ${s.areaSqm} m² · ${SCHEME_LABELS[s.scheme]}` : "—";
}

function eventLine(event: EventDoc | null) {
  return event ? `${event.shortName} · ${formatDateRange(new Date(event.startDate), new Date(event.endDate))} · ${event.venue}` : "—";
}

export async function renderPassPdf(pass: PassDoc): Promise<Buffer> {
  const { event, company, stall } = await loadContext(pass.eventId, pass.companyId);
  const data = (pass.submitted ?? pass.draft) as PassDraft;
  const approved = pass.status === "approved" && pass.approvedVersion === pass.version && !!pass.verifyNonce;
  const doc = createDoc({ title: `${PASS_TYPE_LABELS[pass.type]} ${pass.passNumber}` });
  font(doc, "Display").fontSize(22).fillColor(BRAND.black).text(pdfText(PASS_TYPE_LABELS[pass.type].toUpperCase()), { align: "left" });
  font(doc, "Bold").fontSize(14).fillColor(BRAND.dark).text(pdfText(`${pass.passNumber}  ·  Version ${pass.version}`));
  doc.moveDown(0.3);

  const statusText = approved ? "APPROVED" : pass.status === "revoked" ? "REVOKED – NOT VALID" : "NOT APPROVED – NOT VALID";
  const y0 = doc.y;
  doc.save().rect(doc.page.margins.left, y0, 260, 24).fill(approved ? BRAND.yellow : "#B00020").restore();
  font(doc, "Bold").fontSize(11).fillColor(approved ? BRAND.black : "#FFFFFF").text(statusText, doc.page.margins.left + 8, y0 + 6);
  doc.y = y0 + 34;

  const qrPath = approved ? verificationPath(pass) : null;
  if (qrPath) {
    const png = await QRCode.toBuffer(appUrl(qrPath), { errorCorrectionLevel: "M", margin: 1, width: 300 });
    doc.image(png, doc.page.width - doc.page.margins.right - 120, 96, { width: 120 });
    font(doc, "Body").fontSize(6.5).fillColor(BRAND.grey).text("Organizer verification", doc.page.width - doc.page.margins.right - 130, 220, { width: 140, align: "center" });
  }

  keyValue(doc, [
    ["Exhibition", eventLine(event)],
    ["Exhibitor", companyName(company)],
    ["Stall", stallText(stall)],
    ...(pass.type === "temporary_removal" ? ([["Reason for Removal", data?.reason ?? ""]] as [string, string][]) : []),
    ["Vehicle Type", data?.vehicleType || "—"],
    ["Vehicle Number", data?.vehicleNumber || "—"],
    ["Driver", [data?.driverName, data?.driverPhone].filter(Boolean).join(" · ") || "—"],
    ["Approved", approved ? formatIST(pass.approvedAt) : "—"],
  ]);
  doc.moveDown(0.5);
  drawTable(
    doc,
    [
      { key: "n", header: "#", width: 0.4 },
      { key: "description", header: "Description", width: 4 },
      { key: "qty", header: "Qty", width: 0.8, align: "right" },
      { key: "unit", header: "Unit", width: 0.9 },
      { key: "serial", header: "Serial Number", width: 1.6 },
      { key: "remarks", header: "Remarks", width: 2.2 },
    ],
    (data?.items ?? []).map((i, idx) => ({ n: idx + 1, ...i })),
    { title: "Items", fontSize: 8.5 },
  );
  if (pass.type === "exit" && pass.warnings?.length) {
    const KIND: Record<string, string> = { missing_on_exit: "Not on exit passes", quantity_differs: "Quantity differs", not_on_entry: "Not on entry passes" };
    drawTable(
      doc,
      [
        { key: "kind", header: "Difference", width: 2 },
        { key: "description", header: "Item", width: 3 },
        { key: "entryQty", header: "Entry Qty", width: 1, align: "right" },
        { key: "exitQty", header: "Exit Qty", width: 1, align: "right" },
      ],
      pass.warnings.map((w) => ({ ...w, kind: KIND[w.kind] ?? w.kind })),
      { title: "Reviewed Company-wide Entry / Exit Differences" },
    );
  }
doc.moveDown(0.8);

const noteX = doc.page.margins.left;
const noteWidth =
  doc.page.width -
  doc.page.margins.left -
  doc.page.margins.right;

font(doc, "Body")
  .fontSize(8)
  .fillColor(BRAND.grey)
  .text(
    pdfText(
      "Note: This pass is valid only after organizer approval and QR verification. Any changes to the submitted details require fresh approval and a new QR code. The previous pass will no longer be valid."
    ),
    noteX,
    doc.y,
    {
      width: noteWidth,
      align: "left",
      lineGap: 2,
    }
  );

decoratePages(doc, PASS_TYPE_LABELS[pass.type], event?.shortName);
return docToBuffer(doc);
}

export async function renderPossessionPdf(eventId: PassDoc["eventId"], companyId: PassDoc["companyId"], number: string | null): Promise<Buffer> {
  const { event, company, stall, config } = await loadContext(eventId, companyId);
  const sub = await ModuleSubmission.findOne({ eventId, companyId, module: "possession" }).lean<ModuleSubmissionDoc>();
  const d = (sub?.submitted ?? {}) as Partial<PossessionData>;
  const scheme = stall?.scheme;
  const label = scheme === "outdoor_bare" ? "Outdoor Bare Space Possession" : scheme === "indoor_bare" ? "Indoor Bare Space Possession" : "Shell Scheme Possession";
  const possessionFrom = config?.schedule?.find((s) => s.label === label)?.start ?? null;
  const doc = createDoc({ title: "Stall Possession Authorization" });
  font(doc, "Display").fontSize(22).fillColor(BRAND.black).text("STALL POSSESSION AUTHORIZATION");
  if (number) font(doc, "Bold").fontSize(11).fillColor(BRAND.dark).text(pdfText(`Document No. ${number}`));
  doc.moveDown(0.5);
  keyValue(doc, [
    ["Exhibition", eventLine(event)],
    ["Exhibitor", company?.legalName ?? "—"],
    ["Stall", stallText(stall)],
    ["Authorized Representative", [d.representativeName, d.designation].filter(Boolean).join(", ") || "—"],
    ["Contact", [d.phone, d.email].filter(Boolean).join(" · ") || "—"],
    ...(possessionFrom ? ([["Possession From", formatIST(possessionFrom)]] as [string, string][]) : []),
    ["Authorized On", sub?.review?.decision === "approved" ? formatIST(sub.review.at) : "—"],
  ]);
  doc.moveDown(0.5);
  font(doc, "Body").fontSize(9.5).fillColor(BRAND.black);
  doc.text(
    pdfText(
      "The exhibitor named above has authorized the representative above to take possession of the stall on its behalf. Full payment has been confirmed and, for bare space, the stall design has been approved by the organizers.",
    ),
  );
  decoratePages(doc, "Stall Possession Authorization", event?.shortName);
  return docToBuffer(doc);
}

export async function renderBonafidePdf(eventId: PassDoc["eventId"], companyId: PassDoc["companyId"], number: string | null, issuedAt: Date | null): Promise<Buffer> {
  const { event, company, stall } = await loadContext(eventId, companyId);
  const doc = createDoc({ title: "Bonafide Exhibitor Certificate" });
  if (number) font(doc, "Bold").fontSize(9).fillColor(BRAND.dark).text(pdfText(`Document No. ${number}`), { align: "right" });
  doc.moveDown(1.2);
  font(doc, "Display").fontSize(28).fillColor(BRAND.black).text("BONAFIDE EXHIBITOR CERTIFICATE", { align: "center" });
  doc.moveDown(1.2);
  font(doc, "Body").fontSize(11).fillColor(BRAND.black);
  doc.text(pdfText("This is to certify that"), { align: "center" });
  doc.moveDown(0.6);
  font(doc, "Bold").fontSize(16).text(pdfText(company?.legalName ?? "—"), { align: "center" });
  if (company?.address?.city) font(doc, "Body").fontSize(10).text(pdfText([company.address.line1, company.address.city, company.address.state, company.country].filter(Boolean).join(", ")), { align: "center" });
  doc.moveDown(0.8);
  font(doc, "Body").fontSize(11).text(
    pdfText(
      `is a bonafide exhibitor at the ${event?.shortName ?? "exhibition"}, held from ${formatISTDate(event?.startDate)} to ${formatISTDate(event?.endDate)} at ${event?.venue ?? ""}, occupying Stall ${stall ? `${stall.stallNumber}, Hall ${stall.hall}` : "—"}.`,
    ),
    { align: "center" },
  );
  doc.moveDown(0.8);
  font(doc, "Body").fontSize(10).text(pdfText("Goods brought to the venue are for the purpose of exhibition and will be returned after the exhibition."), { align: "center" });
  doc.moveDown(2);
  font(doc, "Body").fontSize(9).fillColor(BRAND.dark).text(pdfText(`Issued by Futurex Trade Fair & Events Pvt Ltd on ${formatISTDate(issuedAt)}.`), { align: "center" });
  decoratePages(doc, "Bonafide Exhibitor Certificate", event?.shortName);
  return docToBuffer(doc);
}
