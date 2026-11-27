
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { AuthFrame } from "@/components/auth-frame";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = {
  title: "Forgot Password",
};

export default function ForgotPasswordPage() {
  return (
    <AuthFrame
      title="Reset Password"
      subtitle="Enter your registered email address to receive a password reset link."
    >
      <div className="min-w-0 space-y-4">

        {/* Reset password form */}
        <ForgotForm />

        {/* Email delivery information */}
        <p className="text-xs leading-relaxed text-steel">
          Check your inbox and spam folder after
          requesting a reset link.
        </p>

        {/* Back to login */}
        <div className="flex justify-center border-t border-line pt-3">
          <Link
            href="/login"
            className="group inline-flex min-h-9 items-center justify-center gap-2 rounded-[3px] px-3 py-1.5 text-xs font-semibold leading-snug text-steel transition-colors duration-150 hover:bg-mist hover:text-ink"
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
