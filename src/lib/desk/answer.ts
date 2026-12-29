import { z } from "zod";
import { Topic, type EventBody } from "@/lib/case/events";
import { hasContent } from "@/lib/case/facts";
import { resolveTime } from "@/lib/case/time";
import { CONFIRM, WHICH } from "./script";
import { agreedYesNo, checkSpokenTime, daysSaid, digitsWereSaid, looksLikeName, referenceWasSaid, type Judgement, type Person } from "./verify";

// Voice models send numbers as text and "unknown" for blanks, so be forgiving here.
const blank = (v: unknown) => (v === undefined || v === null || /^\s*(null|none|unknown|n\/?a|not given|-)?\s*$/i.test(String(v)) ? null : v);
const text = z.preprocess(blank, z.coerce.string().trim().max(500).nullable());
const minutes = z.preprocess((v) => { const b = blank(v); const n = Number(b); return b === null || !Number.isFinite(n) ? null : n; }, z.number().nullable());
const yes = z.preprocess((v) => { const s = String(blank(v) ?? "").trim().toLowerCase(); return /^(yes|true|haan|हाँ)$/.test(s) ? true : /^(no|false|nahi|नहीं)$/.test(s) ? false : null; }, z.boolean().nullable());

export const AnswerInput = z.object({
  call_token: z.string().min(20).max(100),
  /** Null for small talk or a final "yes, that is right": nothing to save. */
  topic: Topic.nullable().catch(null),
  said: z.coerce.string().trim().min(1).max(1000),
  yes_or_no: yes, clock_time: text, minutes_ago: minutes, minutes_from_now: minutes, reference: text, detail: text, paper: text.optional().default(null),
});
export type AnswerInput = z.infer<typeof AnswerInput>;
/** Their reply to "is all of this right?" or "which detail is wrong?". It is not a fact about the claim, so AnswerInput has no topic for it. */
export type About = typeof CONFIRM | typeof WHICH | null;
export const aboutReadBack = (body: unknown): About => { const t = (body as { topic?: unknown } | null)?.topic; return t === CONFIRM || t === WHICH ? t : null; };
/** A correction that came with the reply itself, like "no, it is Sharma". Null if they still have to say it. */
export function correction(a: AnswerInput, topic: Topic, now: Date): Answer | null {
  // Their "no" was about the read-back and says nothing about the claim, and a name must be a name and not the whole sentence.
  if (!(topic === "reference" || topic === "complaint" || TIMES.includes(topic) || ((topic === "owner" || topic === "senior") && a.detail))) return null;
  const [x] = readAnswer({ ...a, topic, yes_or_no: null }, null, now);
  return x && hasContent(x) ? x : null;
}
const NAMES: [RegExp, Topic[]][] = [
  [/(^|[\s,])(नाम|naam|name)(?=$|[\s,.।!])/i, ["owner", "senior"]],
  [/(^|[\s,])(नंबर|नम्बर|number|reference|रेफरेंस)(?=$|[\s,.।!])/i, ["reference", "complaint"]],
];
/**
 * We asked "which detail is wrong?" and they said just "naam". Prism swings between the name and nothing on so short a reply,
 * so the word itself decides. The one with the file comes before the senior. A time is left to Prism, because there can be several.
 */
export function detailInWords(said: string, details: Topic[]): Topic | null {
  if (said.trim().split(/\s+/).length > 4 || /(^|[\s,])(सही|ठीक|sahi|theek|thik|right|correct)(?=$|[\s,.।!])/i.test(said)) return null;
  for (const [word, topics] of NAMES) if (word.test(said)) return topics.find((t) => details.includes(t)) ?? null;
  return null;
}
/** Only a "no" that neither model doubts, or that Prism is clear about, opens the details again. */
export function saysWrong(a: AnswerInput, judged: Judgement | null): boolean {
  // Without Prism, a "no" or "wrong" in their words is enough to ask. Asking once too often is better than keeping a wrong name.
  if (!judged) return a.yes_or_no === false || (a.yes_or_no === null && /(^|[\s,])(नहीं|नही|गलत|ग़लत|nahi|nahin|galat|no|not|wrong)(?=$|[\s,.।!])/i.test(a.said));
  if (judged.answer === "not_said") return a.yes_or_no === false;
  return judged.answer === "no" && (a.yes_or_no === false || (a.yes_or_no === null && judged.confidence >= 0.7));
}

const FUTURE: Topic[] = ["send_by", "decision_by", "callback"];
const TIMES: Topic[] = ["sent_at", "received_at", "resend", ...FUTURE];
const YES_NO: Topic[] = ["sent", "received", "resend", "decision", "waiting_for", "review", "reject_papers", "check_reference"];
const TEXT: Topic[] = ["missing", "waiting_for", "resend_to", "check_reference"];
/** Free words about a rejection. A clause number or date in them must have been spoken. */
const REJECTION: Topic[] = ["reject_reason", "reject_proof", "reject_papers", "review_to"];

type Answer = Omit<Extract<EventBody, { type: "call.answer" }>, "callId" | "desk">;

