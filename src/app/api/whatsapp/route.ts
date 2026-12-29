import { timingSafeEqual } from "node:crypto";
import { receive } from "@/lib/server/inbox";
import { signedByMeta } from "@/lib/server/whatsapp";

/** Meta checks once that this address is ours. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const want = Buffer.from(process.env.WHATSAPP_VERIFY_TOKEN ?? ""), got = Buffer.from(q.get("hub.verify_token") ?? "");
  const ok = q.get("hub.mode") === "subscribe" && want.length > 0 && want.length === got.length && timingSafeEqual(want, got);
  return ok ? new Response(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } }) : new Response("Forbidden", { status: 403 });
}

/** Saves the message and answers at once. Reading and replying happen afterwards. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!signedByMeta(raw, req.headers.get("x-hub-signature-256"))) return new Response("Bad signature", { status: 401 });
  await receive(JSON.parse(raw));
  return new Response("OK");
}
