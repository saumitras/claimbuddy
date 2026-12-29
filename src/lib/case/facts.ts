import type { CaseEvent, Desk, EventBody, Topic } from "./events";
import type { Kind } from "./kind";

type Answer = Extract<EventBody, { type: "call.answer" }>;
export type Fact = Answer & { eventId: number; saidAt: Date };
export type DeskFacts = Partial<Record<Topic, Fact>> & { asked: Partial<Record<Topic, number>>; refused: boolean; /** Questions of the latest call that they answered with "talk to my manager", and with "I am doing it" and no name. */ handed: Topic[]; self: Topic[]; /** The event that began the latest call. What was said before it may be out of date. */ since: number };
export type Facts = Record<Desk, DeskFacts>;

/** "Within 15 days" of getting the letter. It is kept as a time counted from the day they said it. */
export const daysPromised = (f: Pick<Fact, "at" | "saidAt">) => { const n = Math.round((new Date(f.at!).getTime() - f.saidAt.getTime()) / 86_400_000); return { n, en: `${n} ${n === 1 ? "day" : "days"}` }; };

/** Pieces of one spoken reply arrive within this time of each other. */
export const SAME_REPLY_MS = 6_000;

/** A reply only becomes a fact if it holds something usable. */
export function hasContent(a: Pick<Answer, "yes" | "text" | "at" | "from">) {
  return a.yes !== null || a.at !== null || a.from !== null || !!a.text?.trim();
}

/** The hospital sent it again after the insurer last said it had not arrived. */
export const resentSince = ({ hospital: h, insurer: i }: Facts) =>
  h.resend?.yes === true && i.received?.yes === false && h.resend.eventId > i.received.eventId;

/** The latest usable answer wins, so a corrected reference number replaces the first one. */
/** One label can be wrong, and a wrong one would end the call. So a desk has refused only when it says so twice. */
const REFUSALS = 2;

export function readFacts(events: CaseEvent[]): Facts {
  const facts: Facts = { hospital: { asked: {}, refused: false, handed: [], self: [], since: 0 }, insurer: { asked: {}, refused: false, handed: [], self: [], since: 0 } };
  const lastReply = new Map<Desk, { topic: Topic; at: number }>(), refusals: Record<Desk, number> = { hospital: 0, insurer: 0 };
  for (const e of events) {
    if (e.body.type === "call.placed") {
      facts[e.body.desk].asked = {};
      facts[e.body.desk].refused = false;
      facts[e.body.desk].handed = [];
      facts[e.body.desk].self = [];
      facts[e.body.desk].since = e.id;
      refusals[e.body.desk] = 0;
      lastReply.delete(e.body.desk);
    }
    if (e.body.type !== "call.answer") continue;
    const d = facts[e.body.desk];
    // People pause mid-sentence. Pieces of one reply count as one reply.
    // "One minute, let me check" is not an answer, and does not use up a question.
    if (e.body.kind === "checking") continue;
    const last = lastReply.get(e.body.desk);
    const newReply = !(last && last.topic === e.body.topic && e.at.getTime() - last.at < SAME_REPLY_MS);
    if (newReply) d.asked[e.body.topic] = (d.asked[e.body.topic] ?? 0) + 1;
    lastReply.set(e.body.desk, { topic: e.body.topic, at: e.at.getTime() });
    if (e.body.kind === "refused" && newReply && ++refusals[e.body.desk] >= REFUSALS) d.refused = true;
    if (e.body.points) d[e.body.points === "senior" ? "handed" : "self"].push(e.body.topic);
    if (!hasContent(e.body)) continue;
    const old = d[e.body.topic];
    d[e.body.topic] = { ...e.body, eventId: e.id, saidAt: e.at };
    // "You have to send that one" adds who, and keeps the name of the paper they gave before.
    // A different paper does not inherit who had to send the last one.
    if (e.body.topic === "missing" || e.body.topic === "waiting_for") {
      const another = !!e.body.text && !!old?.text && e.body.text !== old.text;
      Object.assign(d[e.body.topic]!, { text: e.body.text ?? old?.text ?? null, from: e.body.from ?? (another ? null : old?.from) ?? null });
    }
    // Once it has arrived, "not in our system" and "send it here" are out of date.
    if (e.body.topic === "received" && e.body.yes) { delete d.check_reference; delete d.resend_to; }
  }
  return facts;
}

/** What counts for a call now. Once the review letter is sent, only what was said after it matters. */
export function callFacts(kind: Kind, events: CaseEvent[]): { facts: Facts; letter: { id: number; on: string } | null } {
  const sent = kind === "rejected" ? events.findLast((e) => e.body.type === "letter.sent" && e.body.kind === "review") : undefined;
  if (sent?.body.type !== "letter.sent") return { facts: readFacts(events), letter: null };
  return { facts: readFacts(events.filter((e) => e.id > sent.id)), letter: { id: sent.id, on: sent.body.on } };
}