/** One question can bring several facts: "yes, sent at 2:10, number 4471". */
export function readAnswer(a: AnswerInput, judged: Judgement | null, now: Date, person: Person | null = null): Answer[] {
  if (!a.topic) return [];
  const kind = judged?.kind ?? null;
  const yesNo = agreedYesNo(a.yes_or_no, a.said, judged);
  /** They brushed us off, so whatever the voice model wrote as "detail" is not a fact about the claim. */
  const unsure = !!judged && !kind;
  const brushedOff = kind === "dodged" || kind === "refused" || kind === "checking";
  const time = (topic: Topic) => {
    const future = FUTURE.includes(topic);
    const t = checkSpokenTime({ clock: a.clock_time, minutesAgo: a.minutes_ago, minutesAhead: a.minutes_from_now }, a.said);
    return resolveTime(t, now, future ? "future" : "past");
  };
  const make = (topic: Topic, extra: Partial<Answer>): Answer => {
    const base = { type: "call.answer" as const, topic, said: a.said, yes: null, text: null, at: null, timeBasis: null, from: null, ...extra };
    const got = hasContent(base);
    // A usable fact outranks the label, and no fact is never "answered".
    return { ...base, kind: got ? (kind && kind !== "dodged" && kind !== "refused" && kind !== "checking" ? kind : "answered") : kind === "refused" || kind === "blamed_other" || kind === "checking" ? kind : "dodged" };
  };
  const reference = a.reference && referenceWasSaid(a.reference, a.said) ? a.reference.replace(/[\s-]/g, "") : null;

  const main: Partial<Answer> = {};
  if (YES_NO.includes(a.topic)) main.yes = yesNo;
  if (TEXT.includes(a.topic) && !brushedOff) main.text = a.detail;
  if ((a.topic === "missing" || a.topic === "waiting_for") && !brushedOff) {
    main.from = judged?.from ?? null;
    main.text = a.paper ?? (main.from ? null : a.detail);
  }
  if (a.topic === "waiting_for") {
    // Naming a paper is a yes, unless Prism is sure they did not answer.
    if ((main.text || main.from) && a.yes_or_no === null) main.yes = agreedYesNo(true, a.said, judged);
    if (main.yes !== true) main.text = main.from = null;
  }
  // If Prism is not sure what the reply was, we ask again instead of writing a non-answer down as the reason.
  if (REJECTION.includes(a.topic) && !brushedOff && !unsure) {
    const words = a.topic === "reject_papers" ? (a.paper ?? a.detail) : (a.detail ?? a.paper ?? a.reference);
    if (words && digitsWereSaid(words, a.said)) main.text = words;
    if (a.topic === "reject_papers" && main.yes === false) main.text = null;
  }
  if (a.topic === "review_by") { const n = daysSaid(a.said); if (n) { main.at = new Date(now.getTime() + n * 86_400_000).toISOString(); main.timeBasis = "relative"; } }
  if (a.topic === "reference") main.text = reference;
  if (a.topic === "complaint") main.text = reference;
  if (a.topic === "owner" || a.topic === "senior") {
    // "I am handling it" is not a name, whatever the voice model made of it. For a senior, a number to call will do.
    const named = person ? person.named && kind !== "refused" && kind !== "checking" : !!a.detail && !brushedOff && looksLikeName(a.detail), number = a.topic === "senior" && !brushedOff && /\d{3}/.test(a.detail ?? "");
    const words = a.detail ?? (named ? a.said : null);
    if ((named || number) && words && digitsWereSaid(words, a.said)) main.text = words;
  }
  if (TIMES.includes(a.topic)) { const t = time(a.topic); if (t) { main.at = t.at.toISOString(); main.timeBasis = t.basis; } }
  // A lead matters only when the reply did not bring the fact itself.
  if (person?.points && !main.text && !main.at) main.points = person.points;
  const out = [make(a.topic, main)];

  const alsoTime: Partial<Record<Topic, Topic>> = { sent: "sent_at", received: "received_at" };
  const extra = alsoTime[a.topic];
  if (extra && main.yes === true) { const t = time(extra); if (t) out.push(make(extra, { at: t.at.toISOString(), timeBasis: t.basis })); }
  // "Not yet, it will take another hour" is also a promise.
  const promise: Partial<Record<Topic, Topic>> = { sent: "send_by", decision: "decision_by" };
  const by = promise[a.topic];
  if (by && main.yes === false) { const t = time(by); if (t) out.push(make(by, { at: t.at.toISOString(), timeBasis: t.basis })); }
  // "No, the hospital has not sent the implant invoice" also tells us what is missing.
  const alsoPaper: Partial<Record<Topic, Topic>> = { sent: "missing", decision: "waiting_for" };
  const paper = alsoPaper[a.topic];
  if (paper && main.yes === false && (a.paper ?? a.detail) && (kind === "asked_for_paper" || kind === "blamed_other"))
    out.push(make(paper, { text: a.paper ?? a.detail, from: judged?.from ?? null, yes: paper === "waiting_for" ? true : null }));
  if (reference && ["sent", "sent_at"].includes(a.topic)) out.push(make("reference", { text: reference }));
  return out;
}
