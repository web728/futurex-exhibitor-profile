import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
}

export interface OutgoingWhatsApp {
  to: string;
  text: string;
  idempotencyKey: string;
}

/**
 * `sent`      — accepted by a real provider (provider message id recorded)
 * `simulated` — local adapter only; nothing left this machine
 * `skipped`   — not attempted (provider unavailable / not configured)
 */
export type DeliveryResult =
  | { status: "sent"; provider: string; providerMessageId: string }
  | { status: "simulated"; provider: string; providerMessageId: string }
  | { status: "skipped"; provider: string; reason: string };

export interface EmailAdapter {
  name: string;
  send(msg: OutgoingEmail): Promise<DeliveryResult>;
}
export interface WhatsAppAdapter {
  name: string;
  send(msg: OutgoingWhatsApp): Promise<DeliveryResult>;
}

export class LocalEmailAdapter implements EmailAdapter {
  name = "local";
  constructor(private dir: string) {}
  async send(msg: OutgoingEmail): Promise<DeliveryResult> {
    const id = randomUUID();
    await fs.mkdir(this.dir, { recursive: true });
    const file = path.join(this.dir, `${new Date().toISOString().replace(/[:.]/g, "-")}-${id}.json`);
    await fs.writeFile(file, JSON.stringify({ ...msg, simulated: true, writtenAt: new Date().toISOString() }, null, 2), "utf8");
    return { status: "simulated", provider: this.name, providerMessageId: id };
  }
}

export class SendGridEmailAdapter implements EmailAdapter {
  name = "sendgrid";
  constructor(
    private apiKey: string,
    private from: string,
    private replyTo?: string,
  ) {}
  async send(msg: OutgoingEmail): Promise<DeliveryResult> {
    // Official SDK – no hand-written endpoints.
    const sg = (await import("@sendgrid/mail")).default;
    sg.setApiKey(this.apiKey);
    const [resp] = await sg.send({
      to: msg.to,
      from: this.from,
      replyTo: this.replyTo || undefined,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      customArgs: { idempotency_key: msg.idempotencyKey.slice(0, 200) },
    });
    if (resp.statusCode < 200 || resp.statusCode >= 300) throw new Error(`SendGrid responded ${resp.statusCode}`);
    const header = resp.headers?.["x-message-id"];
    return { status: "sent", provider: this.name, providerMessageId: Array.isArray(header) ? header[0] : String(header ?? "") };
  }
}

export class LocalWhatsAppAdapter implements WhatsAppAdapter {
  name = "local-whatsapp";
  constructor(private dir: string) {}
  async send(msg: OutgoingWhatsApp): Promise<DeliveryResult> {
    const id = randomUUID();
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(path.join(this.dir, `whatsapp-${Date.now()}-${id}.json`), JSON.stringify({ ...msg, simulated: true }, null, 2), "utf8");
    return { status: "simulated", provider: this.name, providerMessageId: id };
  }
}

/**
 * AI Sense WhatsApp adapter. The provider's API documentation has not been supplied, so no endpoint is
 * implemented (we do not invent APIs). Messages are recorded as skipped with an explicit reason.
 * Implement `send` here once the official documentation and credentials are available.
 */
export class AiSenseWhatsAppAdapter implements WhatsAppAdapter {
  name = "aisense";
  async send(_msg: OutgoingWhatsApp): Promise<DeliveryResult> {
    return { status: "skipped", provider: this.name, reason: "AI Sense adapter pending API documentation – not sent." };
  }
}

export class DisabledWhatsAppAdapter implements WhatsAppAdapter {
  name = "disabled";
  async send(): Promise<DeliveryResult> {
    return { status: "skipped", provider: this.name, reason: "WhatsApp delivery disabled." };
  }
}

export function emailAdapterFromEnv(e: NodeJS.ProcessEnv = process.env): EmailAdapter {
  if (e.EMAIL_PROVIDER === "sendgrid") {
    if (!e.SENDGRID_API_KEY || !e.EMAIL_FROM) throw new Error("EMAIL_PROVIDER=sendgrid requires SENDGRID_API_KEY and EMAIL_FROM");
    return new SendGridEmailAdapter(e.SENDGRID_API_KEY, e.EMAIL_FROM, e.EMAIL_REPLY_TO);
  }
  return new LocalEmailAdapter(e.MAIL_LOCAL_DIR || ".data/mail");
}

export function whatsappAdapterFromEnv(e: NodeJS.ProcessEnv = process.env): WhatsAppAdapter {
  switch (e.WHATSAPP_PROVIDER) {
    case "aisense":
      return new AiSenseWhatsAppAdapter();
    case "disabled":
      return new DisabledWhatsAppAdapter();
    default:
      return new LocalWhatsAppAdapter(e.MAIL_LOCAL_DIR || ".data/mail");
  }
}
