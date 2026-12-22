"use client";

import { useActionState, type ReactNode } from "react";
import { FormMessage, type FormState } from "@/components/form-bits";

export function LogoutForm({ action, children, className }: {
  action: () => Promise<FormState>;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return <form action={formAction} className={className} aria-busy={pending}>
    <fieldset disabled={pending || !!state?.redirectTo} className="min-w-0">
      {children}
    </fieldset>
    <FormMessage state={state} />
  </form>;
}
