import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth-frame";
import { PasswordForm } from "@/components/password-form";
import { resetPasswordAction } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <AuthFrame title="New Password">
      <PasswordForm action={resetPasswordAction.bind(null, token)} submitLabel="Set New Password" />
    </AuthFrame>
  );
}
