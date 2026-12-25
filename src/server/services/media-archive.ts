import JSZip from "jszip";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { AppError } from "@/server/errors";
import { escapeSpreadsheetCell } from "@/lib/sanitize";
import { isMissingStorageObject, type StorageAdapter } from "@/server/storage";

export interface MediaEntry {
  company: string;
  stall: string;
  file: string;
  type: string;
  size: number;
  consent: boolean;
  assetId: string;
  storageKey?: string;
}
const MAX_BYTES = 512 * 1024 * 1024;
const COLUMNS = "company,stall,file,type,size_bytes,consent,status,reason,asset_id";
function csv(values: (string | number)[]) {
  return values.map(value => '"' + String(escapeSpreadsheetCell(String(value))).replace(/"/g, '""') + '"').join(",");
}

/** Stage one private file at a time, so a missing object or a failed read cannot corrupt the ZIP.
 * Use disk rather than buffering every large video in process memory. */
export async function createMediaArchive(entries: MediaEntry[], storage: StorageAdapter, signal?: AbortSignal, maxBytes = MAX_BYTES) {
  let dir: string;
  try { dir = await mkdtemp(path.join(tmpdir(), "futurex-media-")); }
  catch { throw new AppError("Temporary export storage is unavailable. Please try again later.", "unavailable", 503); }
  let cleaned = false;
  const cleanup = async () => {
    if (cleaned) return;
    cleaned = true;
    signal?.removeEventListener("abort", onAbort);
    await rm(dir, { recursive: true, force: true }).catch(() => console.warn("[media-export] temporary cleanup failed"));
  };
  let output: NodeJS.ReadableStream | undefined;
  const onAbort = () => { if (output && "destroy" in output) (output as Readable).destroy(); };
  try {
    const zip = new JSZip();
    const manifest = [COLUMNS], missing = [COLUMNS];
    let exported = 0, skipped = 0, usedBytes = 0;
    for (const [index, entry] of entries.entries()) {
      signal?.throwIfAborted();
      let reason = "", actualSize = entry.size;
      const destination = path.join(dir, String(index));
      if (!entry.storageKey) reason = "File metadata missing or not eligible";
      else {
        let count = 0;
        try {
          const source = await storage.getStream(entry.storageKey);
          const measure = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
              count += chunk.length;
              if (usedBytes + count > maxBytes) {
                callback(new AppError("Media export exceeds 512 MB. Select fewer companies and try again.", "bad_request", 413));
              } else callback(null, chunk);
            },
          });
          await pipeline(source, measure, createWriteStream(destination, { flags: "wx", mode: 0o600 }), { signal });
          if (!count) reason = "Stored file is empty";
          else if (entry.size > 0 && count !== entry.size) reason = "Stored file size differs from registered size";
          if (!reason) {
            usedBytes += count;
            actualSize = count;
            // The file descriptor is opened only when JSZip consumes this particular entry.
            zip.file(entry.file, Readable.from((async function* () {
              yield* createReadStream(destination);
            })()), { binary: true });
            exported++;
          }
        } catch (error) {
          if (error instanceof AppError || signal?.aborted) throw error;
          const code = (error as { code?: string })?.code;
          if (code === "ENOSPC" || code === "EDQUOT" || code === "EROFS") {
            throw new AppError("Temporary export storage is full or unavailable. Select fewer companies or contact support.", "unavailable", 503);
          }
          reason = isMissingStorageObject(error) ? "Stored file not found" : "Stored file could not be read";
          console.warn("[media-export] unavailable asset", { assetId: entry.assetId, reason });
        }
        if (reason) await rm(destination, { force: true });
      }
      const row = csv([entry.company, entry.stall, entry.file, entry.type, actualSize, entry.consent ? "given" : "not_given",
        reason ? "unavailable" : "exported", reason, entry.assetId]);
      manifest.push(row);
      if (reason) { skipped++; missing.push(row); }
    }
    zip.file("manifest.csv", manifest.join("\r\n"));
    if (skipped) zip.file("missing-files.csv", missing.join("\r\n"));
    zip.file("EXPORT-SUMMARY.txt", [
      "Futurex Media Export", `Requested files: ${entries.length}`, `Exported files: ${exported}`,
      `Unavailable files: ${skipped}`,
      skipped ? "This is a partial export. Consult missing-files.csv to restore or re-upload the unavailable originals." : "No unavailable files were found.",
      "Only eligible submitted files are included; publication consent selection is respected.",
    ].join("\r\n"));
    output = zip.generateNodeStream({ type: "nodebuffer", streamFiles: true, compression: "STORE" });
    // Attach cleanup before handing the stream to the HTTP response.
    for (const event of ["end", "close", "error"]) output.once(event, () => void cleanup());
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
    return { stream: output, files: exported, unavailable: skipped, requested: entries.length };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
