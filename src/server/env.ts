
import "server-only";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  MONGODB_URI: z
    .string()
    .min(1, "MONGODB_URI is required"),

  APP_URL: z
    .string()
    .url()
    .default("http://localhost:3000"),

  AUTH_SECRET: z.string().optional(),

  // Private file storage
  STORAGE_PROVIDER: z
    .enum(["local", "s3"])
    .default("local"),

  STORAGE_LOCAL_DIR: z
    .string()
    .default(".data/storage"),

  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),

  S3_FORCE_PATH_STYLE: z
    .enum(["true", "false"])
    .default("false"),

  // Email provider
  EMAIL_PROVIDER: z
    .enum(["local", "smtp"])
    .default("local"),

  // SMTP configuration
  SMTP_HOST: z
    .string()
    .default("smtp.gmail.com"),

  SMTP_PORT: z
    .string()
    .regex(/^\d+$/, "SMTP_PORT must be a number")
    .default("465"),

  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("true"),

  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),

  EMAIL_FROM: z.string().optional(),

  EMAIL_FROM_NAME: z
    .string()
    .default("Futurex Exhibitor Connect"),

  EMAIL_REPLY_TO: z.string().optional(),

  MAIL_LOCAL_DIR: z
    .string()
    .default(".data/mail"),

  // WhatsApp configuration
  WHATSAPP_PROVIDER: z
    .enum(["local", "aisense", "disabled"])
    .default("local"),

  // Outbox configuration
  OUTBOX_INLINE: z
    .enum(["true", "false"])
    .default("true"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;

  const parsed = schema.safeParse(process.env);

  if (!parsed.success) {
    const msg = parsed.error.issues
      .map(
        (i) =>
          `${i.path.join(".")}: ${i.message}`,
      )
      .join("; ");

    throw new Error(
      `Invalid environment configuration: ${msg}`,
    );
  }

  const e = parsed.data;

  // Production security validation
  if (e.NODE_ENV === "production") {
    if (
      !e.AUTH_SECRET ||
      e.AUTH_SECRET.length < 32
    ) {
      throw new Error(
        "AUTH_SECRET must be set (≥32 chars) in production",
      );
    }

    if (
      e.STORAGE_PROVIDER === "s3" &&
      !(e.S3_BUCKET && e.S3_REGION)
    ) {
      throw new Error(
        "S3_BUCKET and S3_REGION are required for s3 storage",
      );
    }
  }

  // Validate SMTP in all environments
  if (e.EMAIL_PROVIDER === "smtp") {
    if (
      !e.SMTP_HOST?.trim() ||
      !e.SMTP_USER?.trim() ||
      !e.SMTP_PASS?.trim() ||
      !e.EMAIL_FROM?.trim()
    ) {
      throw new Error(
        "SMTP_HOST, SMTP_USER, SMTP_PASS and EMAIL_FROM are required for SMTP email delivery",
      );
    }

    const port = Number(e.SMTP_PORT);

    if (
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535
    ) {
      throw new Error(
        "SMTP_PORT must be between 1 and 65535",
      );
    }
  }

  cached = e;

  return e;
}

/** For tests that change env between files. */
export function resetEnvCache() {
  cached = null;
}
