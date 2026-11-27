import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth-frame";
import { Alert } from "@/components/ui";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign In" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <AuthFrame title="Sign In">
      {sp.reset ? <Alert tone="ok" className="mb-4">Password changed. Sign in with your new password.</Alert> : null}
      {sp.activated ? <Alert tone="ok" className="mb-4">Account activated. Sign in to continue.</Alert> : null}
      <LoginForm />
    </AuthFrame>
  );
}
