import type { CaseEvent } from "./events";
import { callFacts } from "./facts";
import { followUps } from "./followups";
import type { Kind } from "./kind";
import { formatTime } from "./time";

/**
 * Hound mode: we keep phoning the insurer, more firmly each time, until there is a result.
 * Everything here is worked out from the timeline, so a restart loses nothing and every call can be explained.
 */
const MIN = 60_000, DAY = 24 * 60 * MIN, IST = 5.5 * 60 * MIN;
/** When a real hospital or insurer desk may be phoned. India time. */
export const OPENS = 8, CLOSES = 20;
/**
 * Every phone we can ring today belongs to someone who plays the desk (see mayRing), so calls go out at any hour.
 * Set this to false before a real desk is ever phoned. The hours then hold for every repeat call.
 */
export const DEMO_PHONES: boolean = true;
/** The same hours in words. Every screen and message uses these. */
export const HOURS = { from: "8 am", to: "8 pm", hi: "सुबह 8 से रात 8" } as const;
const hourIn = (local: Date) => local.getUTCHours() + local.getUTCMinutes() / 60;
export const callingHours = (now: Date) => { const h = hourIn(new Date(now.getTime() + IST)); return h >= OPENS && h < CLOSES; };
export const mayCallAt = (t: Date, demo = DEMO_PHONES) => demo || callingHours(t);
/** The same time, or the next morning when the desk opens. */
function whenOpen(t: Date, demo: boolean): Date {
  if (mayCallAt(t, demo)) return t;
  const local = new Date(t.getTime() + IST), late = hourIn(local) >= CLOSES;
  local.setUTCHours(OPENS, 0, 0, 0);
  return new Date(local.getTime() - IST + (late ? DAY : 0));
}
/** Ten in the morning on the next day that is not a Sunday. */
export function nextWorkingDay(t: Date): Date {
  const local = new Date(t.getTime() + IST);
  do local.setUTCDate(local.getUTCDate() + 1); while (local.getUTCDay() === 0);
  local.setUTCHours(10, 0, 0, 0);
  return new Date(local.getTime() - IST);
}

/** A desk gets a few minutes past the time it promised. */
export const GRACE = 3 * MIN;
const AGAIN = 30 * MIN, UNANSWERED = 10 * MIN, STILL_UNANSWERED = 60 * MIN;
/** It cannot be forgotten and left running. */
const LASTS = { discharge: 3 * DAY, rejected: 45 * DAY };

/** 1: a yes or no, a time and a name. 2: also the senior. 3: also a complaint number. */
export type Rung = 1 | 2 | 3;
export type Over = "won" | "refused" | "long";
export type Hound = {
  on: boolean;
  /** Why it should stop by itself now. */
  over: Over | null;
  /** Calls that got through since it was started, and how hard the next one presses. */
  calls: number; rung: Rung;
  next: Date | null; why: "first" | "promise" | "asked_to_call" | "no_answer" | "keep_on" | "daily" | "limit" | null;
  promised: Date | null;
  /** Pressing the insurer does not help until the family has done this. */
  waits: { for: "letter" } | { for: "paper"; name: string | null } | null;
};
const OFF: Hound = { on: false, over: null, calls: 0, rung: 1, next: null, why: null, promised: null, waits: null };

