import { redirect } from "next/navigation";
import { getSession } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.mustChangePassword) redirect("/account/password");
  redirect(s.actor.role === "exhibitor" ? "/portal" : "/admin");
}
