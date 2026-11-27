"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { createPassAction } from "@/app/actions/portal";

export function CreatePassButton({ type, label, variant = "primary" }: { type: "material_entry" | "temporary_removal" | "exit"; label: string; variant?: "primary" | "outline" | "dark" }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  return (
    <div>
      <Button
        variant={variant}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          const res = await createPassAction(type);
          setBusy(false);
          if (res.ok) router.push(`/portal/passes/${res.data.id}`);
          else setErr(res.error);
        }}
      >
        {busy ? "Creating…" : label}
      </Button>
      {err ? (
        <p role="alert" className="mt-1 text-xs font-semibold text-bad">
          {err}
        </p>
      ) : null}
    </div>
  );
}
