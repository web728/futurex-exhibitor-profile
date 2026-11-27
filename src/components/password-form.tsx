"use client";

import { useActionState } from "react";
import { Field, Input } from "@/components/ui";
import { FormMessage, SubmitButton, fieldError, type FormState } from "@/components/form-bits";

export function PasswordForm({
  action,
  withCurrent,
  submitLabel,
  email,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  withCurrent?: boolean;
  submitLabel: string;
  email?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormMessage state={state} />
      {email ? <input type="hidden" name="username" autoComplete="username" value={email} readOnly /> : null}
      {withCurrent ? (
        <Field label="Current Password" htmlFor="current" required error={fieldError(state, "current")}>
          <Input id="current" name="current" type="password" autoComplete="current-password" required />
        </Field>
      ) : null}
      <Field label="New Password" htmlFor="password" required hint="At least 10 characters, including letters and numbers." error={fieldError(state, "password")}>
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required aria-describedby="password-hint" />
      </Field>
      <Field label="Confirm New Password" htmlFor="confirm" required error={fieldError(state, "confirm")}>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <SubmitButton className="w-full" size="lg" pendingText="Saving…">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}
