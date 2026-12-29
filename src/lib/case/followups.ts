import { addMonths } from "@/lib/claim/dates";
import { compare } from "./compare";
import type { CaseEvent, Desk, Topic } from "./events";
import type { Kind } from "./kind";
import { readFacts } from "./facts";

export type FollowUp = {
  key: string; what: string; who: "family" | Desk; dueAt: Date;
  /** "missed": the time passed and it was not done. "late": it is past due and still open. */
  state: "open" | "late" | "done" | "missed"; said: string | null; topic: Topic | null;
};
const PROMISE: Partial<Record<Topic, string>> = { send_by: "Send the discharge request", decision_by: "Give the final decision", callback: "Take our call again", review_by: "Reply to the review letter" };

/** Every promise and deadline in a case, worked out from its timeline. Nothing is stored twice. */
export function followUps(kind: Kind, events: CaseEvent[], now: Date): FollowUp[] {
  const out: FollowUp[] = [];
  const after = (id: number, test: (e: CaseEvent) => boolean) => events.some((e) => e.id > id && test(e));
  const says = (e: CaseEvent, desk: Desk, topic: Topic, yes: boolean) => e.body.type === "call.answer" && e.body.desk === desk && e.body.topic === topic && e.body.yes === yes;
  for (const e of events) {
    const b = e.body;
    if (b.type !== "call.answer" || !b.at || !PROMISE[b.topic]) continue;
    let dueAt = new Date(b.at);
    if (b.topic === "review_by") {
      // "Within 15 days" starts when the letter is sent, not on the day of the call.
      const sent = events.findLast((x) => x.body.type === "letter.sent" && x.body.kind === "review")?.body;
      if (sent?.type !== "letter.sent") continue;
      if (!after(e.id, (x) => x.body === sent)) dueAt = new Date(b.at); else dueAt = new Date(new Date(sent.on).getTime() + dueAt.getTime() - e.at.getTime());
    }
    const kept: Partial<Record<Topic, (x: CaseEvent) => boolean>> = {
      send_by: (x) => says(x, "hospital", "sent", true) || says(x, "hospital", "resend", true) || says(x, "insurer", "received", true),
      decision_by: (x) => says(x, "insurer", "decision", true),
      callback: (x) => x.body.type === "call.placed" && x.body.desk === b.desk && x.at.getTime() >= dueAt.getTime() - 15 * 60_000,
      review_by: (x) => x.body.type === "outcome.told",
    };
    const newer = events.find((x) => x.id > e.id && x.body.type === "call.answer" && x.body.desk === b.desk && x.body.topic === b.topic && !!x.body.at);
    // A new time given before the old one ran out replaces it.
    if (newer && newer.at < dueAt) continue;
    const done = after(e.id, kept[b.topic]!);
    out.push({ key: `p${e.id}`, what: PROMISE[b.topic]!, who: b.desk, dueAt, said: b.said, topic: b.topic, state: done ? "done" : newer ? "missed" : now >= dueAt ? "late" : "open" });
  }
  if (kind === "discharge") {
    const f = compare(readFacts(events), now);
    if (f.clock && f.code !== "approved") out.push({ key: "clock", what: "Approve within three hours of getting the request", who: "insurer", dueAt: f.clock.dueAt, state: now >= f.clock.dueAt ? "late" : "open", said: null, topic: null });
  }
  for (const e of events) {
    if (e.body.type !== "letter.sent" || e.body.kind !== "review") continue;
    const dueAt = addMonths(new Date(e.body.on), 1), done = after(e.id, (x) => x.body.type === "outcome.told");
    out.push({ key: `l${e.id}`, what: "Answer the review letter within one month", who: "insurer", dueAt, state: done ? "done" : now >= dueAt ? "late" : "open", said: null, topic: null });
    const refused = events.find((x) => x.id > e.id && x.body.type === "outcome.told" && x.body.result !== "paid");
    const from = refused ? refused.at : now >= dueAt && !done ? dueAt : null;
    if (from) out.push({ key: `o${e.id}`, what: "Last day to go to the Insurance Ombudsman", who: "family", dueAt: addMonths(from, 12), state: events.some((x) => x.body.type === "letter.sent" && x.body.kind === "ombudsman") ? "done" : now >= addMonths(from, 12) ? "missed" : "open", said: null, topic: null });
  }
  return out.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}
