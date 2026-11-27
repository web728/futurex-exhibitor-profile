
import type { Metadata } from "next";
import Link from "next/link";

import {
  ArrowLeft,
  ShieldCheck,
  Link2Off,
} from "lucide-react";

import { AuthFrame } from "@/components/auth-frame";
import { PasswordForm } from "@/components/password-form";

import {
  Alert,
  buttonVariants,
} from "@/components/ui";

import { acceptInviteAction } from "@/app/actions/auth";
import { connectDb } from "@/server/db";
import { inspectInvite } from "@/server/services/accounts";

import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Activate Account",
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

interface InvitePageProps {
  params: Promise<{
    token: string;
  }>;
}

export default async function InvitePage({
  params,
}: InvitePageProps) {
  const { token } = await params;

  await connectDb();

  let invite: {
    email: string;
    name: string;
  } | null = null;

  try {
    invite = await inspectInvite(token);
  } catch {
    invite = null;
  }

  // Invalid or expired invitation
  if (!invite) {
    return (
      <AuthFrame
        title="Link Expired"
        subtitle="Your invitation link is no longer available."
      >
        <div className="min-w-0 space-y-4">

          <Alert
            tone="warn"
            className="px-3.5 py-3"
          >
            <div className="flex min-w-0 items-start gap-3">
              <Link2Off
                className="mt-0.5 size-5 shrink-0"
                aria-hidden="true"
              />

              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold leading-snug">
                  Invitation Unavailable
                </p>

                <p className="text-xs leading-relaxed">
                  This invitation link is invalid
                  or has expired. Contact the
                  organizers to request a new
                  invitation.
                </p>
              </div>
            </div>
          </Alert>

          <Link
            href="/login"
            className={cn(
              buttonVariants({
                variant: "dark",
                size: "md",
              }),
              "h-auto min-h-11 w-full",
              "gap-2 whitespace-normal py-2.5",
              "text-sm leading-snug",
            )}
          >
            <ArrowLeft
              className="size-4 shrink-0"
              aria-hidden="true"
            />

            Go to Sign In
          </Link>

          <p className="text-center text-[11px] leading-relaxed text-steel">
            If you have already activated your
            account, sign in using your existing
            password.
          </p>
        </div>
      </AuthFrame>
    );
  }

  // Valid invitation
  return (
    <AuthFrame
      title="Activate Account"
      subtitle="Set your password to activate your exhibitor or organizer account."
    >
      <div className="min-w-0 space-y-3.5">

        {/* Invitation account details */}
        <div className="flex min-w-0 items-start gap-2.5 rounded-[3px] border border-line bg-mist/40 px-3 py-2.5">
          <ShieldCheck
            className="mt-0.5 size-4 shrink-0 text-ok"
            aria-hidden="true"
          />

          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-steel">
              Account Email
            </p>

            <p className="mt-0.5 break-all text-xs font-semibold leading-relaxed text-ink">
              {invite.email}
            </p>
          </div>
        </div>

        {/* Password creation */}
        <PasswordForm
          action={acceptInviteAction.bind(
            null,
            token,
          )}
          submitLabel="Activate and Sign In"
          email={invite.email}
        />

        {/* Existing account navigation */}
        <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-line pt-3 text-xs leading-relaxed">
          <span className="text-steel">
            Already activated?
          </span>

          <Link
            href="/login"
            className="font-semibold text-ink underline decoration-ink/30 underline-offset-4 transition-colors duration-150 hover:decoration-hazard"
          >
            Sign In
          </Link>
        </div>
      </div>
    </AuthFrame>
  );
}
