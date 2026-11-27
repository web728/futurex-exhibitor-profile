import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { formatIST } from "@/lib/dates";

export type PDFDoc = InstanceType<typeof PDFDocument>;

const BRAND = {
  black: "#202222",
  yellow: "#FAA819",
  dark: "#3A3A3A",
  grey: "#6F7070",
  light: "#F2F2F2",
};
export { BRAND };

function existing(p: string): string | null {
  return fs.existsSync(p) ? p : null;
}

// Statically scoped paths so the bundler traces only these files (never the project root, which holds private reference documents).
const FONT_FILES = {
  regular: existing(
    path.join(
      process.cwd(),
      "node_modules/@fontsource/montserrat/files/montserrat-latin-400-normal.woff",
    ),
  ),
  bold: existing(
    path.join(
      process.cwd(),
      "node_modules/@fontsource/montserrat/files/montserrat-latin-700-normal.woff",
    ),
  ),
  display: existing(
    path.join(
      process.cwd(),
      "node_modules/@fontsource/anton/files/anton-latin-400-normal.woff",
    ),
  ),
};

export const LOGOS = {
  event: existing(
    path.join(process.cwd(), "public/brand/5th-Odisha-mining.png"),
  ),
  organizer: existing(
    path.join(process.cwd(), "public/brand/organizer-logo.png"),
  ),
};

/**
 * The embedded Montserrat subset covers Latin-1 and general punctuation. Other characters are
 * transliterated where possible (NFKD) or replaced, and ₹ is written as "INR".
 */
export function pdfText(input: unknown): string {
  const s = input === null || input === undefined ? "" : String(input);
  return s
    .replace(/₹/g, "INR ")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\u0009\u000A\u000D -ÿ -⁯€™]/g, "?");
}

export function createDoc(opts: {
  landscape?: boolean;
  title: string;
}): PDFDoc {
  const doc = new PDFDocument({
    size: "A4",
    layout: opts.landscape ? "landscape" : "portrait",
    margins: { top: 90, bottom: 50, left: 36, right: 36 },
    bufferPages: true,
    info: {
      Title: pdfText(opts.title),
      Author: "Futurex Trade Fair & Events Pvt Ltd",
      Creator: "Futurex Exhibitor Connect",
    },
  });
  try {
    if (FONT_FILES.regular) doc.registerFont("Body", FONT_FILES.regular);
    if (FONT_FILES.bold) doc.registerFont("Bold", FONT_FILES.bold);
    if (FONT_FILES.display) doc.registerFont("Display", FONT_FILES.display);
  } catch {
    /* fall back to built-in fonts */
  }
  return doc;
}

export function font(doc: PDFDoc, kind: "Body" | "Bold" | "Display") {
  const fallback = kind === "Body" ? "Helvetica" : "Helvetica-Bold";
  const file =
    kind === "Body"
      ? FONT_FILES.regular
      : kind === "Bold"
        ? FONT_FILES.bold
        : FONT_FILES.display;
  doc.font(file ? kind : fallback);
  return doc;
}

/** Branded header (both logos) and footer with page x of y, applied to every buffered page. */
export function decoratePages(doc: PDFDoc, title: string, subtitle?: string) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const w = doc.page.width;
    const h = doc.page.height;
    // Margins must be relaxed temporarily to draw inside header/footer zones without triggering page breaks.
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.save();
    doc.rect(0, 0, w, 6).fill(BRAND.yellow);
    doc.restore();
    if (LOGOS.event) doc.image(LOGOS.event, 30, 14, { height: 52 });
    if (LOGOS.organizer)
      doc.image(LOGOS.organizer, w - 30 - 110, 18, { width: 110 });
    font(doc, "Bold")
      .fontSize(11)
      .fillColor(BRAND.black)
      .text(pdfText(title), 190, 26, {
        width: w - 190 - 160,
        align: "center",
        lineBreak: true,
      });
    if (subtitle)
      font(doc, "Body")
        .fontSize(8)
        .fillColor(BRAND.grey)
        .text(pdfText(subtitle), 190, 44, {
          width: w - 190 - 160,
          align: "center",
        });
    doc
      .moveTo(30, 76)
      .lineTo(w - 30, 76)
      .lineWidth(0.6)
      .strokeColor(BRAND.dark)
      .stroke();
    font(doc, "Body")
      .fontSize(7)
      .fillColor(BRAND.grey)
      .text(
        pdfText(`Futurex Exhibitor Connect · ${formatIST(new Date())}`),
        30,
        h - 32,
        { width: w / 2, lineBreak: false },
      );
    font(doc, "Body")
      .fontSize(7)
      .fillColor(BRAND.grey)
      .text(`Page ${i - range.start + 1} of ${range.count}`, w - 130, h - 32, {
        width: 100,
        align: "right",
        lineBreak: false,
      });
    doc.page.margins.bottom = savedBottom;
  }
}

