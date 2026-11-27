"use client";

import * as React from "react";
import { useFormStatus } from "react-dom";
import { Alert, Button, type ButtonProps } from "@/components/ui";
import type { FieldError } from "@/lib/schemas";

export function SubmitButton({ children, pendingText, ...props }: ButtonProps & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>
      {pending ? (pendingText ?? "Working…") : children}
    </Button>
  );
}

export type FormState = { ok: boolean; error?: string; message?: string; fieldErrors?: FieldError[] } | null;

export function FormMessage({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.ok) return state.message ? <Alert tone="ok">{state.message}</Alert> : null;
  return (
    <Alert tone="bad" title={state.error}>
      {state.fieldErrors?.length ? (
        <ul className="list-disc pl-5">
          {state.fieldErrors.slice(0, 12).map((e, i) => (
            <li key={i}>{e.message}</li>
          ))}
        </ul>
      ) : null}
    </Alert>
  );
}

export function fieldError(state: FormState | { fieldErrors?: FieldError[] } | null | undefined, path: string): string | undefined {
  return state?.fieldErrors?.find((e) => e.path === path || e.path.startsWith(`${path}.`))?.message;
}

/** Confirm-before-submit wrapper for destructive actions in plain forms. */
export function ConfirmSubmit({ message, children, ...props }: ButtonProps & { message: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
      {...props}
    >
      {children}
    </Button>
  );
}
