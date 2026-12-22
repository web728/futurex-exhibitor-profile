
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";

import {
  ArrowLeft,
  LogOut,
  ShieldCheck,
} from "lucide-react";

import { AuthFrame } from "@/components/auth-frame";
import { LogoutForm } from "@/components/logout-form";
import { PasswordForm } from "@/components/password-form";
import { Alert } from "@/components/ui";

import {
  changePasswordAction,
  logoutAction,
} from "@/app/actions/auth";

import { getSession } from "@/server/session";
import { cn } from "@/lib/utils";
import { safeVerifyReturn, withVerifyReturn } from "@/lib/verify-return";

export const metadata: Metadata = {
  title: "Change Password",
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

const navigationClass = cn(
  "inline-flex min-h-10 min-w-0",
  "items-center justify-center gap-2",
  "rounded-[3px] px-2.5 py-2",
  "text-sm font-semibold leading-snug",
  "text-steel transition-colors duration-150",
  "hover:bg-mist hover:text-ink",
);

export default async function ChangePasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const callbackUrl = safeVerifyReturn((await searchParams).callbackUrl);
  const session = await getSession();

  if (!session) {
    redirect(withVerifyReturn("/login", callbackUrl));
  }

  const { actor, mustChangePassword } = session;

  return (
    <AuthFrame
      title="Change Password"
      subtitle={actor.email}
    >
      <div className="min-w-0 space-y-5 sm:space-y-6">

        {/* Account security information */}
        <div className="flex min-w-0 items-start gap-3 rounded-[3px] border border-line bg-mist/40 p-3.5 sm:p-4">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-[3px] border border-line bg-white">
            <ShieldCheck
              className="size-5 text-ink"
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-snug text-ink">
              Account Security
            </p>

            <p className="mt-1 text-xs leading-relaxed text-steel">
              Choose a strong, unique password to
              keep your account secure.
            </p>
          </div>
        </div>

        {/* Mandatory password change */}
        {mustChangePassword ? (
          <Alert
            tone="warn"
            title="Temporary Password"
          >
            You must set your own password before
            continuing to the portal.
          </Alert>
        ) : null}

        {/* Password change form */}
        <div className="min-w-0">
          <PasswordForm
            action={changePasswordAction}
            callbackUrl={callbackUrl ?? undefined}
            withCurrent
            submitLabel="Change Password"
            email={actor.email}
          />
        </div>

        {/* Navigation and account actions */}
        <div
          className={cn(
            "flex flex-wrap items-center",
            "gap-2 border-t border-line pt-4",
            mustChangePassword
              ? "justify-end"
              : "justify-between",
          )}
        >
          {!mustChangePassword ? (
            <Link
              href="/"
              className={navigationClass}
            >
              <ArrowLeft
                className="size-4 shrink-0"
                aria-hidden="true"
              />

              <span className="min-w-0">
                Back to Portal
              </span>
            </Link>
          ) : null}

          <LogoutForm
            action={logoutAction}
            className="min-w-0"
          >
            <button
              type="submit"
              className={cn(
                navigationClass,
                "hover:bg-bad-soft hover:text-bad",
              )}
            >
              <LogOut
                className="size-4 shrink-0"
                aria-hidden="true"
              />

              <span className="min-w-0">
                Sign Out
              </span>
            </button>
          </LogoutForm>
        </div>
      </div>
    </AuthFrame>
  );
}
