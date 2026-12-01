import ExcelJS from "exceljs";
import { Types } from "mongoose";
import { escapeSpreadsheetCell } from "@/lib/sanitize";
import { assertAdmin, oid, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { badRequest, notFound } from "@/server/errors";
import { Event, type EventDoc } from "@/server/models";
import { createDoc, decoratePages, docToBuffer, drawTable, font, BRAND, pdfText } from "@/server/pdf/kit";
import { getReport, loadReportData, type ReportSection } from "./definitions";

export type ReportScope = { kind: "consolidated" } | { kind: "selected"; companyIds: string[] } | { kind: "individual"; companyId: string };
export type ReportFormat = "xlsx" | "pdf";

export async function renderXlsx(title: string, sections: ReportSection[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Futurex Exhibitor Connect";
  wb.created = new Date();
  const usedNames = new Set<string>();
  for (const s of sections) {
    let sheetName = s.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 28) || "Sheet";
    while (usedNames.has(sheetName)) sheetName = `${sheetName.slice(0, 25)} ${usedNames.size}`;
    usedNames.add(sheetName);
    const ws = wb.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = s.columns.map((c) => ({ header: c.header, key: c.key, width: c.xlsxWidth ?? Math.max(10, Math.min(40, c.header.length + 4)) }));
    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF202222" } };
    header.alignment = { vertical: "middle", wrapText: true };
    for (const row of s.rows) {
      const safe: Record<string, unknown> = {};
      for (const c of s.columns) safe[c.key] = escapeSpreadsheetCell(row[c.key] ?? null);
      ws.addRow(safe);
    }
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.columns.length } };
  }
  const meta = wb.addWorksheet("About");
  meta.addRow([escapeSpreadsheetCell(title)]);
  meta.addRow([`Generated ${new Date().toISOString()} (UTC). Amounts in indicated currency; kW to 2 decimals. Confidential – organizer use only.`]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function renderPdf(title: string, subtitle: string, sections: ReportSection[], landscape: boolean): Promise<Buffer> {
  const doc = createDoc({ title, landscape });
  font(doc, "Bold").fontSize(9).fillColor(BRAND.grey).text(pdfText(subtitle));
  doc.moveDown(0.5);
  for (const s of sections) drawTable(doc, s.columns, s.rows, { title: s.title });
  decoratePages(doc, title, subtitle);
  return docToBuffer(doc);
}

export async function generateReport(actor: Actor, key: string, scope: ReportScope, format: ReportFormat): Promise<{ filename: string; contentType: string; body: Buffer }> {
  assertAdmin(actor);
  const def = getReport(key);
  if (!def) throw notFound("Unknown report.");
  const eventId = oid(actor.eventId);
  let companyIds: Types.ObjectId[] | null = null;
  if (scope.kind === "individual") companyIds = [oid(scope.companyId)];
  if (scope.kind === "selected") {
    if (!scope.companyIds.length) throw badRequest("Select at least one exhibitor.");
    if (scope.companyIds.length > 1000) throw badRequest("Too many exhibitors selected.");
    companyIds = scope.companyIds.map(oid);
  }
  const data = await loadReportData(eventId, companyIds);
  const sections = await def.build(data, {});
  const event = await Event.findById(eventId).lean<EventDoc>();
  const scopeLabel = scope.kind === "consolidated" ? "All exhibitors" : scope.kind === "individual" ? (data.companies[0] ? data.companies[0].displayName || data.companies[0].legalName : "Exhibitor") : `${data.companies.length} selected exhibitors`;
  const subtitle = `${event?.shortName ?? ""} · ${scopeLabel}`;
  const stamp = new Date().toISOString().slice(0, 10);
  const body = format === "xlsx" ? await renderXlsx(def.title, sections) : await renderPdf(def.title, subtitle, sections, def.landscape);
  await audit(actor, "report.exported", { type: "report", id: key }, { format, scope: scope.kind, companies: data.companies.length });
  return {
    filename: `${key}-${scope.kind}-${stamp}.${format}`,
    contentType: format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
    body,
  };
}
