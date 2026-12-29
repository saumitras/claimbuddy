import type { Desk } from "./events";
import { resentSince, type Fact, type Facts } from "./facts";
import { formatTime } from "./time";

/** Hours the insurer has for the final discharge approval, from when it receives the request. */
export const APPROVAL_HOURS = 3;

export type FindingCode =
  | "nothing_yet" | "call_later" | "not_sent" | "sent_not_received" | "resent" | "waiting_for_paper"
  | "clock_running" | "clock_unknown" | "late" | "approved" | "one_side_only";

export type Finding = {
  code: FindingCode;
  headline: string;
  next: string;
  whoActs: "family" | Desk | "claimbuddy";
  /** Present only when we know when the insurer received the request. */
  clock: { startedAt: Date; dueAt: Date; estimated: boolean } | null;
  /** The two desks contradict each other. */
  conflict: string | null;
  evidence: number[];
};

/** "at 2:10 pm", or "about 3:45 pm" when we worked it out. */
const when = (f: Fact) => `${f.timeBasis === "relative" ? "about" : "at"} ${formatTime(new Date(f.at!))}`;
const ids = (...f: (Fact | undefined)[]) => f.flatMap((x) => (x ? [x.eventId] : []));

export function compare(facts: Facts, now: Date): Finding {
  const h = facts.hospital;
  const i = facts.insurer;
  const base = { clock: null, conflict: null };
  const sentAt = h.sent_at?.at ? new Date(h.sent_at.at) : null;
  const ref = h.reference?.text;

  if (i.decision?.yes === true)
    return { ...base, code: "approved", headline: "The insurer says it is approved.", next: "Ask the hospital desk to confirm and start the discharge.", whoActs: "family", evidence: ids(i.decision) };

  if (i.received?.yes === false) {
    if (resentSince(facts))
      return {
        ...base, code: "resent", whoActs: "claimbuddy",
        headline: `The hospital sent the request again${h.resend!.at ? ` ${when(h.resend!)}` : ""}.`,
        next: "Next we check with the insurer that it has arrived. The three hours start when it does.",
        evidence: ids(h.resend, i.received),
      };
    if (h.sent?.yes === true)
      return {
        ...base, code: "sent_not_received", whoActs: "hospital",
        headline: "The hospital says it sent the request. The insurer says it has not arrived.",
        next: `Ask the hospital desk to send it again${ref ? ` and quote reference ${ref}` : ""}, and to note the time it was sent.`,
        conflict: `Hospital: sent${sentAt ? ` ${when(h.sent_at!)}` : ""}. Insurer: not received.`,
        evidence: ids(h.sent, h.sent_at, h.reference, i.received),
      };
    if (h.sent?.yes === false) return notSent(facts);
    return {
      ...base, code: "one_side_only", whoActs: "hospital", headline: "The insurer has not received the discharge request.",
      next: "Ask the hospital desk whether it has been sent.", evidence: ids(i.received),
    };
  }

  if (i.received?.yes === true) {
    const receivedAt = i.received_at?.at ? new Date(i.received_at.at) : null;
    const clock = receivedAt && {
      startedAt: receivedAt,
      dueAt: new Date(receivedAt.getTime() + APPROVAL_HOURS * 3_600_000),
      estimated: i.received_at?.timeBasis === "relative",
    };
    const conflict =
      h.sent?.yes === false ? "Hospital: not sent. Insurer: received."
      : receivedAt && sentAt && receivedAt.getTime() < sentAt.getTime() - 10 * 60_000
        ? `Insurer: received ${when(i.received_at!)}. Hospital: sent later, ${when(h.sent_at!)}.`
        : null;
    const evidence = ids(i.received, i.received_at, i.waiting_for, i.decision_by, h.sent, h.sent_at);
    const late = !!clock && now >= clock.dueAt;

    if (i.waiting_for?.yes && i.waiting_for.from === "family")
      return {
        code: "waiting_for_paper", clock, conflict, evidence, whoActs: "family",
        headline: `The insurer is waiting for you to send: ${paperName(i.waiting_for)}.`,
        next: "Send it as soon as you can, and note the time. The insurer says this is what is holding up the approval.",
      };
    if (i.waiting_for?.text && i.waiting_for.yes !== false)
      return {
        code: "waiting_for_paper", clock, conflict, evidence, whoActs: "hospital",
        headline: `The insurer is waiting for: ${i.waiting_for.text}.`,
        next: late
          ? "Ask the hospital desk to send it now. More than three hours have passed since the insurer received the request, so also ask the insurer when it first asked for this."
          : "Ask the hospital desk to send it now, and to note the time.",
      };
    if (!clock)
      return { code: "clock_unknown", clock: null, conflict, evidence, whoActs: "claimbuddy", headline: "The insurer has the request, but did not say when it arrived.", next: "We need the time it arrived to know when the three hours end." };
    if (late)
      return { code: "late", clock, conflict, evidence, whoActs: "insurer", headline: "The insurer has had the request for more than three hours.", next: "Ask the insurer for a decision now. Keep the bill for any extra hours in hospital." };
    // They may have named an earlier time themselves. That is the one we hold them to.
    const by = i.decision_by?.at ? new Date(i.decision_by.at) : null, said = by && by > now ? `It says it will decide by ${formatTime(by)}. Under the rules, the` : "The";
    return { code: "clock_running", clock, conflict, evidence, whoActs: "insurer", headline: "The insurer has the request and the three hours are running.", next: `${said} approval is due by ${formatTime(clock.dueAt)}. There is nothing you need to send.` };
  }

  if (h.sent?.yes === false) return notSent(facts);
  if (h.sent?.yes === true)
    return { ...base, code: "one_side_only", whoActs: "claimbuddy", headline: `The hospital says it sent the request${sentAt ? ` ${when(h.sent_at!)}` : ""}.`, next: "Next we ask the insurer whether it arrived.", evidence: ids(h.sent, h.sent_at, h.reference) };
  const later = (["hospital", "insurer"] as const).find((d) => facts[d].callback?.at);
  if (later) {
    const f = facts[later].callback!;
    return { ...base, code: "call_later", whoActs: "claimbuddy", headline: `The ${later} asked us to call back at ${formatTime(new Date(f.at!))}.`, next: "Approve another call around then.", evidence: ids(f) };
  }
  return { ...base, code: "nothing_yet", whoActs: "family", headline: "We have not heard from either desk yet.", next: "Approve the calls and we will ring the hospital and the insurer.", evidence: [] };
}