/** `left` is how many calls this claim may still make today. */
export function houndOf(kind: Kind, events: CaseEvent[], now: Date, left = Infinity, demo = DEMO_PHONES): Hound {
  const start = events.findLast((e) => e.body.type === "hound.on" || e.body.type === "hound.off");
  if (start?.body.type !== "hound.on" || (kind !== "discharge" && kind !== "rejected")) return OFF;
  const since = events.filter((e) => e.id > start.id), { facts, letter } = callFacts(kind, events), i = facts.insurer;
  const ended = since.filter((e) => e.body.type === "call.ended" && e.body.desk === "insurer");
  // A tap on "I have sent it" starts the waiting anew, but not the counting.
  const begun = firstOn(events, start), calls = events.filter((e) => e.id > begun.id && e.body.type === "call.ended" && e.body.desk === "insurer" && e.body.outcome === "talked").length;
  const base: Hound = { ...OFF, on: true, calls, rung: Math.min(3, calls + 1) as Rung };

  const outcome = since.findLast((e) => e.body.type === "outcome.told")?.body;
  if (outcome?.type === "outcome.told") return { ...base, over: outcome.result === "paid" ? "won" : "refused" };
  if (i.decision?.yes === true && (kind === "discharge" || letter)) return { ...base, over: "won" };
  if (now.getTime() - begun.at.getTime() > LASTS[kind]) return { ...base, over: "long" };

  if (i.waiting_for?.yes && i.waiting_for.from === "family" && i.waiting_for.eventId > start.id) return { ...base, waits: { for: "paper", name: i.waiting_for.text } };
  if (kind === "rejected" && !letter && (i.review_to || i.review?.yes === false || calls > 1)) return { ...base, waits: { for: "letter" } };

  const at = (t: Date, why: Hound["why"], promised: Date | null = null): Hound => {
    let next = whenOpen(t, demo);
    // Today's calls are used up, so the first of tomorrow's goes out when the desk opens.
    if (!left && dayInIndia(next) <= dayInIndia(now)) { next = new Date(startOfDay(now).getTime() + DAY + OPENS * 60 * MIN); why = "limit"; }
    return { ...base, next, why, promised };
  };
  const last = ended.at(-1);
  if (!last || (letter && letter.id > last.id)) {
    const first = letter ? nextWorkingDay(new Date(letter.on)) : start.at;
    return at(first > start.at ? first : start.at, first > start.at ? "daily" : "first");
  }
  if (last.body.type === "call.ended" && last.body.outcome !== "talked") {
    const got = ended.findLastIndex((e) => e.body.type === "call.ended" && e.body.outcome === "talked"), missed = ended.length - 1 - got;
    return at(new Date(last.at.getTime() + (missed > 3 ? STILL_UNANSWERED : UNANSWERED)), "no_answer");
  }
  const callId = last.body.type === "call.ended" ? last.body.callId : null;
  const gave = (topic: "decision_by" | "callback") => { const b = events.findLast((e) => e.body.type === "call.answer" && e.body.callId === callId && e.body.topic === topic && !!e.body.at)?.body; return b?.type === "call.answer" ? new Date(b.at!) : null; };
  const promised = gave("decision_by"), callback = gave("callback");
  if (promised && promised > last.at) return at(new Date(promised.getTime() + GRACE), "promise", promised);
  if (callback && callback > last.at) return at(callback, "asked_to_call", callback);
  if (letter) return at(nextWorkingDay(last.at), "daily");
  return at(new Date(last.at.getTime() + AGAIN), "keep_on");
}

/** The start of this run: going on after a pause is not a new start. */
function firstOn(events: CaseEvent[], start: CaseEvent): CaseEvent {
  const off = events.findLast((e) => e.id < start.id && e.body.type === "hound.off");
  return events.find((e) => e.body.type === "hound.on" && e.id > (off?.id ?? -1))!;
}
const startOfDay = (t: Date) => new Date(Math.floor((t.getTime() + IST) / DAY) * DAY - IST);
const dayInIndia = (t: Date) => Math.floor((t.getTime() + IST) / DAY);

/** What the caller can hold the insurer to. Only what they said themselves, or what the clock shows. */
export type Firm = { rung: Rung; calls: number; line: string; again: string };
export function firmOf(kind: Kind, events: CaseEvent[], now: Date): Firm | null {
  const h = houndOf(kind, events, now);
  if (!h.on || h.over) return null;
  const { letter, facts } = callFacts(kind, events), line: string[] = [];
  const late = followUps(kind, events, now).filter((f) => f.who === "insurer" && (f.state === "late" || f.state === "missed"));
  const broken = late.findLast((f) => f.topic === "decision_by"), clock = late.find((f) => f.key === "clock");
  if (broken && now.getTime() - broken.dueAt.getTime() < DAY) line.push(`You told us it would be decided by ${formatTime(broken.dueAt)}, and it was not.`);
  if (clock) line.push(`The three hours you have for this ended at ${formatTime(clock.dueAt)}.`);
  const days = letter ? Math.floor((now.getTime() - new Date(letter.on).getTime()) / DAY) : 0;
  // Until they say it arrived, that is the first question, so we do not claim that it did.
  if (days > 1 && facts.insurer.received?.yes) line.push(`You have had the family's letter for ${days} days.`);
  if (h.calls && line.length < 2) line.push(h.calls === 1 ? "This is our second call about this." : `We have already called ${h.calls} times about this.`);
  return { rung: h.rung, calls: h.calls, line: line.slice(0, 2).join(" "), again: kind === "discharge" ? "in half an hour" : "on the next working day" };
}
/** Told to the voice agent before the call. The questions come from code, and this is how it should ask them. */
export const TONE = (f: Firm) =>
  ` Be firm on this call. ${f.calls ? `This is call number ${f.calls + 1} about the same claim. ` : ""}Speak in short, direct sentences and press for a clear result. Do not apologise for calling. Do not accept words like "soon" or "in process": say that this does not answer the question, and ask again. Stay truthful and civil. Never shout, insult or threaten anyone.`;
