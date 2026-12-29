import type { Paper } from "@/lib/chat/papers";
import { checkClaim, type Verdict } from "@/lib/claim/check";
import { addMonths, formatDate } from "@/lib/claim/dates";
import { compare, type Finding } from "./compare";
import { readyOf } from "./stay";
import type { CaseEvent, Desk } from "./events";
import type { Kind } from "./kind";
import { callFacts, readFacts } from "./facts";

export type Status = Pick<Finding, "headline" | "next"> & { whoActs: Finding["whoActs"] | null };

/** Papers in the case, newest first. */
export const papersIn = (events: CaseEvent[]): { fileId: string; at: Date; paper: Paper }[] =>
  events.flatMap((e) => (e.body.type === "paper.read" ? [{ fileId: e.body.fileId, at: e.at, paper: e.body.paper }] : [])).reverse();

/** Desks we are on the phone with. No call lasts more than an hour, so a lost "ended" does not count for ever. */
export const onCall = (events: CaseEvent[], now: Date): Desk[] => {
  const over = new Set(events.flatMap((e) => (e.body.type === "call.ended" ? [e.body.callId] : [])));
  return [...new Set(events.flatMap((e) => (e.body.type === "call.placed" && !over.has(e.body.callId) && now.getTime() - e.at.getTime() < 65 * 60_000 ? [e.body.desk] : [])))];
};

/** One line on where the case stands, for any kind of case. */
export function statusOf(kind: Kind, events: CaseEvent[], now: Date): Status {
  if (kind === "discharge") {
    const found = compare(readFacts(events), now), desks = found.code === "nothing_yet" ? onCall(events, now) : [];
    return desks.length ? { headline: `We are calling the ${desks.join(" and the ")} now.`, next: "What they say appears here while they say it.", whoActs: "claimbuddy" } : found;
  }
  if (kind === "new") return { headline: "We need to know what happened.", next: "Tell us in the chat: is the patient going to hospital, waiting to go home, or was the claim rejected?", whoActs: "family" };
  const outcome = events.findLast((e) => e.body.type === "outcome.told")?.body;
  if (kind === "stay") {
    if (outcome?.type === "outcome.told" && outcome.result === "paid") return { headline: "The insurer paid this claim.", next: "Every paper stays here in case someone asks later.", whoActs: null };
    const r = readyOf(events), n = r.next;
    if (!n) return { headline: "Every paper this claim needs is here.", next: "If the approval gets stuck or the claim is refused, tell us and we start with these.", whoActs: "claimbuddy" };
    const next = n.stage === "during" ? `Add the ${n.name.en} as you get them.` : n.stage === "leaving" && !r.leaving ? "Before leaving, ask the hospital for the discharge summary and the final bill." : `Next, add the ${n.name.en}. ${n.why}`;
    return { headline: r.have ? `${r.have} of the ${r.of} main papers are here.` : "Keep every paper of this hospital stay here.", next, whoActs: "family" };
  }
  const letter = papersIn(events).find((p) => p.paper.kind === "rejection_letter")?.paper;
  if (!letter) return { headline: "The claim was rejected.", next: "Add a photo of the rejection letter.", whoActs: "family" };
  const { checks, policy, reading } = checkClaim(events);
  if (outcome?.type === "outcome.told" && outcome.result === "paid") return { headline: "The insurer paid this claim.", next: "Check that the amount in the bank is right.", whoActs: null };
  if (outcome?.type === "outcome.told") return { headline: outcome.result === "refused" ? "The insurer refused again." : "The insurer paid only a part.", next: "You can go to the Insurance Ombudsman within one year. It is free. The complaint is ready to write under Letters.", whoActs: "family" };
  const sent = events.findLast((e) => e.body.type === "letter.sent" && e.body.kind === "review")?.body;
  if (sent?.type === "letter.sent") {
    const due = addMonths(new Date(sent.on), 1), over = now >= due, i = callFacts(kind, events).facts.insurer;
    if (i.decision?.yes) return { headline: "The insurer says the claim is approved now.", next: "Check that the money arrives, then mark the claim as paid under Letters.", whoActs: "family" };
    if (i.received?.yes === false) return { headline: "The insurer says it does not have your letter.", next: `${i.resend_to?.text ? `Send it again to: ${i.resend_to.text}.` : "Send it again."} Keep the receipt.`, whoActs: "family" };
    return over ? { headline: "The insurer has not answered your letter in a month.", next: "You can now go to the Insurance Ombudsman. The complaint is ready to write under Letters.", whoActs: "family" }
      : { headline: "The insurer has your review letter.", next: `It has until ${formatDate(due)} to answer. After that you can go to the Insurance Ombudsman.`, whoActs: "insurer" };
  }
  const n = letter.reasons.length;
  if (reading) return { headline: "We are reading the rejection letter.", next: "This takes a few seconds.", whoActs: "claimbuddy" };
  if (!n) return { headline: "The insurer rejected this claim.", next: "We found no reasons in the letter. Send a clearer photo of every page.", whoActs: "family" };
  if (!policy) return { headline: `The insurer gives ${n === 1 ? "one reason" : `${n} reasons`} for rejecting this claim.`, next: "Add the full policy, and we will compare each reason with it.", whoActs: "family" };
  const first = (v: Verdict) => checks.find((c) => c.verdict === v);
  const strong = checks.filter((c) => c.verdict === "strong").length;
  const wrong = strong === n ? (n === 1 ? "The insurer's reason does not hold up." : `None of the insurer's ${n} reasons hold up.`) : strong ? `${strong} of the insurer's ${n} reasons ${strong === 1 ? "does" : "do"} not hold up.` : null;
  const ask = checks.find((c) => c.ask)?.ask;
  if (ask) return { headline: wrong ?? "We need one answer from you.", next: ask.question.en, whoActs: "family" };
  const bad = first("insurer_right");
  if (bad) return { headline: n === 1 ? "The insurer looks right about this." : "The insurer looks right about one reason.", next: bad.why.en, whoActs: "family" };
  const miss = first("missing_paper");
  if (miss) return { headline: wrong ?? "One paper is missing.", next: miss.todo.en, whoActs: "family" };
  return { headline: wrong ?? "You can argue this rejection.", next: "Write the review letter and send it to the insurer.", whoActs: "family" };
}
