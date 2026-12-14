"use client";
import { useEffect, useRef, useState } from "react";
export function ScannerFrame({ entrance }: { entrance: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(650);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow || event.data?.type !== "futurex-scanner-height") return;
      if (typeof event.data.height === "number" && Number.isFinite(event.data.height)) setHeight(Math.max(320, Math.min(6000, Math.ceil(event.data.height + 12))));
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
  return <section className="space-y-3">
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
      <p><a href="/event-tools/scanner.html" target="_blank" rel="noopener noreferrer" className="font-bold underline">Open full-screen scanner</a> — open this once online before the event, then bookmark it for offline use.</p>
    </div>
    <iframe ref={frame} src="/event-tools/scanner.html" title={entrance ? "Entrance QR scanner" : "Booth visitor QR scanner"} allow="camera 'self'" className="w-full rounded-lg border bg-white" style={{ height }}/>
  </section>;
}
