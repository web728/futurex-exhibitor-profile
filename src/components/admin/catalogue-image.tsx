
"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  ImagePlus,
  RotateCcw,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";

import { Button } from "@/components/ui";
import { uploadFile } from "@/components/modules/asset-upload";
import { setCatalogueImageAction } from "@/app/actions/admin";

interface CatalogueImageControlProps {
  itemId: string;
  hasCustom: boolean;
  disabled?: boolean;
}

type Operation = "upload" | "restore" | null;

const actionClass =
  "h-auto min-h-9 w-full justify-start gap-2 whitespace-normal px-2.5 py-2 text-left text-xs leading-snug";

export function CatalogueImageControl({
  itemId,
  hasCustom,
  disabled = false,
}: CatalogueImageControlProps) {
  const router = useRouter();

  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);

  const [operation, setOperation] =
    useState<Operation>(null);

  const [err, setErr] =
    useState<string | null>(null);

  const busy = operation !== null;

  if (disabled) return null;

  async function handleUpload(file: File) {
    if (busyRef.current || disabled) return;

    if (
      file.type !== "image/png" &&
      file.type !== "image/jpeg"
    ) {
      setErr("Please select a PNG or JPEG image.");
      return;
    }

    busyRef.current = true;

    setOperation("upload");
    setErr(null);

    try {
      const asset = await uploadFile(
        "catalogue_image",
        file,
        null,
        () => undefined,
      );

      const result = await setCatalogueImageAction(
        itemId,
        asset.id,
      );

      if (!result.ok) {
        setErr(result.error);
        return;
      }

      router.refresh();
    } catch (error) {
      setErr(
        error instanceof Error
          ? error.message
          : "Image upload failed. Please try again.",
      );
    } finally {
      busyRef.current = false;
      setOperation(null);
    }
  }

  async function restoreIllustration() {
    if (busyRef.current || disabled) return;

    busyRef.current = true;

    setOperation("restore");
    setErr(null);

    try {
      const result = await setCatalogueImageAction(
        itemId,
        null,
      );

      if (!result.ok) {
        setErr(result.error);
        return;
      }

      router.refresh();
    } catch {
      setErr(
        "Unable to restore the illustration. Please try again.",
      );
    } finally {
      busyRef.current = false;
      setOperation(null);
    }
  }

  return (
    <div
      className="min-w-0 space-y-2"
      aria-busy={busy}
    >
      {/* Hidden image input */}
      <input
        ref={inputRef}
        id={`img-${itemId}`}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        disabled={busy}
        onChange={(event) => {
          const file =
            event.currentTarget.files?.[0];

          // Allow the same file to be selected again.
          event.currentTarget.value = "";

          if (file) {
            void handleUpload(file);
          }
        }}
      />

      {/* Image actions */}
      <div className="grid min-w-0 gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className={actionClass}
        >
          {operation === "upload" ? (
            <LoaderCircle
              className="size-4 shrink-0 motion-safe:animate-spin"
              aria-hidden="true"
            />
          ) : (
            <ImagePlus
              className="size-4 shrink-0"
              aria-hidden="true"
            />
          )}

          <span className="min-w-0">
            {operation === "upload"
              ? "Uploading…"
              : hasCustom
                ? "Replace Image"
                : "Upload Image"}
          </span>
        </Button>

        {hasCustom ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void restoreIllustration()
            }
            className={`${actionClass} text-steel hover:bg-mist hover:text-ink`}
          >
            {operation === "restore" ? (
              <LoaderCircle
                className="size-3.5 shrink-0 motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <RotateCcw
                className="size-3.5 shrink-0"
                aria-hidden="true"
              />
            )}

            <span className="min-w-0">
              {operation === "restore"
                ? "Restoring…"
                : "Use Illustration"}
            </span>
          </Button>
        ) : null}
      </div>

      <p className="text-[10px] leading-relaxed text-steel">
        PNG or JPEG image
      </p>

      {/* Upload or restore error */}
      {err ? (
        <div
          role="alert"
          className="flex min-w-0 items-start gap-1.5 rounded-[3px] border border-bad/15 bg-bad-soft p-2"
        >
          <AlertCircle
            className="mt-0.5 size-3.5 shrink-0 text-bad"
            aria-hidden="true"
          />

          <p className="min-w-0 break-words text-[11px] font-medium leading-relaxed text-bad">
            {err}
          </p>
        </div>
      ) : null}
    </div>
  );
}
