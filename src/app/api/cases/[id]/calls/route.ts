import { z } from "zod";
import { Desk } from "@/lib/case/events";
import { approveCalls, phonesFor } from "@/lib/server/calls";
import { refuse, whoami } from "@/lib/server/who";

const Input = z.object({ calls: z.array(z.object({ desk: Desk, phone: z.number().int().min(0) })).min(1).max(2), followUp: z.boolean().default(false) });

/** The family's approval. Nothing is dialled without it. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const no = await refuse(id, "approve");
  if (no) return no;
  const input = Input.safeParse(await req.json().catch(() => null));
  if (!input.success) return Response.json({ error: "Choose which desk to call." }, { status: 400 });
  const who = await whoami(), by = who?.kind === "person" ? who.phone : null, phones = phonesFor(by);
  const calls = input.data.calls.map((c) => ({ desk: c.desk, to: phones[c.phone]?.to }));
  if (calls.some((c) => !c.to)) return Response.json({ error: "Choose a phone number for each desk." }, { status: 400 });
  if (new Set(calls.map((c) => c.desk)).size < calls.length)
    return Response.json({ error: "Choose each desk once." }, { status: 400 });

  const results = await approveCalls(id, calls.map((c) => ({ desk: c.desk, to: c.to! })), "app", { followUp: input.data.followUp, by });
  // The limit is one fact, so it is said once.
  if (results.every((x) => x.limited)) return Response.json({ error: results[0]!.error }, { status: 429 });
  const errors = results.flatMap((x) => (x.error ? [`${x.desk === "hospital" ? "Hospital" : "Insurer"}: ${x.error}`] : []));
  return Response.json({ placed: results.length - errors.length, errors }, { status: errors.length === results.length ? 409 : 200 });
}
