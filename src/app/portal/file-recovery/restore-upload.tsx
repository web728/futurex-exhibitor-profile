"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "@/components/ui";

export function ReuploadFile({ assetId, accept }: { assetId: string; accept: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const router = useRouter();
  async function reupload() {
    const file = input.current?.files?.[0];
    if (!file || busy) return;
    setBusy(true); setMessage(""); setError(false);
    const data = new FormData();
    data.append("assetId", assetId);
    data.append("file", file);
    try {
      const response = await fetch("/api/file-recovery", { method: "POST", body: data });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Upload failed. Please try again.");
      setMessage(payload.message || "File re-uploaded successfully.");
      router.refresh();
    } catch (e) { setError(true); setMessage(e instanceof Error ? e.message : "Upload failed."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <Input ref={input} type="file" accept={accept} aria-label="Choose replacement file" disabled={busy} />
    <Button type="button" disabled={busy} onClick={() => void reupload()}>{busy ? "Uploading…" : "Re-upload File"}</Button>
    {message && <p role={error ? "alert" : "status"} className={error ? "text-sm text-bad" : "text-sm text-ok"}>{message}</p>}
  </div>;
}
