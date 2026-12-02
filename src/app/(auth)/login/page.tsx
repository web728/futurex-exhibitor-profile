
import type { Metadata } from "next";

import { AuthFrame } from "@/components/auth-frame";
import { Alert } from "@/components/ui";
import { LoginForm } from "./login-form";
import { safeVerifyReturn } from "@/lib/verify-return";

export const metadata: Metadata = {
  title: "Sign In",
  referrer: "no-referrer",
};

interface LoginPageProps {
  searchParams: Promise<
    Record<string, string | string[] | undefined>
  >;
}

export default async function LoginPage({
  searchParams,
}: LoginPageProps) {
  const sp = await searchParams;

  return (
    <AuthFrame
      title="Sign In"
      subtitle="Welcome back. Sign in to access your account."
    >
      <div className="min-w-0 space-y-3.5">

        {/* Password reset confirmation */}
        {sp.reset ? (
          <Alert
            tone="ok"
            className="px-3 py-2.5"
          >
            <p className="text-xs font-medium leading-relaxed">
              Password changed successfully.
              Sign in with your new password.
            </p>
          </Alert>
        ) : null}

        {/* Account activation confirmation */}
        {sp.activated ? (
          <Alert
            tone="ok"
            className="px-3 py-2.5"
          >
            <p className="text-xs font-medium leading-relaxed">
              Your account has been activated.
              Sign in to continue.
            </p>
          </Alert>
        ) : null}

        <LoginForm callbackUrl={safeVerifyReturn(sp.callbackUrl) ?? undefined} />
      </div>
    </AuthFrame>
  );
}
