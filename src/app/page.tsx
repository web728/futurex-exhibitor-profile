
import { redirect } from "next/navigation";
import { getSession, isDepartment } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  if (session.mustChangePassword) {
    redirect("/account/password");
  }

  const destination =
    session.actor.role === "exhibitor"
      ? "/portal"
      : isDepartment(session.actor.role) ? "/department" : "/admin";

  redirect(destination);
}
