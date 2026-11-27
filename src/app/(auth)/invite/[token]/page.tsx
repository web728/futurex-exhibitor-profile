import type { Metadata } from "next";
import Link from "next/link";
import { AuthFrame } from "@/components/auth-frame";
import { PasswordForm } from "@/components/password-form";
import { Alert } from "@/components/ui";
import { acceptInviteAction } from "@/app/actions/auth";
import { connectDb } from "@/server/db";
import { inspectInvite } from "@/server/services/accounts";

export const metadata: Metadata = { title: "Activate account", referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await connectDb();
  let invite: { email: string; name: string } | null = null;
  try {
    invite = await inspectInvite(token);
  } catch {
    invite = null;
  }
  if (!invite) {
    return (
      <AuthFrame title="Link Expired" >
        <Alert tone="warn">This invitation link is invalid or has expired. Ask the organizers to resend your invitation.</Alert>
        <p className="mt-4 text-sm">
          <Link href="/login" className="underline">
            Go to Sign In
          </Link>
        </p>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame title="Activate Account" subtitle={`Welcome. Set a password for ${invite.email}.`}>
      <PasswordForm action={acceptInviteAction.bind(null, token)} submitLabel="Activate and Sign In" email={invite.email} />
    </AuthFrame>
  );
}
