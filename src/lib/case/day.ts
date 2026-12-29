import { APPROVAL_HOURS, compare } from "./compare";
import type { CaseEvent, Desk } from "./events";
import { readFacts } from "./facts";
import { followUps } from "./followups";

const MIN = 60_000, HOUR = 60 * MIN, IST = 330 * MIN, LONGEST = 24 * HOUR;
export type Day = {
  from: Date; to: Date; ticks: Date[];
  /** Where "now" is. Empty once the claim is approved, because nothing is being waited for. */
  now: Date | null;
  calls: { at: Date; desk: Desk; answered: boolean }[];
  promises: { at: Date; desk: Desk; state: "kept" | "missed" | "open" }[];
  /** The insurer's three hours, and how long it really took so far. */
  clock: { start: Date; due: Date; end: Date; approved: boolean } | null;
};

/** One discharge on one time line: each call, each promised time, and the insurer's three hours. Nothing is drawn that is not in the case. */
export function dayOf(events: CaseEvent[], now: Date): Day | null {
  const facts = readFacts(events), finding = compare(facts, now), approved = finding.code === "approved" ? facts.insurer.decision! : null;
  const started = finding.clock?.startedAt ?? (approved && facts.insurer.received_at?.at ? new Date(facts.insurer.received_at.at) : null);
  const clock = started && { start: started, due: new Date(started.getTime() + APPROVAL_HOURS * HOUR), end: approved ? approved.saidAt : now, approved: !!approved };
  const calls = events.flatMap((e) => {
    if (e.body.type !== "call.placed") return [];
    const { callId, desk } = e.body, end = events.find((x) => x.body.type === "call.ended" && x.body.callId === callId)?.body;
    return [{ at: e.at, desk, answered: end?.type === "call.ended" && end.outcome === "talked" }];
  });
  if (!calls.length) return null;
  const promises = followUps("discharge", events, now).flatMap((f) => (f.said && f.who !== "family" ? [{ at: f.dueAt, desk: f.who, state: f.state === "done" ? ("kept" as const) : f.state === "open" ? ("open" as const) : ("missed" as const) }] : []));

  const shown = [...calls, ...promises].map((x) => x.at.getTime()).concat(clock ? [clock.start, clock.due, clock.end].map(Number) : [], approved ? [] : [now.getTime()]);
  const last = Math.max(...shown), first = Math.max(Math.min(...shown), last - LONGEST), room = Math.max((last - first) * 0.07, 10 * MIN);
  const from = first - room, to = last + room, inside = (x: { at: Date }) => x.at.getTime() >= from;
  const step = [1 / 12, 1 / 6, 1 / 4, 1 / 2, 1, 2, 3, 4, 6].find((h) => (to - from) / (h * HOUR) <= 7)! * HOUR, ticks: Date[] = [];
  for (let t = Math.ceil((from + IST) / step) * step - IST; t < to; t += step) ticks.push(new Date(t));
  return { from: new Date(from), to: new Date(to), ticks, now: approved ? null : now, calls: calls.filter(inside), promises: promises.filter(inside), clock };
}
