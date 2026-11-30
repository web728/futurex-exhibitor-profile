
import type { Metadata } from "next";
import Link from "next/link";

import {
  ArrowLeft,
  ShieldCheck,
} from "lucide-react";

import { AuthFrame } from "@/components/auth-frame";
import { PasswordForm } from "@/components/password-form";
import { resetPasswordAction } from "@/app/actions/auth";

export const metadata: Metadata = {
  title: "Reset Password",
  referrer: "no-referrer",
};

interface ResetPageProps {
  params: Promise<{
    token: string;
  }>;
}

export default async function ResetPage({
  params,
}: ResetPageProps) {
  const { token } = await params;

  return (
    <AuthFrame
      title="New Password"
      subtitle="Choose a new password to regain access to your account."
    >
      <div className="min-w-0 space-y-3.5">
        {/* Compact security information */}
        <div className="flex items-start gap-2.5 rounded-[3px] border border-line bg-mist/40 px-3 py-2.5">
          <ShieldCheck
            className="mt-0.5 size-4 shrink-0 text-ok"
            aria-hidden="true"
          />

          <p className="min-w-0 text-xs leading-relaxed text-steel">
            Choose a strong password that you
            haven&apos;t used for other accounts.
          </p>
        </div>

        {/* Reset password form */}
        <PasswordForm
          action={resetPasswordAction.bind(null, token)}
          submitLabel="Set New Password"
        />

        {/* Back to sign in */}
        <div className="flex justify-center border-t border-line pt-2.5">
          <Link
            href="/login"
            className="group inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[3px] px-3 py-1.5 text-xs font-semibold leading-snug text-steel transition-colors duration-150 hover:bg-mist hover:text-ink"
          >
            <ArrowLeft
              className="size-3.5 shrink-0 transition-transform duration-150 motion-safe:group-hover:-translate-x-0.5"
              aria-hidden="true"
            />

            Back to Sign In
          </Link>
        </div>
      </div>
    </AuthFrame>
  );
}
