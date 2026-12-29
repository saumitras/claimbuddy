import { AnswerInput, aboutReadBack } from "@/lib/desk/answer";
import { recordAnswer } from "@/lib/server/calls";

/** The voice agent calls this after every reply. The secret is the call's own token. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null), input = AnswerInput.safeParse(body);
  if (!input.success) {
    console.warn("agent answer rejected:", input.error.issues.map((i) => i.path.join(".")).join(", "));
    return Response.json({ next_topic: "none", say_next: "Ask them to say that again." }, { status: 400 });
  }
  const step = await recordAnswer(input.data, aboutReadBack(body));
  if (!step) return Response.json({ error: "unknown or finished call" }, { status: 404 });
  return Response.json({ next_topic: step.topic, say_next: step.ask });
}
