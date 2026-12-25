"use client";

import { useActionState, type ReactNode } from "react";
import { submitAccountAccess } from "@/lib/account-access-client";
import { FormMessage, type FormState } from "@/components/form-bits";

export function LogoutForm({ children, className }: {
  action: () => Promise<FormState>;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>((_prev, form) => submitAccountAccess("logout", form), null);
  return <form action={formAction} className={className} aria-busy={pending}>
    <fieldset disabled={pending || !!state?.redirectTo} className="min-w-0">
      {children}
    </fieldset>
    <FormMessage state={state} />
  </form>;
}
