"use server";
import { run } from "@/server/action";
import { assertAdmin } from "@/server/actor";
import { badRequest } from "@/server/errors";
import { parseBadgeWorkbook } from "@/server/services/badge-import";

export async function previewBadgeWorkbookAction(data: FormData) {
  return run(async actor => {
    assertAdmin(actor);
    const file = data.get("file");
    if (!file || typeof file === "string" || !file.name.toLowerCase().endsWith(".xlsx") || file.size <= 0 || file.size > 900_000)
      throw badRequest("Choose a .xlsx file under 900 KB.");
    return parseBadgeWorkbook(Buffer.from(await file.arrayBuffer()));
  });
}
