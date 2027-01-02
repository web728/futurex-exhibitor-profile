import ExcelJS from "exceljs";
import { groupBadgeRows } from "@/lib/badge-import";
import { badRequest } from "@/server/errors";

export async function parseBadgeWorkbook(buffer: Buffer) {
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(buffer as unknown as ArrayBuffer); }
  catch { throw badRequest("Unable to read Excel. Choose a valid .xlsx file."); }
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount > 2001) throw badRequest("Use a worksheet with at most 2,000 badge rows.");
  const rows: { company: string; name: string; designation: string }[] = [];
  sheet.eachRow((row, n) => {
    const [company, name, designation] = [1, 2, 3].map(c => row.getCell(c).text.trim());
    if (![company, name, designation].some(Boolean)) return;
    if (n === 1 && /^company( name)?$/i.test(company) && /^(full |person |badge )?name$/i.test(name) && /^designation$/i.test(designation)) return;
    if (!company || !name || !designation || company.length > 200 || name.length > 120 || designation.length > 120)
      throw badRequest(`Row ${n}: enter company, full name and designation (maximum 120 characters per person field).`);
    rows.push({ company, name, designation });
  });
  if (!rows.length) throw badRequest("No badge rows found. Use columns A: Company, B: Full Name, C: Designation.");
  return groupBadgeRows(rows);
}
