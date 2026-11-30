
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const ROOT = path.resolve(__dirname, "../..");

const SHIPPED = [
  "src",
  "public",
  "scripts",
];

const TEXT =
  /\.(ts|tsx|js|mjs|css|json|svg|md|txt|html)$/i;

const LOGOS = {
  event: {
    path: "public/brand/5th-Odisha-mining.png",
    hash: "A7B546FB078FC46B1CD0570509F7D50A7CAA65F08AC175A7B406EF044DE2A158",
  },

  organizer: {
    path: "public/brand/organizer-logo.png",
    hash: "B5331A1A09632B120D9FA3640F1756346E0B58418DD8F033E407CD6B130B5406",
  },
} as const;

/**
 * Recursively collect all files.
 * File type filtering is performed separately.
 */
function walk(
  dir: string,
  out: string[] = [],
): string[] {
  for (const entry of fs.readdirSync(dir, {
    withFileTypes: true,
  })) {
    const filePath = path.join(
      dir,
      entry.name,
    );

    if (entry.isDirectory()) {
      walk(filePath, out);
    } else if (
      entry.isFile() ||
      entry.isSymbolicLink()
    ) {
      out.push(filePath);
    }
  }

  return out;
}

function hash(filePath: string): string {
  return createHash("sha256")
    .update(
      fs.readFileSync(
        path.join(ROOT, filePath),
      ),
    )
    .digest("hex")
    .toUpperCase();
}

// ==============================================
// SHIPPED CONTENT SECURITY
// ==============================================

describe(
  "no bank details in shipped code or assets",
  () => {
    const files = SHIPPED.flatMap((dir) =>
      walk(path.join(ROOT, dir)),
    ).filter((file) => TEXT.test(file));

    it(
      "scans a meaningful number of files",
      () => {
        expect(files.length)
          .toBeGreaterThan(50);
      },
    );

    it(
      "contains no IFSC codes, SWIFT/BIC codes, account-number labels or long digit runs",
      () => {
        const offenders: string[] = [];

        for (const file of files) {
          const text = fs.readFileSync(
            file,
            "utf8",
          );

          const relativePath =
            path.relative(ROOT, file);

          if (
            /\b[A-Z]{4}0[A-Z0-9]{6}\b/.test(text)
          ) {
            offenders.push(
              `${relativePath}: IFSC-like code`,
            );
          }

          if (
            /\b[A-Z]{4}IN[A-Z0-9]{2}(?:[A-Z0-9]{3})?\b/.test(text)
          ) {
            offenders.push(
              `${relativePath}: SWIFT-like code`,
            );
          }

          if (
            /A\/C\s*No|account\s*no\.?\s*[:\-]|swift\s*code|RTGS\/NEFT/i.test(text)
          ) {
            offenders.push(
              `${relativePath}: bank label`,
            );
          }

          if (
            /(?<![\w.])\d{11,18}(?![\w.])/.test(text)
          ) {
            offenders.push(
              `${relativePath}: long digit run`,
            );
          }
        }

        expect(offenders).toEqual([]);
      },
    );
  },
);

// ==============================================
// OFFICIAL BRAND ASSETS
// ==============================================

describe(
  "official logos match the approved assets",
  () => {
    it("event logo", () => {
      expect(
        hash(LOGOS.event.path),
      ).toBe(LOGOS.event.hash);
    });

    it("organiser logo", () => {
      expect(
        hash(LOGOS.organizer.path),
      ).toBe(LOGOS.organizer.hash);
    });

    it(
      "private reference documents are not inside public/",
      () => {
        const publicFiles = walk(
          path.join(ROOT, "public"),
        );

        const offenders = publicFiles
          .filter((file) => {
            const name =
              path.basename(file);

            return (
              /\.(pdf|docx)$/i.test(name) ||
              /5th mining|futurex\.png/i.test(name)
            );
          })
          .map((file) =>
            path.relative(ROOT, file),
          );

        expect(offenders).toEqual([]);
      },
    );
  },
);
