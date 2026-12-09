"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Download, ImagePlus, RotateCcw, Maximize2, X } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { INVITATION_WIDTH, INVITATION_HEIGHT, INVITATION_TEMPLATE, drawInvitation, invitationFilename } from "@/lib/invitation";

interface Props {
  companyName: string;
  initialHall: string;
  initialStall: string;
  savedLogoUrl: string | null;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image could not be loaded."));
    image.src = src;
  });
}

export function InvitationEditor({ companyName, initialHall, initialStall, savedLogoUrl }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [previewSrc, setPreviewSrc] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const uploadVersion = useRef({ generation: 0 });
  const busy = useRef(false);
  const [hall, setHall] = useState(initialHall);
  const [stall, setStall] = useState(initialStall);
  const previousOfficial = useRef({ hall: initialHall, stall: initialStall });
  const [template, setTemplate] = useState<HTMLImageElement | null>(null);
  const [savedLogo, setSavedLogo] = useState<HTMLImageElement | null>(null);
  const [customLogo, setCustomLogo] = useState<HTMLImageElement | null>(null);
  const [logoName, setLogoName] = useState("");
  const [fontReady, setFontReady] = useState(false);
  const [loadingLogo, setLoadingLogo] = useState(!!savedLogoUrl);
  const [readingLogo, setReadingLogo] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const logo = customLogo ?? savedLogo;
  const filename = invitationFilename(companyName);
  const ready = !!template && fontReady && !readingLogo && (!loadingLogo || !!customLogo);

  useEffect(() => {
    let cancelled = false;
    const uploadGeneration = uploadVersion.current;
    Promise.all([loadImage(INVITATION_TEMPLATE), document.fonts.load('700 40px Montserrat', 'HALL STALL NO. ABC0123456789 /-&+'), document.fonts.ready])
      .then(([image, fonts]) => {
        if (cancelled) return;
        if (image.naturalWidth !== INVITATION_WIDTH || image.naturalHeight !== INVITATION_HEIGHT) throw new Error("Invitation template must be 1080 × 1350 pixels.");
        if (!fonts.length) throw new Error("Montserrat could not be loaded. Reload the page and try again.");
        setTemplate(image);
        setFontReady(true);
      })
      .catch((err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : "Could not load invitation."); });
    return () => { cancelled = true; uploadGeneration.generation++; };
  }, []);

  useEffect(() => {
    const previous = previousOfficial.current;
    previousOfficial.current = { hall: initialHall, stall: initialStall };
    if (previous.hall !== initialHall) setHall(current => current === previous.hall ? initialHall : current);
    if (previous.stall !== initialStall) setStall(current => current === previous.stall ? initialStall : current);
  }, [initialHall, initialStall]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setSavedLogo(null);
      setLoadingLogo(!!savedLogoUrl);
      setWarning("");
      if (!savedLogoUrl) return;
      loadImage(savedLogoUrl).then((image) => { if (!cancelled) setSavedLogo(image); })
        .catch(() => { if (!cancelled) setWarning("Saved logo could not be loaded. Upload your logo to continue."); })
        .finally(() => { if (!cancelled) setLoadingLogo(false); });
    });
    return () => { cancelled = true; };
  }, [savedLogoUrl]);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx && template && fontReady) drawInvitation(ctx, template, logo, hall.trim(), stall.trim());
  }, [template, fontReady, logo, hall, stall]);

  async function chooseLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const version = ++uploadVersion.current.generation;
    setError("");
    setReadingLogo(false);
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024 || !file.size) {
      setError("Choose a PNG, JPG or WebP logo up to 5 MB.");
      return;
    }
    setReadingLogo(true);
    const url = URL.createObjectURL(file);
    try {
      const image = await loadImage(url);
      if (image.naturalWidth * image.naturalHeight > 25_000_000) throw new Error("Logo resolution is too large. Choose an image under 25 megapixels.");
      if (version !== uploadVersion.current.generation) return;
      setCustomLogo(image);
      setLogoName(file.name);
      setWarning("");
    } catch (err) {
      if (version === uploadVersion.current.generation) setError(err instanceof Error ? err.message : "Unable to open logo.");
    } finally {
      URL.revokeObjectURL(url);
      if (version === uploadVersion.current.generation) setReadingLogo(false);
    }
  }

  function reset() {
    uploadVersion.current.generation++;
    setReadingLogo(false);
    setCustomLogo(null);
    setLogoName("");
    setHall(initialHall);
    setStall(initialStall);
    setError("");
  }

  async function download() {
    if (busy.current || !ready || !canvas.current || !template || !logo || !hall.trim() || !stall.trim()) return;
    busy.current = true;
    setDownloading(true);
    setError("");
    try {
      const ctx = canvas.current.getContext("2d");
      if (!ctx) throw new Error("Canvas is unavailable in this browser.");
      // Draw latest values synchronously before encoding; never export a stale preview.
      drawInvitation(ctx, template, logo, hall.trim(), stall.trim());
      const blob = await new Promise<Blob>((resolve, reject) => canvas.current!.toBlob((result) => result ? resolve(result) : reject(new Error("Unable to create PNG.")), "image/png"));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to download invitation.");
    } finally {
      busy.current = false;
      setDownloading(false);
    }
  }

  function preview() {
    if (!canvas.current || !template || !fontReady) return;
    try {
      const ctx = canvas.current.getContext("2d");
      if (!ctx) throw new Error("Canvas is unavailable.");
      drawInvitation(ctx, template, logo, hall.trim(), stall.trim());
      setPreviewSrc(canvas.current.toDataURL("image/png"));
      dialog.current?.showModal();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to preview invitation."); }
  }

  return (
    <article className="min-w-0 overflow-hidden rounded-xl border border-line bg-white">
      <button type="button" onClick={preview} disabled={!template || !fontReady} aria-label="Preview personalized invitation" className="flex h-[280px] w-full cursor-zoom-in items-center justify-center border-b border-line bg-mist p-4 disabled:cursor-default">
        <div className="relative h-full max-w-full" style={{ aspectRatio: "4 / 5" }}>
          <canvas ref={canvas} width={INVITATION_WIDTH} height={INVITATION_HEIGHT} role="img" aria-label="Personalized invitation preview" className="block h-full max-w-full object-contain shadow-sm" />
          {(!template || !fontReady) && <p role="status" className="absolute inset-0 grid place-items-center p-3 text-center text-xs text-steel">{error || "Loading invitation…"}</p>}
        </div>
      </button>
      <div className="space-y-4 p-4 sm:p-6">
        <p className="text-xs font-bold uppercase tracking-wide text-steel">Marketing &amp; Promotional Kit</p>
        <h3 className="text-lg font-bold leading-snug">Personalized Exhibitor Invitation</h3>
        <p className="text-sm leading-relaxed text-steel">Share your customized exhibition invitation featuring your company logo, hall and stall number, and visitor registration QR code with customers and business partners.</p>
        <p className="text-xs text-steel">PNG image · 1080 × 1350 px</p>
        <div className="min-w-0 space-y-4 border-t border-line pt-4">
              <div><label htmlFor="inv-company" className="mb-1 block text-xs font-semibold">Company Name</label><Input id="inv-company" value={companyName} readOnly /></div>
              <div>
                <label htmlFor="inv-logo" className="mb-1 block text-xs font-semibold">Company Logo</label>
                <input ref={upload} id="inv-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseLogo} className="sr-only" />
                <Button type="button" variant="outline" onClick={() => upload.current?.click()} disabled={readingLogo || downloading} className="h-auto min-h-11 w-full whitespace-normal py-2"><ImagePlus aria-hidden="true" />{readingLogo ? "Reading logo…" : logo ? "Replace Logo" : "Upload Company Logo"}</Button>
                <p className="mt-1 break-all text-xs text-steel">{logoName || (savedLogo ? "Using your Directory and Marketing logo" : loadingLogo ? "Loading saved logo…" : "PNG, JPG or WebP · Up to 5 MB")}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="min-w-0"><label htmlFor="inv-hall" className="mb-1 block text-xs font-semibold">Hall Number</label><Input id="inv-hall" value={hall} onChange={(e) => setHall(e.target.value)} placeholder="e.g. A/B" maxLength={40} /></div>
                <div className="min-w-0"><label htmlFor="inv-stall" className="mb-1 block text-xs font-semibold">Stall Number</label><Input id="inv-stall" value={stall} onChange={(e) => setStall(e.target.value)} placeholder="e.g. B06/07" maxLength={40} /></div>
              </div>
              <p className="text-xs leading-relaxed text-steel">Numbers, letters and symbols are accepted. Changes here apply only to this invitation and do not update your official stall allocation or saved logo.</p>
              {warning && <p role="status" className="text-xs text-steel">{warning}</p>}
              {error && <p role="alert" className="rounded-[3px] border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</p>}
              <div className="rounded-[3px] border border-line bg-mist/40 p-3"><p className="text-xs font-semibold">Download filename</p><p className="mt-1 break-all text-xs text-steel">{filename}</p></div>
              <div className="flex flex-wrap gap-2"><Button type="button" onClick={download} disabled={!ready || !logo || !hall.trim() || !stall.trim() || downloading} className="h-auto min-h-11 flex-1 whitespace-normal py-3"><Download aria-hidden="true" />{downloading ? "Preparing invitation…" : "Download Invitation"}</Button><Button type="button" variant="outline" onClick={preview} disabled={!template || !fontReady} className="min-h-11"><Maximize2 aria-hidden="true" />Preview</Button></div>
              <Button type="button" variant="outline" onClick={reset} disabled={downloading} className="w-full"><RotateCcw aria-hidden="true" />Reset to Profile Details</Button>
              <p className="text-xs text-steel">Your uploaded replacement logo stays in this browser session. To save a logo permanently, update Directory and Marketing.</p>
        </div>
      </div>
      <dialog ref={dialog} onClose={() => setPreviewSrc("")} aria-label="Personalized invitation preview" className="fixed inset-0 m-auto max-h-[94dvh] w-[94vw] max-w-3xl overflow-auto rounded-xl border border-line bg-white p-0 backdrop:bg-black/70">
        <div className="flex items-center justify-between gap-3 border-b border-line p-4"><h2 className="text-sm font-bold">Personalized Exhibitor Invitation</h2><Button type="button" variant="outline" onClick={() => dialog.current?.close()} aria-label="Close preview"><X className="size-4" /></Button></div>
        <div className="flex justify-center bg-mist p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- local Canvas preview */}
          {previewSrc && <img src={previewSrc} alt="Full-size personalized invitation" className="max-h-[74dvh] max-w-full object-contain" />}
        </div>
      </dialog>
    </article>
  );
}
