import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

export interface StorageAdapter {
  name: "local" | "s3";
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  /** Check the object exists and return its actual byte length without downloading it. */
  size(key: string): Promise<number>;
  getStream(key: string): Promise<Readable>;
  getBuffer(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  /** Short-lived private download URL, or null when the app must stream the file itself. */
  signedDownloadUrl(key: string, filename: string, contentType: string, expiresSeconds?: number, inline?: boolean): Promise<string | null>;
}

/** Missing storage bytes are distinct from missing DB metadata or provider outages. */
export function isMissingStorageObject(error: unknown): boolean {
  const e = error as { code?: string; name?: string; $metadata?: { httpStatusCode?: number } } | null;
  return e?.code === "ENOENT" || e?.code === "NoSuchKey" || e?.name === "NoSuchKey" || e?.name === "NotFound" || e?.$metadata?.httpStatusCode === 404;
}

const KEY_RE = /^[a-z0-9/_\-.]+$/i;
function assertKey(key: string) {
  if (!KEY_RE.test(key) || key.includes("..") || key.startsWith("/")) throw new Error("Invalid storage key");
}

/** Files live outside `public/`; they are only reachable through authorized route handlers. */
export class LocalStorage implements StorageAdapter {
  name = "local" as const;
  constructor(private root: string) {}
  private full(key: string) {
    assertKey(key);
    const p = path.resolve(this.root, key);
    if (!p.startsWith(path.resolve(this.root))) throw new Error("Invalid storage path");
    return p;
  }
  async put(key: string, data: Buffer) {
    const p = this.full(key);
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await fsp.writeFile(p, data, { flag: "wx" });
  }
  async size(key: string) {
    const stat = await fsp.stat(this.full(key));
    if (!stat.isFile()) throw Object.assign(new Error("Stored file not found"), { code: "ENOENT" });
    return stat.size;
  }
  async getStream(key: string) {
    const p = this.full(key);
    await fsp.access(p);
    return fs.createReadStream(p);
  }
  async getBuffer(key: string) {
    return fsp.readFile(this.full(key));
  }
  async delete(key: string) {
    await fsp.rm(this.full(key), { force: true });
  }
  async signedDownloadUrl() {
    return null;
  }
}

/** Cloudflare R2 encrypts all objects at rest but rejects the S3 SSE-S3 header. */
export function isR2Endpoint(endpoint?: string): boolean {
  if (!endpoint) return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && url.hostname.endsWith(".r2.cloudflarestorage.com");
  } catch {
    return false;
  }
}

export class S3Storage implements StorageAdapter {
  name = "s3" as const;
  private clientPromise: Promise<import("@aws-sdk/client-s3").S3Client> | null = null;
  constructor(
    private bucket: string,
    private opts: { region: string; endpoint?: string; accessKeyId?: string; secretAccessKey?: string; forcePathStyle?: boolean },
  ) {}
  private async client() {
    this.clientPromise ??= import("@aws-sdk/client-s3").then(
      ({ S3Client }) =>
        new S3Client({
          region: this.opts.region,
          endpoint: this.opts.endpoint || undefined,
          forcePathStyle: this.opts.forcePathStyle,
          ...(isR2Endpoint(this.opts.endpoint) ? {
            requestChecksumCalculation: "WHEN_REQUIRED" as const,
            responseChecksumValidation: "WHEN_REQUIRED" as const,
          } : {}),
          credentials:
            this.opts.accessKeyId && this.opts.secretAccessKey ? { accessKeyId: this.opts.accessKeyId, secretAccessKey: this.opts.secretAccessKey } : undefined,
        }),
    );
    return this.clientPromise;
  }
  async put(key: string, data: Buffer, contentType: string) {
    assertKey(key);
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.client()).send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: contentType, ...(isR2Endpoint(this.opts.endpoint) ? {} : { ServerSideEncryption: "AES256" as const }) }));
  }
  async size(key: string) {
    assertKey(key);
    const { HeadObjectCommand } = await import("@aws-sdk/client-s3");
    const result = await (await this.client()).send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
    if (typeof result.ContentLength !== "number") throw new Error("Storage did not return object size");
    return result.ContentLength;
  }
  async getStream(key: string) {
    assertKey(key);
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const res = await (await this.client()).send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return res.Body as Readable;
  }
  async getBuffer(key: string) {
    const stream = await this.getStream(key);
    const chunks: Buffer[] = [];
    for await (const c of stream) chunks.push(Buffer.from(c));
    return Buffer.concat(chunks);
  }
  async delete(key: string) {
    assertKey(key);
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.client()).send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
  async signedDownloadUrl(key: string, filename: string, contentType: string, expiresSeconds = 300, inline = false) {
    assertKey(key);
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
    const { contentDisposition } = await import("@/lib/sanitize");
    return getSignedUrl(
      await this.client(),
      new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseContentDisposition: contentDisposition(filename, inline), ResponseContentType: contentType }),
      { expiresIn: expiresSeconds },
    );
  }
}

let storage: StorageAdapter | null = null;

export function getStorage(): StorageAdapter {
  if (storage) return storage;
  const provider = process.env.STORAGE_PROVIDER;
  if (provider && provider !== "s3" && provider !== "local") throw new Error("Invalid STORAGE_PROVIDER");
  if (process.env.NODE_ENV === "production" && !provider) throw new Error("Set STORAGE_PROVIDER explicitly in production");
  if (provider === "s3") {
    const bucket = process.env.S3_BUCKET;
    const region = process.env.S3_REGION;
    if (!bucket || !region) throw new Error("STORAGE_PROVIDER=s3 requires S3_BUCKET and S3_REGION");
    storage = new S3Storage(bucket, {
      region,
      endpoint: process.env.S3_ENDPOINT,
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    });
  } else {
    // Runtime data directory – must not be traced into the build output.
    const localDir = process.env.STORAGE_LOCAL_DIR || ".data/storage";
    if (process.env.NODE_ENV === "production" && !path.isAbsolute(localDir)) {
      throw new Error("Production local storage requires a persistent absolute STORAGE_LOCAL_DIR");
    }
    storage = new LocalStorage(path.resolve(/*turbopackIgnore: true*/ localDir));
  }
  return storage;
}

export function setStorageForTests(s: StorageAdapter | null) {
  storage = s;
}
