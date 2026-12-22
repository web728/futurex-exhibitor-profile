"use client";

import { useRef, useState } from "react";
import { CheckCircle2, Download, File, FileImage, FileText, Film, LoaderCircle, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui";

export interface AssetInfo {
  id: string;
  name: string;
  size: number;
  mime: string;
}

/** Upload through the existing authorized private-storage endpoint. */
export function uploadFile(kind: string, file: File, companyId: string | null, onProgress: (pct: number) => void): Promise<AssetInfo> {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("kind", kind);
    fd.append("file", file);
    if (companyId) fd.append("companyId", companyId);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.timeout = 120_000;
    let last = -1;
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable || !e.total) return;
      const pct = Math.min(100, Math.max(0, Math.round(e.loaded / e.total * 100)));
      if (pct !== last) {
        last = pct;
        onProgress(pct);
      }
    };
    xhr.onload = () => {
      let body: { asset?: AssetInfo; error?: string };
      try { body = JSON.parse(xhr.responseText); }
      catch {
        const reason = xhr.status === 413 ? "File exceeds the hosting upload limit."
          : xhr.status === 401 ? "Your session expired. Sign in again."
          : xhr.status === 403 ? "Upload blocked. Refresh the portal and try again."
          : `Upload failed (${xhr.status}). Please try again.`;
        reject(new Error(reason)); return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(body?.error || `Upload failed (${xhr.status})`));
        return;
      }
      const a = body?.asset;
      if (!a || typeof a.id !== "string" || !a.id || typeof a.name !== "string" || typeof a.size !== "number" || typeof a.mime !== "string") {
        reject(new Error("The server did not return valid attachment details."));
        return;
      }
      resolve(a);
    };
    xhr.onerror = () => reject(new Error("Network error during upload. Please try again."));
    xhr.onabort = () => reject(new Error("Upload cancelled."));
    xhr.ontimeout = () => reject(new Error("Upload timed out. Please try again."));
    xhr.send(fd);
  });
}

interface AssetUploadProps {
  id: string;
  kind: string;
  accept: string;
  value: string | null;
  info?: AssetInfo | null;
  onChange: (id: string | null, info: AssetInfo | null) => void;
  disabled?: boolean;
  companyId?: string | null;
  label: string;
  hint: string;
  required?: boolean;
  error?: string;
}

export function AssetUpload({ id, kind, accept, value, info, onChange, disabled, companyId, label, hint, required, error }: AssetUploadProps) {
  const [progress, setProgress] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [local, setLocal] = useState<AssetInfo | null>(null);
  const [uploadName, setUploadName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const busy = progress !== null;
  const shown = value ? local?.id === value ? local : info?.id === value ? info : null : null;
  const Icon = shown?.mime.startsWith("image/") ? FileImage : shown?.mime.startsWith("video/") ? Film : shown?.mime === "application/pdf" ? FileText : File;
  const message = err ?? error;
  const actionClass = "h-auto min-h-9 max-w-full gap-1.5 whitespace-normal px-2.5 py-2 text-xs leading-snug";

  async function onFile(file: File | undefined) {
    if (!file || disabled || busyRef.current) return;
    if (!file.size) { setErr("The selected file is empty."); return; }
    busyRef.current = true;
    setErr(null);
    setUploadName(file.name);
    setProgress(0);
    try {
      const asset = await uploadFile(kind, file, companyId ?? null, setProgress);
      setLocal(asset);
      onChange(asset.id, asset);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed. Please try again.");
    } finally {
      busyRef.current = false;
      setProgress(null);
      setUploadName("");
    }
  }

  return (
    <div className="min-w-0 space-y-2" aria-busy={busy}>
      <p id={`${id}-label`} className="text-sm font-semibold leading-snug">{label}{required ? <span className="ml-0.5 text-bad">*</span> : null}</p>
      <div className={`min-w-0 rounded-[4px] border bg-mist/30 p-3 ${message ? "border-bad/50" : "border-line"}`}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[3px] border border-line bg-white text-ink-2">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="break-all text-sm font-semibold leading-snug">{shown?.name ?? (value ? "File attached" : "No file attached")}</p>
            
          </div>
          {value ? <CheckCircle2 className="size-4 shrink-0 text-ok" aria-label="Attached" /> : null}
        </div>
        {value || !disabled ? (
          <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-2.5">
            {value ? <a href={`/api/assets/${value}?inline=1`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center rounded-[3px] border border-line bg-white px-2.5 py-2 text-xs font-semibold">View</a> : null}
            {value ? <a href={`/api/assets/${value}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-[3px] border border-line bg-white px-2.5 py-2 text-xs font-semibold no-underline transition-colors hover:bg-mist"><Download className="size-3.5 shrink-0" aria-hidden="true" /> Download</a> : null}
            {!disabled ? <>
              <input ref={inputRef} id={id} type="file" accept={accept} hidden disabled={busy} aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint${message ? ` ${id}-error` : ""}`} onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; void onFile(file); }} />
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()} className={actionClass} aria-describedby={`${id}-hint`}>
                {busy ? <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" /> : <Upload className="size-4 shrink-0" aria-hidden="true" />}
                {busy ? "Uploading…" : value ? "Replace" : "Upload File"}
              </Button>
              {value ? <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { if (busyRef.current) return; setLocal(null); setErr(null); onChange(null, null); }} aria-label={`Remove ${label}`} className={`${actionClass} text-bad hover:bg-bad-soft hover:text-bad`}><Trash2 className="size-3.5 shrink-0" aria-hidden="true" /> Remove</Button> : null}
            </> : null}
          </div>
        ) : null}
        {progress !== null ? <div className="mt-3 space-y-2 border-t border-line pt-3">
          <div className="flex items-center justify-between gap-2 text-xs font-medium"><span className="min-w-0 break-all">{progress === 100 ? "Processing file…" : uploadName}</span><span className="tabular shrink-0">{progress}%</span></div>
          <div role="progressbar" aria-label={`Uploading ${label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-hazard motion-safe:transition-[width] motion-safe:duration-150" style={{ width: `${progress}%` }} /></div>
          <p className="text-[11px] text-steel">Keep this page open until the upload finishes.</p>
        </div> : null}
      </div>
      <p id={`${id}-hint`} className="text-xs leading-relaxed text-steel">{hint}</p>
      {message ? <p id={`${id}-error`} role="alert" className="break-words text-xs font-semibold leading-relaxed text-bad">{message}</p> : null}
    </div>
  );
}
