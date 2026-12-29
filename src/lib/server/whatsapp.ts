import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";

const base = () => env("WHATSAPP_GRAPH_BASE").replace(/\/$/, "");
const auth = () => ({ Authorization: `Bearer ${env("WHATSAPP_ACCESS_TOKEN")}` });
const LIMIT = 16 * 1024 * 1024;

export class TooBig extends Error {}

export function signedByMeta(raw: string, header: string | null) {
  if (!header?.startsWith("sha256=")) return false;
  const want = createHmac("sha256", env("WHATSAPP_APP_SECRET")).update(raw).digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

async function post(payload: Record<string, unknown>) {
  const r = await fetch(`${base()}/${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    method: "POST", signal: AbortSignal.timeout(20_000), headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
  });
  if (r.ok) return;
  const code = ((await r.json().catch(() => null)) as { error?: { code?: number } } | null)?.error?.code;
  throw new Error(`WhatsApp refused a message: ${r.status}, code ${code ?? "unknown"}`);
}

/** Blue ticks and "typing", so people know it is being read. */
export const showTyping = (messageId: string) => post({ status: "read", message_id: messageId, typing_indicator: { type: "text" } });

/** WhatsApp allows 1,024 letters on a message with buttons and 4,096 without. A long reply sends its question, the last paragraph, separately with the buttons. */
export async function sendText(to: string, text: string, buttons: { id: string; title: string }[] = []): Promise<void> {
  if (buttons.length && text.length > 1024) {
    const cut = text.lastIndexOf("\n\n"), question = text.slice(cut + 2);
    if (cut > 0 && question.length <= 1024) { await sendText(to, text.slice(0, cut)); return sendText(to, question, buttons); }
  }
  // A long letter goes out in parts, cut between paragraphs.
  if (!buttons.length && text.length > 4096) { const cut = Math.max(text.lastIndexOf("\n\n", 4096), 0) || 4096; await sendText(to, text.slice(0, cut)); return sendText(to, text.slice(cut).trimStart()); }
  if (!buttons.length || text.length > 1024) return post({ to, type: "text", text: { body: text.slice(0, 4096), preview_url: false } });
  return post({ to, type: "interactive", interactive: { type: "button", body: { text }, action: { buttons: buttons.map((b) => ({ type: "reply", reply: { id: b.id, title: b.title } })) } } });
}

/** Ogg Opus sound arrives as a voice note. */
export async function sendVoice(to: string, ogg: Uint8Array) {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", "audio/ogg");
  form.set("file", new Blob([new Uint8Array(ogg)], { type: "audio/ogg" }), "reply.ogg");
  const r = await fetch(`${base()}/${env("WHATSAPP_PHONE_NUMBER_ID")}/media`, { method: "POST", signal: AbortSignal.timeout(30_000), headers: auth(), body: form });
  if (!r.ok) throw new Error(`WhatsApp refused a voice note: ${r.status}`);
  const { id } = (await r.json()) as { id: string };
  await post({ to, type: "audio", audio: { id, voice: true } });
}

export async function download(mediaId: string): Promise<{ data: Buffer; mime: string }> {
  const meta = await fetch(`${base()}/${encodeURIComponent(mediaId)}`, { headers: auth(), signal: AbortSignal.timeout(15_000) });
  if (!meta.ok) throw new Error(`WhatsApp file lookup failed: ${meta.status}`);
  const m = (await meta.json()) as { url: string; mime_type?: string; file_size?: number };
  if ((m.file_size ?? 0) > LIMIT) throw new TooBig();
  const file = await fetch(m.url, { headers: auth(), signal: AbortSignal.timeout(30_000) });
  if (!file.ok) throw new Error(`WhatsApp file download failed: ${file.status}`);
  const data = Buffer.from(await file.arrayBuffer());
  if (data.length > LIMIT) throw new TooBig();
  return { data, mime: (m.mime_type ?? "application/octet-stream").split(";")[0]!.trim() };
}
