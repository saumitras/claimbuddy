import { transcriptOf } from "@/lib/server/calls";
import { db } from "@/lib/server/db";
import { getRecording } from "@/lib/server/sarvam";
import { refuse } from "@/lib/server/who";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; what: string }> }) {
  const { id, what } = await params;
  const [call] = /^[0-9a-f-]{36}$/i.test(id) ? await db()`select case_id, interaction_id from calls where id = ${id}` : [];
  if (!call) return Response.json({ error: "This call does not exist." }, { status: 404 });
  const no = await refuse(call.case_id, "view");
  if (no) return no;
  if (what === "transcript") return Response.json({ lines: await transcriptOf(id) });
  if (what !== "recording" || !call.interaction_id) return new Response(null, { status: 404 });
  const r = await getRecording(call.interaction_id).catch(() => null);
  if (!r?.ok || !r.body) return new Response(null, { status: 404 });
  return new Response(r.body, { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
