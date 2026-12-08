import { redirect } from "next/navigation";
import { requireExhibitorPage } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  await requireExhibitorPage();
  redirect("/portal/downloads#official-documents");
}
