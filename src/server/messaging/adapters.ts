
import fs from "node:fs/promises";
import path from "node:path";

import { randomUUID } from "node:crypto";

import nodemailer, {
  type SendMailOptions,
} from "nodemailer";

import type SMTPTransport from "nodemailer/lib/smtp-transport";

// ==============================================
// MESSAGE TYPES
// ==============================================

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
  idempotencyKey: string;
}

export interface OutgoingWhatsApp {
  to: string;
  text: string;
  idempotencyKey: string;
}

export type DeliveryResult =
  | {
      status: "sent";
      provider: string;
      providerMessageId: string;
    }
  | {
      status: "simulated";
      provider: string;
      providerMessageId: string;
    }
  | {
      status: "skipped";
      provider: string;
      reason: string;
    };

export interface EmailAdapter {
  name: string;
  close?(): void;

  send(
    message: OutgoingEmail,
  ): Promise<DeliveryResult>;
}

export interface WhatsAppAdapter {
  name: string;

  send(
    message: OutgoingWhatsApp,
  ): Promise<DeliveryResult>;
}

// ==============================================
// LOCAL EMAIL ADAPTER
// ==============================================

export class LocalEmailAdapter
  implements EmailAdapter
{
  name = "local";

  constructor(
    private readonly dir: string,
  ) {}

  async send(
    message: OutgoingEmail,
  ): Promise<DeliveryResult> {
    const id = randomUUID();

    await fs.mkdir(this.dir, {
      recursive: true,
    });

    const timestamp = new Date()
      .toISOString()
      .replace(/[:.]/g, "-");

    const file = path.join(
      this.dir,
      `${timestamp}-${id}.json`,
    );

    await fs.writeFile(
      file,
      JSON.stringify(
        {
          ...message,
          simulated: true,
          writtenAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      "utf8",
    );

    return {
      status: "simulated",
      provider: this.name,
      providerMessageId: id,
    };
  }
}

// ==============================================
// SMTP CONFIGURATION
// ==============================================

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
  fromName?: string;
  replyTo?: string;
}

// ==============================================
// SMTP EMAIL ADAPTER
// ==============================================

export class SmtpEmailAdapter
  implements EmailAdapter
{
  name = "smtp";

  private readonly transporter: {
    sendMail(options: SendMailOptions): Promise<{ accepted?: unknown[]; messageId: string }>;
    verify(): Promise<boolean>;
    close(): void;
  };

  constructor(
    private readonly config: SmtpConfig,
    pooled = false,
  ) {
    const options: SMTPTransport.Options = {
      host: config.host,

      port: config.port,

      secure: config.secure,

      auth: {
        user: config.user,
        pass: config.password,
      },

      requireTLS: !config.secure,

      connectionTimeout: 15_000,

      greetingTimeout: 15_000,

      socketTimeout: 30_000,

      tls: {
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
      },
    };

    this.transporter =
      pooled
        ? nodemailer.createTransport({ ...options, pool: true, maxConnections: 1, maxMessages: 50 })
        : nodemailer.createTransport(options);
  }

  close() {
    this.transporter.close();
  }

  /**
   * Verify connection and authentication
   * without sending an email.
   */
  async verify(): Promise<boolean> {
    return this.transporter.verify();
  }

  async send(
    message: OutgoingEmail,
  ): Promise<DeliveryResult> {
    const info =
      await this.transporter.sendMail({
        from: {
          name:
            this.config.fromName ||
            "Futurex Exhibitor Connect",

          address: this.config.from,
        },

        to: message.to,

        replyTo:
          this.config.replyTo || undefined,

        subject: message.subject,

        text: message.text,

        html: message.html,

        attachments: message.attachments,

        headers: {
          "X-Futurex-Idempotency-Key":
            message.idempotencyKey.slice(
              0,
              200,
            ),
        },

        disableFileAccess: true,

        disableUrlAccess: true,
      });

    if (
      !info.accepted ||
      info.accepted.length === 0
    ) {
      throw new Error(
        "SMTP server did not accept the recipient.",
      );
    }

    console.log(
      "[mail] SMTP message accepted",
      {
        provider: this.name,
        messageId: info.messageId,
      },
    );

    return {
      status: "sent",
      provider: this.name,
      providerMessageId: String(
        info.messageId || "",
      ),
    };
  }
}

// ==============================================
// LOCAL WHATSAPP ADAPTER
// ==============================================

export class LocalWhatsAppAdapter
  implements WhatsAppAdapter
{
  name = "local-whatsapp";

  constructor(
    private readonly dir: string,
  ) {}

  async send(
    message: OutgoingWhatsApp,
  ): Promise<DeliveryResult> {
    const id = randomUUID();

    await fs.mkdir(this.dir, {
      recursive: true,
    });

    const file = path.join(
      this.dir,
      `whatsapp-${Date.now()}-${id}.json`,
    );

    await fs.writeFile(
      file,
      JSON.stringify(
        {
          ...message,
          simulated: true,
        },
        null,
        2,
      ),
      "utf8",
    );

    return {
      status: "simulated",
      provider: this.name,
      providerMessageId: id,
    };
  }
}

// ==============================================
// AI SENSE WHATSAPP ADAPTER
// ==============================================

export class AiSenseWhatsAppAdapter
  implements WhatsAppAdapter
{
  name = "aisense";

  async send(
    _message: OutgoingWhatsApp,
  ): Promise<DeliveryResult> {
    return {
      status: "skipped",

      provider: this.name,

      reason:
        "AI Sense adapter pending API documentation – not sent.",
    };
  }
}

// ==============================================
// DISABLED WHATSAPP ADAPTER
// ==============================================

export class DisabledWhatsAppAdapter
  implements WhatsAppAdapter
{
  name = "disabled";

  async send(): Promise<DeliveryResult> {
    return {
      status: "skipped",
      provider: this.name,
      reason: "WhatsApp delivery disabled.",
    };
  }
}

// ==============================================
// EMAIL ADAPTER FACTORY
// ==============================================

export function emailAdapterFromEnv(
  e: NodeJS.ProcessEnv = process.env,
  pooled = false,
): EmailAdapter {
  if (e.NODE_ENV === "production" && !e.EMAIL_PROVIDER?.trim()) {
    throw new Error("EMAIL_PROVIDER must be configured explicitly in production.");
  }
  const provider = (
    e.EMAIL_PROVIDER || "local"
  )
    .trim()
    .toLowerCase();

  if (provider === "smtp") {
    const host =
      e.SMTP_HOST?.trim() ||
      "smtp.gmail.com";

    const user =
      e.SMTP_USER?.trim();

    const password =
      e.SMTP_PASS?.trim();

    const from =
      e.EMAIL_FROM?.trim();

    const port = Number(
      e.SMTP_PORT || "465",
    );

    if (
      !host ||
      !user ||
      !password ||
      !from
    ) {
      throw new Error(
        "SMTP requires SMTP_HOST, SMTP_USER, SMTP_PASS and EMAIL_FROM.",
      );
    }

    if (
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535
    ) {
      throw new Error(
        "Invalid SMTP_PORT. Expected a port between 1 and 65535.",
      );
    }

    const secureValue =
      e.SMTP_SECURE
        ?.trim()
        .toLowerCase();

    if (
      secureValue !== undefined &&
      secureValue !== "true" &&
      secureValue !== "false"
    ) {
      throw new Error(
        "SMTP_SECURE must be true or false.",
      );
    }

    const secure =
      secureValue === undefined
        ? port === 465
        : secureValue === "true";

    if (
      port === 465 &&
      !secure
    ) {
      throw new Error(
        "SMTP port 465 requires secure=true.",
      );
    }

    if (
      port === 587 &&
      secure
    ) {
      throw new Error(
        "SMTP port 587 requires secure=false with STARTTLS.",
      );
    }

    return new SmtpEmailAdapter({
      host,
      port,
      secure,
      user,
      password,
      from,

      fromName:
        e.EMAIL_FROM_NAME?.trim() ||
        "Futurex Exhibitor Connect",

      replyTo:
        e.EMAIL_REPLY_TO?.trim() ||
        undefined,
    }, pooled);
  }

  if (provider !== "local") {
    throw new Error(
      `Unsupported email provider: ${provider}`,
    );
  }

  return new LocalEmailAdapter(
    e.MAIL_LOCAL_DIR ||
      ".data/mail",
  );
}

// ==============================================
// WHATSAPP ADAPTER FACTORY
// ==============================================

export function whatsappAdapterFromEnv(
  e: NodeJS.ProcessEnv = process.env,
): WhatsAppAdapter {
  switch (e.WHATSAPP_PROVIDER) {
    case "aisense":
      return new AiSenseWhatsAppAdapter();

    case "disabled":
      return new DisabledWhatsAppAdapter();

    default:
      return new LocalWhatsAppAdapter(
        e.MAIL_LOCAL_DIR ||
          ".data/mail",
      );
  }
}
