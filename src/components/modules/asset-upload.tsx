"use client";

import * as React from "react";
import { Download, Trash, Upload } from "lucide-react";
import { Button } from "@/components/ui";

export interface AssetInfo {
  id: string;
  name: string;
  size: number;
  mime: string;
}

function fmtSize(n: number) {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** Upload via XHR (for progress) to the authorized upload route; files go to private storage. */
export function uploadFile(kind: string, file: File, companyId: string | null, onProgress: (pct: number) => void): Promise<AssetInfo> {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("kind", kind);
    fd.append("file", file);
    if (companyId) fd.append("companyId", companyId);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(body.asset);
        else reject(new Error(body.error ?? "Upload failed"));
      } catch {
        reject(new Error("Upload failed"));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(fd);
  });
}

export function AssetUpload({
  id,
  kind,
  accept,
  value,
  info,
  onChange,
  disabled,
  companyId,
  label,
  hint,
  required,
  error,
}: {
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
}) {
  const [progress, setProgress] = React.useState<number | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [local, setLocal] = React.useState<AssetInfo | null>(info ?? null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const shown = value ? (local && local.id === value ? local : info) : null;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setErr(null);
    setProgress(0);
    try {
      const a = await uploadFile(kind, file, companyId ?? null, setProgress);
      setLocal(a);
      onChange(a.id, a);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-semibold" id={`${id}-label`}>
        {label}
        {required ? <span className="ml-0.5 text-bad">*</span> : null}
      </p>
      <div className="flex flex-wrap items-center gap-2 border border-line bg-mist/40 px-3 py-2">
        {shown ? (
          <>
            <span className="min-w-0 flex-1 truncate text-sm">
              {shown.name} <span className="text-steel">({fmtSize(shown.size)})</span>
            </span>
            <a href={`/api/assets/${shown.id}`} className="inline-flex items-center gap-1 text-sm underline">
              <Download className="size-3.5" aria-hidden /> Download
            </a>
            {!disabled ? (
              <Button variant="ghost" size="sm" onClick={() => onChange(null, null)} aria-label={`Remove ${label}`}>
                <Trash aria-hidden /> Remove
              </Button>
            ) : null}
          </>
        ) : value ? (
          <span className="flex-1 text-sm">File Attached</span>
        ) : (
          <span className="flex-1 text-sm text-steel">No file</span>
        )}
        {!disabled ? (
          <>
            <input
              ref={inputRef}
              id={id}
              type="file"
              accept={accept}
              className="sr-only"
              aria-labelledby={`${id}-label`}
              aria-describedby={`${id}-hint`}
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={progress !== null}>
              <Upload aria-hidden /> {progress !== null ? `Uploading ${progress}%` : shown || value ? "Replace" : "Upload"}
            </Button>
          </>
        ) : null}
      </div>
      <p id={`${id}-hint`} className="text-xs text-steel">
        {hint}
      </p>
      {err || error ? (
        <p role="alert" className="text-xs font-semibold text-bad">
          {err ?? error}
        </p>
      ) : null}
    </div>
  );
}
