const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c]);
}

export function appUrl(path = ""): string {
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

const EVENT_NAME = "5th Odisha Mining & Infrastructure International Expo 2027";
const PORTAL_NAME = "Exhibitor Portal";
const ORGANIZER_NAME = "Futurex Trade Fair & Events Pvt Ltd";

const FONT = "'Segoe UI',Helvetica,Arial,sans-serif";

/* ------------------------------------------------------------------ */
/* Body parser                                                         */
/* Turns a plain-text body into structured blocks so the email can be  */
/* rendered as greeting / paragraphs / detail cards / signature.       */
/* ------------------------------------------------------------------ */

type Block =
  | { type: "greeting"; text: string }
  | { type: "details"; title: string; rows: [string, string][] }
  | { type: "signature"; lines: string[] }
  | { type: "text"; lines: string[] };

const GREETING_RE = /^dear\b.+,$/i;
const SIGNATURE_RE = /^(warm regards|best regards|kind regards|regards),?$/i;
const HEADING_RE = /^[A-Z][A-Z0-9 &\/–-]{2,40}$/;
const ROW_RE = /^([^:]{1,40}):\s*(.+)$/;

function parseBlocks(paragraphs: string[]): Block[] {
  const blocks: Block[] = [];

  for (const raw of paragraphs) {
    for (const chunk of raw.replace(/\r\n/g, "\n").split(/\n{2,}/)) {
      const lines = chunk
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (!lines.length) continue;

      const first = lines[0];

      if (lines.length === 1 && GREETING_RE.test(first)) {
        blocks.push({ type: "greeting", text: first });
        continue;
      }

      if (SIGNATURE_RE.test(first)) {
        // The event name already appears in the email header, so drop it here.
        blocks.push({
          type: "signature",
          lines: [first, ...lines.slice(1).filter((l) => l !== EVENT_NAME)],
        });
        continue;
      }

      if (lines.length > 1 && HEADING_RE.test(first)) {
        const rows = lines.slice(1).map((l) => ROW_RE.exec(l));
        if (rows.every(Boolean)) {
          blocks.push({
            type: "details",
            title: first,
            rows: rows.map((m) => [m![1].trim(), m![2].trim()] as [string, string]),
          });
          continue;
        }
      }

      blocks.push({ type: "text", lines });
    }
  }

  return blocks;
}

/* ------------------------------------------------------------------ */
/* Block renderers                                                     */
/* ------------------------------------------------------------------ */

function statusBadge(value: string): string {
  const v = value.toLowerCase();
  let bg = "#f3f4f6";
  let fg = "#374151";
  if (/withdrawn|revoked|rejected/.test(v)) {
    bg = "#fef2f2";
    fg = "#b91c1c";
  } else if (/confirmed|cleared|issued|approved/.test(v)) {
    bg = "#ecfdf5";
    fg = "#047857";
  }
  return `<span style="display:inline-block;padding:3px 11px;border-radius:999px;background:${bg};color:${fg};font-size:12px;line-height:1.5;font-weight:700;letter-spacing:0.3px;">${escapeHtml(value)}</span>`;
}

function renderDetails(title: string, rows: [string, string][]): string {
  const body = rows
    .map(([label, value]) => {
      const cell =
        label.toLowerCase() === "status"
          ? statusBadge(value)
          : escapeHtml(value);
      return `<tr>
        <td valign="top" style="padding:7px 8px 7px 20px;width:38%;font-family:${FONT};font-size:13px;line-height:1.5;color:#6b7280;">${escapeHtml(label)}</td>
        <td valign="top" style="padding:7px 20px 7px 8px;font-family:${FONT};font-size:14px;line-height:1.5;font-weight:600;color:#202222;">${cell}</td>
      </tr>`;
    })
    .join("\n");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 22px;background:#faf8f3;border:1px solid #eee5d0;border-left:4px solid #FAA819;border-radius:6px;border-collapse:separate;">
    <tr>
      <td colspan="2" style="padding:15px 20px 6px;font-family:${FONT};font-size:11px;line-height:1.4;font-weight:700;letter-spacing:1.8px;text-transform:uppercase;color:#9a6a00;">${escapeHtml(title)}</td>
    </tr>
    ${body}
    <tr><td colspan="2" style="height:10px;line-height:10px;font-size:0;">&nbsp;</td></tr>
  </table>`;
}

function renderText(lines: string[]): string {
  return `<p style="margin:0 0 18px;font-family:${FONT};font-size:14.5px;line-height:1.75;color:#374151;">${lines
    .map(escapeHtml)
    .join("<br>")}</p>`;
}

function renderGreeting(text: string): string {
  return `<p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.6;font-weight:600;color:#202222;">${escapeHtml(text)}</p>`;
}

function renderSignature(lines: string[]): string {
  const [closing, ...rest] = lines;
  return `<p style="margin:28px 0 0;font-family:${FONT};font-size:14px;line-height:1.7;color:#374151;">
    ${escapeHtml(closing)}${
      rest.length
        ? `<br><strong style="color:#202222;">${rest.map(escapeHtml).join("<br>")}</strong>`
        : ""
    }
  </p>`;
}

function renderCta(label: string, url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 6px;">
    <tr>
      <td align="center" style="border-radius:6px;background:#FAA819;">
        <a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 28px;border-radius:6px;font-family:${FONT};color:#202222;font-size:14px;line-height:1.2;font-weight:700;letter-spacing:0.3px;text-decoration:none;">${escapeHtml(label)} &rarr;</a>
      </td>
    </tr>
  </table>`;
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * Branded exhibitor-portal email.
 * Dynamic text is HTML-escaped and CTA links remain app-relative.
 *
 * `paragraphs` may contain a full multi-line body: greeting, paragraphs,
 * "TITLE" + "Label: value" detail blocks and a "Warm regards," signature
 * are detected and rendered as a premium layout.
 */
export function renderEmail(opts: {
  heading: string;
  paragraphs: string[];
  cta?: { label: string; path: string };
  footerNote?: string;
}) {
  const ctaUrl = opts.cta ? appUrl(opts.cta.path) : null;
  const safeHeading = escapeHtml(opts.heading);
  const blocks = parseBlocks(opts.paragraphs);

  // The button sits just above the signature (or at the end if there is none).
  const ctaHtml = ctaUrl ? renderCta(opts.cta!.label, ctaUrl) : "";
  let ctaPlaced = false;
  const parts: string[] = [];

  for (const b of blocks) {
    if (b.type === "signature" && ctaHtml && !ctaPlaced) {
      parts.push(ctaHtml);
      ctaPlaced = true;
    }
    if (b.type === "greeting") parts.push(renderGreeting(b.text));
    else if (b.type === "details") parts.push(renderDetails(b.title, b.rows));
    else if (b.type === "signature") parts.push(renderSignature(b.lines));
    else parts.push(renderText(b.lines));
  }
  if (ctaHtml && !ctaPlaced) parts.push(ctaHtml);

  const text = [
    EVENT_NAME,
    "",
    opts.heading,
    "",
    opts.paragraphs.join("\n\n"),
    ...(ctaUrl ? ["", `${opts.cta!.label}: ${ctaUrl}`] : []),
    "",
    "--",
    ORGANIZER_NAME,
    ...(opts.footerNote ? [opts.footerNote] : []),
  ]
    .join("\n")
    .trim();

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background:#f1f2f4;font-family:${FONT};color:#202222;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${safeHeading}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1f2f4;">
    <tr>
      <td align="center" style="padding:34px 14px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:620px;background:#ffffff;border-collapse:separate;border-spacing:0;border-radius:12px;overflow:hidden;box-shadow:0 4px 18px rgba(32,34,34,0.08);">
          <tr>
            <td style="padding:28px 34px 24px;background:#202222;border-bottom:4px solid #FAA819;">
              <div style="font-family:${FONT};font-size:11px;line-height:1.5;font-weight:700;letter-spacing:2.4px;color:#FAA819;text-transform:uppercase;">
                ${escapeHtml(PORTAL_NAME)}
              </div>
              <div style="margin-top:8px;font-family:${FONT};font-size:19px;line-height:1.4;font-weight:700;color:#ffffff;">
                ${escapeHtml(EVENT_NAME)}
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:36px 34px 30px;">
              <h1 style="margin:0 0 6px;font-family:${FONT};font-size:22px;line-height:1.35;font-weight:700;color:#202222;">
                ${safeHeading}
              </h1>
              <div style="width:44px;height:3px;margin:0 0 24px;background:#FAA819;border-radius:2px;line-height:3px;font-size:0;">&nbsp;</div>
              ${parts.join("\n")}
              <div style="margin-top:30px;padding-top:16px;border-top:1px solid #eceef0;font-family:${FONT};font-size:12px;line-height:1.6;color:#9ca3af;">
                This is an automated message from the ${escapeHtml(PORTAL_NAME)}. Please do not reply directly to this email.
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 34px;background:#292d30;">
              <div style="font-family:${FONT};font-size:12px;line-height:1.6;font-weight:700;color:#ffffff;">
                ${escapeHtml(ORGANIZER_NAME)}
              </div>
              ${
                opts.footerNote
                  ? `<div style="margin-top:6px;font-family:${FONT};font-size:11px;line-height:1.6;color:#d1d5db;">${escapeHtml(opts.footerNote)}</div>`
                  : ""
              }
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}