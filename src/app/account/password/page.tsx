import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { AuthFrame } from "@/components/auth-frame";
import { PasswordForm } from "@/components/password-form";
import { Alert } from "@/components/ui";
import { changePasswordAction, logoutAction } from "@/app/actions/auth";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "Change Password" };
export const dynamic = "force-dynamic";

export default async function ChangePasswordPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  return (
    <AuthFrame title="Change Password" subtitle={s.actor.email}>
      {s.mustChangePassword ? (
        <Alert tone="warn" className="mb-4" title="Temporary Password">
          Choose your own password to continue.
        </Alert>
      ) : null}
      <PasswordForm action={changePasswordAction} withCurrent submitLabel="Change Password" email={s.actor.email} />
      <div className="mt-4 flex justify-between text-sm">
        {!s.mustChangePassword ? (
          <Link href="/" className="underline">
            Back to Portal
          </Link>
        ) : (
          <span />
        )}
        <form action={logoutAction}>
          <button type="submit" className="underline">
            Sign Out
          </button>
        </form>
      </div>
    </AuthFrame>
  );
}
