import { z } from "zod";
import { checkClaim } from "@/lib/claim/check";
import { drills } from "@/lib/claim/practice";
import { addEvent, getCase, getEvents } from "@/lib/server/cases";
import { pointsMade, speak, transcribe } from "@/lib/server/reader";
import { accessTo, refuse, whoami } from "@/lib/server/who";

type Props = { params: Promise<{ id: string }> };
const find = async (id: string, q: string | null) => { const c = await getCase(id); return c && drills(checkClaim(await getEvents(id)).checks, c.patientName).find((d) => d.id === q); };

/** Guests may practise on the sample cases, but not without end. Guests share one count, and each person has their own, so nobody is held up by others. */
const recent = new Map<string, number[]>();
async function tooMany() {
  const who = await whoami(), key = who?.kind === "person" ? who.phone : "guests", hour = Date.now() - 3_600_000;
  if (recent.size > 5_000) recent.clear();
  const times = (recent.get(key) ?? []).filter((t) => t > hour);
  recent.set(key, [...times, Date.now()]);
  return times.length >= (key === "guests" ? 200 : 100);
}

/** The question, spoken by the insurer. */
export async function GET(req: Request, { params }: Props) {
  const { id } = await params;
  const no = await refuse(id, "view");
  if (no) return no;
  const url = new URL(req.url), d = await find(id, url.searchParams.get("q")), hi = url.searchParams.get("lang") !== "en";
  if (!d || (await tooMany())) return new Response(null, { status: d ? 429 : 404 });
  const ogg = await speak(hi ? d.askHi : d.ask, hi ? "hi-IN" : "en-IN").catch(() => null);
  return ogg ? new Response(new Uint8Array(ogg), { headers: { "Content-Type": "audio/ogg", "Cache-Control": "private, max-age=3600" } }) : new Response(null, { status: 502 });
}

/** An answer, spoken or typed. Says which true points were made and which were left out. */
export async function POST(req: Request, { params }: Props) {
  const { id } = await params;
  const no = await refuse(id, "view");
  if (no) return no;
  if (await tooMany()) return Response.json({ error: "Practice is very busy. Try again in an hour." }, { status: 429 });
  const form = await req.formData().catch(() => null);
  const d = await find(id, z.string().catch("").parse(form?.get("q")));
  if (!d) return Response.json({ error: "This question is no longer part of the case." }, { status: 404 });
  const audio = form?.get("audio");
  try {
    let said = z.string().catch("").parse(form?.get("text")).trim().slice(0, 2000);
    if (audio instanceof File) {
      if (audio.size > 4 * 1024 * 1024) return Response.json({ error: "Keep the answer under 30 seconds." }, { status: 413 });
      said = (await transcribe(new Uint8Array(await audio.arrayBuffer()), "audio/wav")).text;
    }
    if (said.length < 3) return Response.json({ error: "We could not hear an answer. Try again, or type it." }, { status: 422 });
    const made = await pointsMade(d.ask, said, d.points.map((p) => p.test));
    const points = d.points.map((p, i) => ({ text: p.text, made: made[i]! }));
    if ((await accessTo(await whoami(), id)) === "approve") await addEvent(id, "Family", "app", { type: "practice.done", question: d.ask, said, points, fromFiles: true });
    return Response.json({ said, points, show: d.show });
  } catch (e) {
    console.error("practice failed:", (e as Error).message);
    return Response.json({ error: "We could not check this answer. Try again in a minute." }, { status: 502 });
  }
}
