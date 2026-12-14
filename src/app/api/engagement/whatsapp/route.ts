import { connectDb } from "@/server/db";
import { constantEqual, handleMetaWebhook, verifyMetaSignature, whatsappConfig } from "@/server/services/engagement-whatsapp";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET(req: Request) {
  try {
    const config = whatsappConfig(); if (!config) return new Response("Not enabled", { status: 404, headers });
    const q = new URL(req.url).searchParams;
    if (q.get("hub.mode") !== "subscribe" || !constantEqual(q.get("hub.verify_token") ?? "", config.verifyToken)) return new Response("Forbidden", { status: 403, headers });
    return new Response(q.get("hub.challenge") ?? "", { headers });
  } catch { return new Response("Configuration unavailable", { status: 503, headers }); }
}
export async function POST(req: Request) {
  try {
    const config = whatsappConfig(); if (!config) return new Response("Not enabled", { status: 404, headers });
    const raw = Buffer.from(await req.arrayBuffer());
    if (raw.length > 1024 * 1024) return new Response("Too large", { status: 413, headers });
    // Meta webhooks are not browser POSTs. Verify their raw-body HMAC instead of CSRF headers.
    if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), config.secret)) return new Response("Invalid signature", { status: 403, headers });
    let data: unknown; try { data = JSON.parse(raw.toString("utf8")); } catch { return new Response("Invalid JSON", { status: 400, headers }); }
    await connectDb(); await handleMetaWebhook(config, data);
    return new Response("OK", { headers });
  } catch (err) {
    console.error("[engagement-whatsapp]", err instanceof Error ? err.name : "Unknown error");
    // Provider retries on a non-successful webhook. Receipt leases prevent overlapping replay processing.
    return new Response("Temporarily unavailable; retry", { status: 503, headers });
  }
}