/** How the three hours went, also after the approval came. Null if we do not know when the insurer got the request. */
export function delayOf({ insurer: i }: Facts, now: Date) {
  if (i.received?.yes !== true || !i.received_at?.at) return null;
  const startedAt = new Date(i.received_at.at), dueAt = new Date(startedAt.getTime() + APPROVAL_HOURS * 3_600_000);
  const approvedAt = i.decision?.yes === true ? i.decision.saidAt : null;
  return { startedAt, dueAt, estimated: i.received_at.timeBasis === "relative", approvedAt, late: (approvedAt ?? now) > dueAt };
}

const paperName = (f: Fact) => f.text ?? "a paper they did not name";

function notSent({ hospital: h, insurer: i }: Facts): Finding {
  const by = h.send_by?.at ? formatTime(new Date(h.send_by.at)) : null;
  const also = i.waiting_for?.yes && i.waiting_for.text ? ` The insurer will also need: ${i.waiting_for.text}.` : "";
  const evidence = ids(h.sent, h.missing, h.send_by, i.received, i.waiting_for);
  const base = { code: "not_sent" as const, clock: null, conflict: null, evidence };
  if (h.missing?.from === "family")
    return {
      ...base, whoActs: "family", headline: `The hospital needs this from you: ${paperName(h.missing)}.`,
      next: `Give it to the hospital's insurance desk now. They cannot send the request without it.${by ? ` They said it would go by ${by}.` : ""}${also}`,
    };
  const missing = h.missing?.text ? `Still missing: ${h.missing.text}. ` : "";
  return {
    ...base, whoActs: h.missing?.from === "insurer" ? "insurer" : "hospital", headline: "The hospital has not sent the request yet.",
    next: missing + (by ? `They promised to send it by ${by}.` : "Ask the desk for a time it will be sent.") + also,
  };
}
