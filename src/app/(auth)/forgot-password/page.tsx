import type { Metadata } from "next";
import Link from "next/link";
import { AuthFrame } from "@/components/auth-frame";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthFrame title="Reset Password" subtitle="Enter your account email to receive a reset link.">
      <ForgotForm />
      <p className="mt-4 text-center text-sm">
        <Link href="/login" className="underline">
          Back to Sign In
        </Link>
      </p>
    </AuthFrame>
  );
}
