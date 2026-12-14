import ExcelJS from "exceljs";
import { routeHandler, fileResponse } from "@/server/route";
import { assertEngagementEnabled } from "@/server/engagement-enabled";
import { audit } from "@/server/audit";
import { staffDashboard } from "@/server/services/engagement";
export const dynamic = "force-dynamic";
export const GET = routeHandler(async (req, actor) => {
  assertEngagementEnabled();
  const selected = new URL(req.url).searchParams.get("companyId") ?? undefined;
  const data = await staffDashboard(actor, true, selected);
  const workbook = new ExcelJS.Workbook();
  function sheet(name: string, columns: string[], rows: Record<string, unknown>[]) {
    const ws = workbook.addWorksheet(name);
    ws.columns = columns.map((key) => ({ header: key, key, width: key === "notes" || key === "message" ? 55 : 24 }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    for (const row of rows) ws.addRow(Object.fromEntries(columns.map((key) => [key, row[key] ?? ""])));
  }
  sheet("Summary", ["metric", "value"], [
    { metric: "Total booth visits", value: data.totalBoothVisits }, { metric: "Unique booth visitors", value: data.uniqueBoothVisitors },
    { metric: "Unique booth relationships", value: data.boothRelationships }, { metric: "Repeat booth visits", value: data.repeatVisits },
    { metric: "Entrance scans", value: data.totalEntranceScans }, { metric: "Unique entrance visitors", value: data.uniqueEntranceVisitors },
  ]);
  sheet("Daily totals", ["day", "kind", "visits", "uniqueVisitors", "relationships"], data.daily);
  if (data.admin) sheet("Exhibitor summary", ["exhibitor", "unique", "total"], data.companyStats);
  sheet("Unique leads", ["name", "company", "designation", "verification", "email", "phone", "exhibitor", "hall", "stall", "visits", "rating", "temperature", "notes", "stage", "nextAction", "followUpOn", "observedAt"], data.leads);
  sheet("Visit history", ["name", "company", "designation", "verification", "email", "phone", "exhibitor", "hall", "stall", "kind", "observedAt", "receivedAt", "offline", "verifiedAtCapture", "rating", "temperature", "notes", "visits"], data.rows);
  sheet("Meetings", ["name", "company", "email", "phone", "exhibitor", "day", "time", "message", "status"], data.meetings);
  if (data.admin && !data.selectedCompany) sheet("Registrations", ["name", "email", "company", "status", "source"], data.visitors);
  const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
  await audit(actor, "visitor.engagement_exported", { type: "visitor_engagement", companyId: actor.companyId }, { visits: data.rows.length, meetings: data.meetings.length });
  return fileResponse(bytes, { filename: selected ? `futurex-visitor-engagement-${selected}.xlsx` : "futurex-visitor-engagement.xlsx", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", length: bytes.length });
});
