"use client";

import { useRef, useState } from "react";
import { Download, X, Maximize2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui";

const RESOURCE_URL = "/api/downloads/shell-specifications";
const PREVIEW_URL = `${RESOURCE_URL}?preview=1`;

export function ShellSpecifications() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  function preview() { setOpen(true); dialog.current?.showModal(); }
  return (
    <article className="min-w-0 overflow-hidden rounded-xl border border-line bg-white">
      <button type="button" onClick={preview} aria-label="Preview shell scheme stall specifications" className="flex h-[280px] w-full cursor-zoom-in items-center justify-center border-b border-line bg-mist p-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- authenticated same-origin preview */}
        <img src={PREVIEW_URL} alt="Shell scheme stall configurations and branding dimensions" className="max-h-full max-w-full object-contain shadow-sm" loading="lazy" decoding="async" />
      </button>
      <div className="space-y-3 p-4 sm:p-6">
        <p className="text-xs font-bold uppercase tracking-wide text-steel">Technical Guidelines</p>
        <h3 className="text-lg font-bold leading-snug">Shell Scheme Stall Specifications &amp; Branding Guide</h3>
        <p className="text-xs font-semibold text-ink">Applicable to Shell Scheme Exhibitors Only</p>
        <p className="text-sm leading-relaxed text-steel">View standard shell scheme stall configurations, included facilities, booth dimensions and branding artwork specifications to prepare your exhibition stall.</p>
        <p className="text-xs text-steel">PDF document · 1 page</p>
        <div className="flex flex-wrap gap-2">
          <a href={RESOURCE_URL} className={`${buttonVariants()} min-h-11 flex-1 whitespace-normal py-2 text-center`}><Download className="size-4 shrink-0" aria-hidden="true" />Download Specifications</a>
          <Button type="button" variant="outline" onClick={preview} className="min-h-11"><Maximize2 className="size-4" aria-hidden="true" />Preview</Button>
        </div>
      </div>
      <dialog ref={dialog} onClose={() => setOpen(false)} aria-label="Shell scheme stall specifications preview" className="fixed inset-0 m-auto max-h-[94dvh] w-[94vw] max-w-5xl overflow-auto rounded-xl border border-line bg-white p-0 backdrop:bg-black/70">
        <div className="flex items-center justify-between gap-3 border-b border-line p-4"><h2 className="text-sm font-bold">Shell Scheme Stall Specifications &amp; Branding Guide</h2><Button type="button" variant="outline" onClick={() => dialog.current?.close()} aria-label="Close preview"><X className="size-4" /></Button></div>
        <div className="flex justify-center bg-mist p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- authenticated same-origin preview */}
          {open && <img src={PREVIEW_URL} alt="Shell scheme stall configurations and branding dimensions" className="max-h-[74dvh] max-w-full object-contain" />}
        </div>
      </dialog>
    </article>
  );
}
