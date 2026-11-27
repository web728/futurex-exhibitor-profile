
"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  PackagePlus,
  PackageMinus,
  DoorOpen,
  LoaderCircle,
  ArrowRight,
  AlertCircle,
} from "lucide-react";

import { Button } from "@/components/ui";
import { createPassAction } from "@/app/actions/portal";
import { cn } from "@/lib/utils";

type PassType =
  | "material_entry"
  | "temporary_removal"
  | "exit";

interface CreatePassButtonProps {
  type: PassType;
  label: string;
  variant?: "primary" | "outline" | "dark";
}

const PASS_ICONS = {
  material_entry: PackagePlus,
  temporary_removal: PackageMinus,
  exit: DoorOpen,
} as const;

export function CreatePassButton({
  type,
  label,
  variant = "primary",
}: CreatePassButtonProps) {
  const router = useRouter();

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submittingRef = useRef(false);

  const Icon = PASS_ICONS[type];

  async function handleCreate() {
    // Prevent rapid duplicate clicks.
    if (submittingRef.current) return;

    submittingRef.current = true;
    setBusy(true);
    setErr(null);

    let navigating = false;

    try {
      const result = await createPassAction(type);

      if (!result.ok) {
        setErr(
          result.error ||
            "Unable to create the pass. Please try again.",
        );

        return;
      }

      // Open the newly created pass.
      router.push(`/portal/passes/${result.data.id}`);

      // Keep the button disabled during navigation.
      navigating = true;
    } catch {
      setErr(
        "The request could not be completed. Check your passes before trying again.",
      );
    } finally {
      if (!navigating) {
        submittingRef.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <Button
        type="button"
        variant={variant}
        disabled={busy}
        aria-busy={busy}
        onClick={handleCreate}
        className={cn(
          "h-auto min-h-10 max-w-full",
          "gap-2 whitespace-normal",
          "px-3.5 py-2.5",
          "text-sm font-semibold leading-snug",
          "transition-soft",
          "disabled:cursor-not-allowed",
          "disabled:opacity-65",
        )}
      >
        {busy ? (
          <>
            <LoaderCircle
              className="size-4 shrink-0 motion-safe:animate-spin"
              aria-hidden="true"
            />

            <span className="min-w-0">
              Creating…
            </span>
          </>
        ) : (
          <>
            <Icon
              className="size-4 shrink-0"
              aria-hidden="true"
            />

            <span className="min-w-0">
              {label}
            </span>

            <ArrowRight
              className="size-3.5 shrink-0 opacity-70"
              aria-hidden="true"
            />
          </>
        )}
      </Button>

      {/* Request error */}
      {err ? (
        <div
          role="alert"
          className="flex min-w-0 items-start gap-2 rounded-[3px] border border-bad/15 bg-bad-soft px-3 py-2 animate-soft-fade"
        >
          <AlertCircle
            className="mt-0.5 size-4 shrink-0 text-bad"
            aria-hidden="true"
          />

          <p className="min-w-0 break-words text-xs font-medium leading-relaxed text-bad">
            {err}
          </p>
        </div>
      ) : null}
    </div>
  );
}
