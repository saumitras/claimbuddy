import { lineOf } from "@/lib/server/chat";
import { speak } from "@/lib/server/reader";
import { whoami } from "@/lib/server/who";

/** Each reading costs a little, so one person cannot ask without end. */
const asked = new Map<string, number[]>();

/** One of our answers, read out in their language. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await whoami(), line = who?.kind === "person" ? await lineOf(who.phone, (await params).id) : null;
  if (!line || who?.kind !== "person") return new Response(null, { status: 404 });
  const times = (asked.get(who.phone) ?? []).filter((t) => t > Date.now() - 3_600_000);
  if (times.length >= 60) return new Response(null, { status: 429 });
  asked.set(who.phone, [...times, Date.now()]);
  // Before we know their language we answer in Hindi and English. Reading the Hindi half is enough.
  const text = (line.language ? line.text : line.text.split("\n\n")[0]!).replaceAll("*", "");
  const ogg = await speak(text, line.language).catch((e) => { console.error("reading out failed:", e.message); return null; });
  return ogg ? new Response(new Uint8Array(ogg), { headers: { "Content-Type": "audio/ogg", "Cache-Control": "private, max-age=3600" } }) : new Response(null, { status: 502 });
}
