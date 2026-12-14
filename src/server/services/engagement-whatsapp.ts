import { nativeRegistrationEnabled } from "@/server/engagement-enabled";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import QRCode from "qrcode";
import { Visitor, WhatsAppReceipt } from "@/server/models";
import { AppError } from "@/server/errors";
import { getCurrentEvent } from "./event";
import { duplicate, publicDirectory, registerVisitor, visitorDashboard } from "./engagement";
import { sha256Hex } from "@/server/security/crypto";

interface MetaConfig { secret: string; token: string; phoneId: string; flowId: string; version: string; baseUrl: string; verifyToken: string }
export function whatsappConfig(): MetaConfig | null {
  if (process.env.EVENT_ENGAGEMENT_ENABLED !== "true" || process.env.ENGAGEMENT_WHATSAPP_ENABLED !== "true") return null;
  const secret = process.env.ENGAGEMENT_META_APP_SECRET ?? "", token = process.env.ENGAGEMENT_META_ACCESS_TOKEN ?? "";
  const phoneId = process.env.ENGAGEMENT_META_PHONE_ID ?? "", flowId = process.env.ENGAGEMENT_META_FLOW_ID ?? "";
  const version = process.env.ENGAGEMENT_META_GRAPH_VERSION ?? "", verifyToken = process.env.ENGAGEMENT_META_VERIFY_TOKEN ?? "";
  const base = new URL(process.env.APP_URL ?? "");
  if (secret.length < 16 || !token || !/^\d+$/.test(phoneId) || !/^\d+$/.test(flowId) || !/^v\d+\.\d+$/.test(version) || verifyToken.length < 16 || base.protocol !== "https:") throw new Error("WhatsApp engagement configuration is incomplete.");
  return { secret, token, phoneId, flowId, version, baseUrl: base.origin, verifyToken };
}
function mac(secret: string, value: string | Buffer) { return createHmac("sha256", secret).update(value).digest(); }
export function constantEqual(a: string, b: string) {
  const left = Buffer.from(a), right = Buffer.from(b); return left.length === right.length && timingSafeEqual(left, right);
}
export function verifyMetaSignature(body: Buffer, signature: string | null, secret: string) {
  return !!signature && /^sha256=[a-f0-9]{64}$/i.test(signature) && constantEqual(signature.toLowerCase(), `sha256=${mac(secret, body).toString("hex")}`);
}
function makeFlowToken(secret: string, eventId: string, sender: string, messageId: string, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ eventId, sender, iat: now, nonce: sha256Hex(messageId).slice(0, 24) })).toString("base64url");
  return `${payload}.${mac(secret, `flow:${payload}`).toString("base64url")}`;
}
function validFlowToken(secret: string, token: string, eventId: string, sender: string) {
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token) || token.length > 1024) return false;
  const [payload, signature] = token.split(".");
  if (!constantEqual(signature, mac(secret, `flow:${payload}`).toString("base64url"))) return false;
  try {
    const data = z.object({ eventId: z.string(), sender: z.string(), iat: z.number(), nonce: z.string() }).parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    return data.eventId === eventId && data.sender === sender && data.iat <= Date.now() + 300000 && data.iat >= Date.now() - 86400000;
  } catch { return false; }
}
const incoming = z.object({ id: z.string().min(1).max(512), from: z.string().regex(/^\d{7,20}$/), timestamp: z.string().regex(/^\d{1,12}$/), type: z.string(), text: z.object({ body: z.string().max(4096) }).optional(), interactive: z.object({ type: z.string(), nfm_reply: z.object({ response_json: z.string().max(12000) }).optional() }).optional() });
const webhookSchema = z.object({ object: z.literal("whatsapp_business_account"), entry: z.array(z.object({ changes: z.array(z.object({ field: z.string(), value: z.object({ metadata: z.object({ phone_number_id: z.string() }).optional(), messages: z.array(z.unknown()).optional() }) })) })) });
async function graph(config: MetaConfig, resource: "messages" | "media", body: Record<string, unknown> | FormData) {
  const form = body instanceof FormData;
  const response = await fetch(`https://graph.facebook.com/${config.version}/${config.phoneId}/${resource}`, { method: "POST", headers: { Authorization: `Bearer ${config.token}`, ...(form ? {} : { "Content-Type": "application/json" }) }, body: form ? body : JSON.stringify(body), signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`Meta ${resource} returned ${response.status}`);
  return response.json() as Promise<unknown>;
}
async function sendText(config: MetaConfig, sender: string, body: string) {
  await graph(config, "messages", { messaging_product: "whatsapp", recipient_type: "individual", to: sender, type: "text", text: { preview_url: false, body: body.slice(0, 3500) } });
}
async function sendFlow(config: MetaConfig, sender: string, token: string) {
  await graph(config, "messages", { messaging_product: "whatsapp", recipient_type: "individual", to: sender, type: "interactive", interactive: { type: "flow", body: { text: "Register for the exhibition here. Please read the consent information before submitting." }, action: { name: "flow", parameters: { flow_message_version: "3", flow_id: config.flowId, flow_token: token, flow_cta: "Register now", flow_action: "navigate", flow_action_payload: { screen: "REGISTER" } } } } });
}
async function sendBadge(config: MetaConfig, sender: string, code: string) {
  const bytes = await QRCode.toBuffer(code, { type: "png", width: 500, margin: 4 });
  const form = new FormData(); form.set("messaging_product", "whatsapp"); form.set("type", "image/png");
  form.set("file", new Blob([new Uint8Array(bytes)], { type: "image/png" }), "Futurex-visitor-QR.png");
  const uploaded = z.object({ id: z.string() }).parse(await graph(config, "media", form));
  await graph(config, "messages", { messaging_product: "whatsapp", to: sender, type: "image", image: { id: uploaded.id, caption: `Your approved Futurex visitor badge. Show this QR at entry and participating stalls. Badge code: ${code}` } });
}
async function claim(id: string) {
  const now = new Date(), leaseUntil = new Date(now.getTime() + 120000), expiresAt = new Date(now.getTime() + 10 * 86400000);
  try {
    const row = await WhatsAppReceipt.findOneAndUpdate({ _id: id, $or: [{ state: "failed" }, { state: "processing", leaseUntil: { $lte: now } }] }, { $set: { state: "processing" as const, leaseUntil, expiresAt }, $inc: { attempts: 1 } }, { upsert: true, returnDocument: "after" }).lean();
    if (row) return "claimed" as const;
  } catch (err) { if (!duplicate(err)) throw err; }
  const row = await WhatsAppReceipt.findById(id).lean();
  return row?.state === "done" ? "done" as const : "busy" as const;
}
async function processMessage(config: MetaConfig, message: z.infer<typeof incoming>) {
  const ev = await getCurrentEvent();
  // Do not send free-form replies outside the 24-hour service window.
  const timestamp = Number(message.timestamp) * 1000;
  if (!Number.isFinite(timestamp) || timestamp > Date.now() + 300000 || Date.now() - timestamp > 23 * 3600000) return;
  if (message.type === "text") {
    const command = message.text?.body.trim().toLowerCase() ?? "";
    if (["hi", "hello", "register", "start"].includes(command)) { if (nativeRegistrationEnabled()) await sendFlow(config, message.from, makeFlowToken(config.secret, String(ev._id), message.from, message.id)); else await sendText(config, message.from, `Keep your existing Warp Bay registration and badge. For exhibitor directory or private networking access visit ${config.baseUrl}/visitor or contact the organizer.`); return; }
    if (["qr", "badge", "my qr"].includes(command)) {
      const visitors = await Visitor.find({ eventId: ev._id, source: "whatsapp", phone: `+${message.from}`, status: { $ne: "revoked" } }).limit(2).lean();
      if (visitors.length === 1 && visitors[0].status === "approved") await sendBadge(config, message.from, visitors[0].badgeCode);
      else await sendText(config, message.from, visitors.length === 1 ? "Your registration is awaiting organizer approval. Send QR again once approved." : `Open ${config.baseUrl}/visitor with your private access code or contact the organizer.`);
      return;
    }
    if (["exhibitors", "directory", "meetings"].includes(command)) {
      const list = (await publicDirectory()).slice(0, 15).map((e) => `${e.name} — ${e.hall || ""} ${e.stall || "Allocation pending"}`);
      await sendText(config, message.from, `${ev.name}\n${list.join("\n")}\nSee all exhibitors and plan meetings: ${config.baseUrl}/visitor`); return;
    }
    await sendText(config, message.from, `Welcome to ${ev.name}.\nReply REGISTER to fill the registration form, QR to get your approved badge, or EXHIBITORS to browse the directory.\n${config.baseUrl}/visitor`); return;
  }
  if (message.type !== "interactive" || message.interactive?.type !== "nfm_reply" || !message.interactive.nfm_reply) return;
  if (!nativeRegistrationEnabled()) { await sendText(config, message.from, "New registrations are handled by the existing event registration provider. Contact the organizer."); return; }
  let payload: unknown; try { payload = JSON.parse(message.interactive.nfm_reply.response_json); } catch { await sendText(config, message.from, "Invalid form response. Reply REGISTER to open a new form."); return; }
  const parsed = z.object({ flow_token: z.string(), name: z.string(), email: z.string(), company: z.string(), designation: z.string().nullish().transform((v) => v ?? ""), interests: z.string().nullish().transform((v) => v ?? ""), consent: z.union([z.boolean(), z.literal("true"), z.literal("false")]).transform((v) => v === true || v === "true"), shareContact: z.union([z.boolean(), z.literal("true"), z.literal("false")]).nullish().transform((v) => v === true || v === "true") }).safeParse(payload);
  if (!parsed.success || !validFlowToken(config.secret, parsed.data.flow_token, String(ev._id), message.from)) { await sendText(config, message.from, "This form has expired or is invalid. Reply REGISTER to start again."); return; }
  // Stable per-flow credential makes replayed webhook registration safe, without storing raw access in a receipt.
  const access = mac(config.secret, `visitor-access:${parsed.data.flow_token}`).toString("base64url");
  try { await registerVisitor({ ...parsed.data, phone: `+${message.from}` }, "whatsapp", access); }
  catch (err) { if (err instanceof AppError && err.status < 500) { await sendText(config, message.from, err.message); return; } throw err; }
  const dashboard = await visitorDashboard(access);
  await sendText(config, message.from, `Registration saved. ${dashboard.status === "approved" ? "Your badge is approved." : "Awaiting organizer approval."}\nPrivate access code: ${access}\nKeep this code private. Open ${config.baseUrl}/visitor to view your badge or meetings. Reply QR to request your approved badge here.`);
  if (dashboard.badge) await sendBadge(config, message.from, dashboard.badge);
}
export async function handleMetaWebhook(config: MetaConfig, input: unknown) {
  const payload = webhookSchema.safeParse(input);
  if (!payload.success) return;
  for (const entry of payload.data.entry) for (const change of entry.changes) {
    if (change.field !== "messages" || change.value.metadata?.phone_number_id !== config.phoneId) continue;
    for (const raw of change.value.messages ?? []) {
      const parsed = incoming.safeParse(raw); if (!parsed.success) continue;
      const id = sha256Hex(`${config.phoneId}:${parsed.data.id}`), state = await claim(id);
      if (state === "done") continue;
      if (state === "busy") throw new Error("Webhook is already being processed. Retry later.");
      try { await processMessage(config, parsed.data); await WhatsAppReceipt.updateOne({ _id: id }, { $set: { state: "done" } }); }
      catch (err) { await WhatsAppReceipt.updateOne({ _id: id }, { $set: { state: "failed" } }); throw err; }
    }
  }
}
