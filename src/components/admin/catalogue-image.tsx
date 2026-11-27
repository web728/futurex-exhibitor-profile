"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { uploadFile } from "@/components/modules/asset-upload";
import { setCatalogueImageAction } from "@/app/actions/admin";

export function CatalogueImageControl({ itemId, hasCustom, disabled }: { itemId: string; hasCustom: boolean; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const ref = React.useRef<HTMLInputElement>(null);
  if (disabled) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={ref}
        type="file"
        accept="image/png,image/jpeg"
        className="sr-only"
        id={`img-${itemId}`}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          setErr(null);
          try {
            const a = await uploadFile("catalogue_image", f, null, () => undefined);
            const res = await setCatalogueImageAction(itemId, a.id);
            if (!res.ok) setErr(res.error);
            router.refresh();
          } catch (x) {
            setErr(x instanceof Error ? x.message : "Upload failed");
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => ref.current?.click()}>
        {busy ? "Uploading…" : "Replace image"}
      </Button>
      {hasCustom ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            await setCatalogueImageAction(itemId, null);
            router.refresh();
          }}
        >
          Use illustration
        </Button>
      ) : null}
      {err ? <p className="text-xs font-semibold text-bad">{err}</p> : null}
    </div>
  );
}
