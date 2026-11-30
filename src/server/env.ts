
import "server-only";

import { z } from "zod";

const schema = z.object({
  NODE_ENV: z
    .enum([
      "development",
      "production",
      "test",
    ])
    .default("development"),

  MONGODB_URI: z
    .string()
    .trim()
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

  SMTP_HOST: z
    .string()
    .trim()
    .min(1)
    .default("smtp.gmail.com"),

  SMTP_PORT: z
    .string()
    .regex(
      /^\d+$/,
      "SMTP_PORT must be a number",
    )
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
    .enum([
      "local",
      "aisense",
      "disabled",
    ])
    .default("local"),

  // Outbox configuration
  OUTBOX_INLINE: z
    .enum(["true", "false"])
    .default("true"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

// ==============================================
// STORAGE VALIDATION
// ==============================================

function validateStorage(config: Env) {
  if (
    config.STORAGE_PROVIDER !== "s3"
  ) {
    return;
  }

  if (
    !config.S3_BUCKET?.trim() ||
    !config.S3_REGION?.trim()
  ) {
    throw new Error(
      "S3_BUCKET and S3_REGION are required for S3 storage.",
    );
  }

  if (config.S3_ENDPOINT) {
    let endpoint: URL;

    try {
      endpoint = new URL(
        config.S3_ENDPOINT,
      );
    } catch {
      throw new Error(
        "S3_ENDPOINT must be a valid URL.",
      );
    }

    if (
      config.NODE_ENV === "production" &&
      endpoint.protocol !== "https:"
    ) {
      throw new Error(
        "S3_ENDPOINT must use HTTPS in production.",
      );
    }

    if (
      !config.S3_ACCESS_KEY_ID?.trim() ||
      !config.S3_SECRET_ACCESS_KEY?.trim()
    ) {
      throw new Error(
        "S3 access credentials are required for a custom storage endpoint.",
      );
    }
  }
}

// ==============================================
// SMTP VALIDATION
// ==============================================

function validateEmail(config: Env) {
  if (
    config.EMAIL_PROVIDER !== "smtp"
  ) {
    return;
  }

  if (
    !config.SMTP_HOST?.trim() ||
    !config.SMTP_USER?.trim() ||
    !config.SMTP_PASS?.trim() ||
    !config.EMAIL_FROM?.trim()
  ) {
    throw new Error(
      "SMTP_HOST, SMTP_USER, SMTP_PASS and EMAIL_FROM are required for SMTP email delivery.",
    );
  }

  const port = Number(config.SMTP_PORT);

  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error(
      "SMTP_PORT must be between 1 and 65535.",
    );
  }

  if (
    port === 465 &&
    config.SMTP_SECURE !== "true"
  ) {
    throw new Error(
      "SMTP_SECURE must be true for port 465.",
    );
  }

  if (
    port === 587 &&
    config.SMTP_SECURE !== "false"
  ) {
    throw new Error(
      "SMTP_SECURE must be false for port 587 with STARTTLS.",
    );
  }
}

// ==============================================
// ENVIRONMENT ACCESS
// ==============================================

export function env(): Env {
  if (cached) return cached;

  const parsed = schema.safeParse(
    process.env,
  );

  if (!parsed.success) {
    const message = parsed.error.issues
      .map(
        (issue) =>
          `${issue.path.join(".")}: ${issue.message}`,
      )
      .join("; ");

    throw new Error(
      `Invalid environment configuration: ${message}`,
    );
  }

  const config = parsed.data;

  if (
    config.NODE_ENV === "production" &&
    (
      !config.AUTH_SECRET ||
      config.AUTH_SECRET.length < 32
    )
  ) {
    throw new Error(
      "AUTH_SECRET must contain at least 32 characters in production.",
    );
  }

  validateStorage(config);

  validateEmail(config);

  cached = config;

  return config;
}

/**
 * Reset environment cache for isolated tests.
 */
export function resetEnvCache() {
  cached = null;
}
