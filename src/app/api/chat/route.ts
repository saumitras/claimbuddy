import { z } from "zod";
import { splitWav } from "@/lib/chat/wav";
import { clearChat } from "@/lib/server/chat";
import { db } from "@/lib/server/db";
import { typeOf } from "@/lib/server/files";
import { mayRead, READ_ENOUGH } from "@/lib/server/limits";
import { alone, mayAct, person, respond, StillBusy, type Item } from "@/lib/server/talk";
import { notAgreed, whoami } from "@/lib/server/who";

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const MAX = 9 * 1024 * 1024;
/** Nobody needs more than this in an hour, and each message costs money to read. */
const MAX_PER_HOUR = 80;
const Fields = z.object({ text: z.string().trim().max(4000).optional(), tap: z.string().regex(/^[a-z_]+:[a-z_]+(:[a-z_]+)?$/).optional(), claim: z.union([z.literal("new"), z.uuid()]).optional() });

/** One message from the app: words, a voice recording, photos or PDFs, or a tap on a button. The answer arrives on the live stream. */
export async function POST(req: Request) {
  const who = await whoami();
  if (who?.kind !== "person") return bad("Sign in with your mobile number to talk to ClaimBuddy.", 403);
  const no = await notAgreed();
  if (no) return no;
  if (Number(req.headers.get("content-length") ?? 0) > MAX + 100_000) return bad("That is over 9 MB. Send fewer files at a time.", 413);
  const form = await req.formData().catch(() => null);
  const take = (k: string) => { const v = form?.get(k); return typeof v === "string" && v ? v : undefined; };
  const input = Fields.safeParse({ text: take("text"), tap: take("tap"), claim: take("claim") });
  if (!form || !input.success) return bad("We could not read that message. Try again.");
  const { text, tap, claim } = input.data, items: Item[] = [];
  if (tap) items.push({ tap });
  if (text) items.push({ text });
  const audio = form.get("audio");
  if (audio instanceof File) {
    const data = Buffer.from(await audio.arrayBuffer());
    if (!splitWav(data)?.length) return bad("The recording did not work. Try again, or type it.", 415);
    items.push({ voice: { data, mime: "audio/wav" } });
  }
  for (const f of form.getAll("file").slice(0, 6)) {
    if (!(f instanceof File) || !f.size) continue;
    const data = Buffer.from(await f.arrayBuffer()), mime = typeOf(data);
    if (!mime) return bad("Only JPG and PNG photos and PDF files can be read.", 415);
    items.push({ file: { data, mime } });
  }
  if (!items.length) return bad("Write something, or add a photo.");
  const [{ n }] = (await db()`select count(*)::int as n from chats where phone = ${who.phone} and mine and at > now() - interval '1 hour'`) as unknown as [{ n: number }];
  if (n >= MAX_PER_HOUR) return bad("That is a lot of messages. Try again in an hour.", 429);
  if (claim && claim !== "new" && !(await mayAct(who.phone, claim))) return bad("You cannot change this claim.", 403);
  if (!(await mayRead(who.phone, items.filter((x) => "file" in x).length))) return bad(READ_ENOUGH, 429);
  try {
    await alone(who.phone, async () => {
      const p = await person(who.phone);
      if (claim) { p.caseId = claim === "new" ? null : claim; await db()`update people set case_id = ${p.caseId} where phone = ${p.phone}`; }
      await respond(p, items, { door: "app", fresh: claim === "new" });
    }, 45_000);
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof StillBusy) return bad("We are still answering your last message. Try again in a moment.", 409);
    console.error("chat failed:", (e as Error).message);
    return bad("Something went wrong on our side and we could not answer. Send it again.", 502);
  }
}

/** Clears the conversation on every device they use. Waits for an answer that is still being written. */
export async function DELETE() {
  const who = await whoami();
  if (who?.kind !== "person") return bad("Sign in with your mobile number first.", 403);
  try { await alone(who.phone, () => clearChat(who.phone), 20_000); return Response.json({ ok: true }); }
  catch (e) { if (e instanceof StillBusy) return bad("We are still answering your last message. Try again in a moment.", 409); throw e; }
}