export interface TableColumn {
  key: string;
  header: string;
  width?: number; // relative weight
  align?: "left" | "right" | "center";
}

/** Draw a paginated table with repeated header rows and wrapped cell text. */
export function drawTable(
  doc: PDFDoc,
  columns: TableColumn[],
  rows: Record<string, unknown>[],
  opts: { fontSize?: number; title?: string } = {},
) {
  const fontSize = opts.fontSize ?? 7.5;
  const left = doc.page.margins.left;
  const usable =
    doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const totalWeight = columns.reduce((s, c) => s + (c.width ?? 1), 0);
  const widths = columns.map((c) => ((c.width ?? 1) / totalWeight) * usable);
  const pad = 3;
  const bottom = () => doc.page.height - doc.page.margins.bottom;

  if (opts.title) {
    if (doc.y + 40 > bottom()) doc.addPage();
    font(doc, "Bold")
      .fontSize(10)
      .fillColor(BRAND.black)
      .text(pdfText(opts.title), left, doc.y, { width: usable });
    doc.moveDown(0.3);
  }

  const drawHeader = () => {
    font(doc, "Bold").fontSize(fontSize);
    const hh =
      Math.max(
        ...columns.map((c, i) =>
          doc.heightOfString(pdfText(c.header), { width: widths[i] - pad * 2 }),
        ),
      ) +
      pad * 2;
    let x = left;
    const y = doc.y;
    doc.save().rect(left, y, usable, hh).fill(BRAND.black).restore();
    columns.forEach((c, i) => {
      doc
        .fillColor("#FFFFFF")
        .text(pdfText(c.header), x + pad, y + pad, {
          width: widths[i] - pad * 2,
          align: c.align ?? "left",
        });
      x += widths[i];
    });
    doc.y = y + hh;
  };

  drawHeader();
  if (rows.length === 0) {
    font(doc, "Body")
      .fontSize(fontSize)
      .fillColor(BRAND.grey)
      .text("No records.", left + pad, doc.y + pad);
    doc.moveDown();
    return;
  }
  rows.forEach((row, idx) => {
    font(doc, "Body").fontSize(fontSize);
    const cells = columns.map((c) => pdfText(row[c.key] ?? ""));
    const rh =
      Math.max(
        ...cells.map((t, i) =>
          doc.heightOfString(t || " ", { width: widths[i] - pad * 2 }),
        ),
      ) +
      pad * 2;
    if (doc.y + rh > bottom()) {
      doc.addPage();
      drawHeader();
      font(doc, "Body").fontSize(fontSize);
    }
    const y = doc.y;
    if (idx % 2 === 1)
      doc.save().rect(left, y, usable, rh).fill(BRAND.light).restore();
    let x = left;
    cells.forEach((t, i) => {
      doc
        .fillColor(BRAND.black)
        .text(t, x + pad, y + pad, {
          width: widths[i] - pad * 2,
          align: columns[i].align ?? "left",
        });
      x += widths[i];
    });
    doc
      .moveTo(left, y + rh)
      .lineTo(left + usable, y + rh)
      .lineWidth(0.3)
      .strokeColor("#CCCCCC")
      .stroke();
    doc.y = y + rh;
  });
  doc.moveDown(0.8);
}

export function docToBuffer(doc: PDFDoc): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

export function keyValue(
  doc: PDFDoc,
  pairs: [string, string][],
  opts: { labelWidth?: number } = {},
) {
  const left = doc.page.margins.left;
  const usable =
    doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const lw = opts.labelWidth ?? 150;
  for (const [k, v] of pairs) {
    font(doc, "Body").fontSize(9);
    const h = Math.max(
      doc.heightOfString(pdfText(v) || " ", { width: usable - lw }),
      12,
    );
    if (doc.y + h > doc.page.height - doc.page.margins.bottom) doc.addPage();
    const y = doc.y;
    font(doc, "Bold")
      .fontSize(9)
      .fillColor(BRAND.dark)
      .text(pdfText(k), left, y, { width: lw - 8 });
    font(doc, "Body")
      .fontSize(9)
      .fillColor(BRAND.black)
      .text(pdfText(v) || "—", left + lw, y, { width: usable - lw });
    doc.y = y + h + 4;
  }
}
