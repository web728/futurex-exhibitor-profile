import "server-only";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  AUTH_SECRET: z.string().optional(),
  STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default(".data/storage"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("false"),
  EMAIL_PROVIDER: z.enum(["local", "sendgrid"]).default("local"),
  SENDGRID_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_REPLY_TO: z.string().optional(),
  MAIL_LOCAL_DIR: z.string().default(".data/mail"),
  WHATSAPP_PROVIDER: z.enum(["local", "aisense", "disabled"]).default("local"),
  OUTBOX_INLINE: z.enum(["true", "false"]).default("true"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${msg}`);
  }
  const e = parsed.data;
  if (e.NODE_ENV === "production") {
    if (!e.AUTH_SECRET || e.AUTH_SECRET.length < 32) throw new Error("AUTH_SECRET must be set (≥32 chars) in production");
    if (e.STORAGE_PROVIDER === "s3" && !(e.S3_BUCKET && e.S3_REGION)) throw new Error("S3_BUCKET and S3_REGION are required for s3 storage");
    if (e.EMAIL_PROVIDER === "sendgrid" && !(e.SENDGRID_API_KEY && e.EMAIL_FROM)) throw new Error("SENDGRID_API_KEY and EMAIL_FROM are required for sendgrid");
  }
  cached = e;
  return e;
}

/** For tests that change env between files. */
export function resetEnvCache() {
  cached = null;
}
