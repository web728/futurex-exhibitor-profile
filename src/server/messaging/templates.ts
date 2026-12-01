const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c]);
}

export function appUrl(path = ""): string {
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

const EVENT_NAME = "5th Odisha Mining & Infrastructure International Expo 2027";

/** Minimal branded email. All dynamic values are escaped; links are app-relative paths only. */
export function renderEmail(opts: { heading: string; paragraphs: string[]; cta?: { label: string; path: string }; footerNote?: string }) {
  const ctaUrl = opts.cta ? appUrl(opts.cta.path) : null;
  const text = [opts.heading, "", ...opts.paragraphs, ...(ctaUrl ? ["", `${opts.cta!.label}: ${ctaUrl}`] : []), "", `— Futurex Trade Fair & Events Pvt Ltd · ${EVENT_NAME}`, opts.footerNote ?? ""]
    .join("\n")
    .trim();
  const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f4f4f4;font-family:Montserrat,Arial,sans-serif;color:#202222">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-top:6px solid #FAA819">
<tr><td style="background:#202222;color:#ffffff;padding:16px 24px;font-weight:700;letter-spacing:.04em">FUTUREX EXHIBITOR CONNECT</td></tr>
<tr><td style="padding:24px">
<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(opts.heading)}</h1>
${opts.paragraphs.map((p) => `<p style="font-size:14px;line-height:1.6;margin:0 0 12px">${escapeHtml(p)}</p>`).join("\n")}
${ctaUrl ? `<p style="margin:24px 0"><a href="${escapeHtml(ctaUrl)}" style="background:#FAA819;color:#202222;padding:12px 20px;text-decoration:none;font-weight:700;display:inline-block">${escapeHtml(opts.cta!.label)}</a></p>` : ""}
</td></tr>
<tr><td style="padding:16px 24px;background:#3A3A3A;color:#ffffff;font-size:12px">Futurex Trade Fair &amp; Events Pvt Ltd · ${escapeHtml(EVENT_NAME)}${opts.footerNote ? `<br>${escapeHtml(opts.footerNote)}` : ""}</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}
