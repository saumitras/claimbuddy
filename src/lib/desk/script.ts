import type { Desk, Topic } from "@/lib/case/events";
import { daysPromised, resentSince, type DeskFacts, type Facts } from "@/lib/case/facts";
import type { Firm } from "@/lib/case/hound";
import { formatDate } from "@/lib/claim/dates";
import { formatTime } from "@/lib/case/time";

/** Ask at most twice about one thing, then move on. */
const MAX_ASKS = 2;
/** In Hound mode we ask once more, but a call still has to end. */
const FIRM_ASKS = 3, FIRM_TOTAL = 12;
/** Answers that change with time. On a new call we ask again instead of repeating what they said last time. */
const MOVES: Topic[] = ["decision", "waiting_for", "decision_by", "missing", "send_by", "resend", "callback", "check_reference", "resend_to"];

export type Step = { topic: Topic; ask: string } | { topic: null; ask: string; /** Set while the details are read back. The goodbye goes out only once they have answered. */ bye?: string; /** What was read back, and which details it held. */ read?: { text: string; details: { topic: Topic; detail: string }[] } };
/** What the voice agent sees as the topic while the details are read back. It may hang up only on "none". */
export const CONFIRM = "confirm", WHICH = "which_detail";
export const topicFor = (s: Step) => s.topic ?? (s.bye ? CONFIRM : "none");

/** What the insurer's desk is asked about a rejected claim. */
export type Rejected = { askProof: boolean; papers: string[]; /** The day the review letter went out. From then on we ask what came of it. */ sentOn?: string | null };

/**
 * Decides the next question for a desk. It uses the other desk's answers too, so two
 * calls running at the same time can move the file between them.
 */
export function nextStep(desk: Desk, all: Facts, rejected: Rejected | null = null, firm: Firm | null = null): Step {
  const facts = { ...all, [desk]: upToDate(all[desk], !!rejected?.sentOn) }, mine = facts[desk], max = firm ? FIRM_ASKS : MAX_ASKS;
  const asked = Object.values(mine.asked).reduce((n, x) => n + x, 0);
  // The first question of the call opens with what they still owe us.
  const press = firm?.line && !asked ? `${firm.line} ` : "";
  if (mine.refused && firm && !mine.senior && !mine.asked.senior) return { topic: "senior", ask: "Say plainly that the family cannot drop this. Then ask: Who can answer for this claim, and how do we reach that person now?" };
  if (mine.refused) return { topic: null, ask: "Accept that they cannot share details. Ask what the family should bring or do, thank them and end the call." };
  if (!rejected && desk === "insurer" && resentSince(all) && (mine.asked.received ?? 0) < MAX_ASKS + 2)
    return { topic: "received", ask: `${press}The hospital has just sent it again. Could you check whether it has arrived now?` };
  // Someone who sends us to the manager will not tell us more about that question, so we ask for the manager.
  const handed: Topic[] = firm && desk === "insurer" && mine.decision?.yes !== true ? mine.handed.filter((t) => t !== "owner" && t !== "senior") : [];
  const open = (t: Topic) => !mine[t] && (mine.asked[t] ?? 0) < max && (STILL_ASK.includes(t) || !handed.includes(t));
  if (handed.length && asked < FIRM_TOTAL && open("senior")) return { topic: "senior", ask: whoIs(mine, "senior") ?? "Say that you will speak to that person. Then ask: What is their name, and on which number do we reach them now?" };
  const again = (t: Topic) => ((mine.asked[t] ?? 0) === 0 ? "" : firm ? "That was not an answer. Say so in a few words, then ask again: " : "They did not answer clearly. Politely say it will take only a minute, then ask once more: ");
  const list = rejected?.sentOn ? chasing(facts, rejected.sentOn) : rejected ? rejection(facts, rejected) : desk === "hospital" ? hospital(facts) : insurer(facts);
  if (firm && desk === "insurer" && mine.decision?.yes !== true) list.push(...pressing(firm, !!rejected));
  if (!firm || asked < FIRM_TOTAL) for (const [topic, ask] of list) if (open(topic)) return { topic, ask: (firm && whoIs(mine, topic)) || again(topic) + press + ((firm && FIRMLY[topic]) || ask) };
  // They gave us nothing at all, so at least leave with a time to try again.
  if (!hasFacts(mine) && (mine.asked.callback ?? 0) === 0) return { topic: "callback", ask: firm ? "Say that the family still has no answer. Then ask: At what clock time today will someone answer us?" : "Accept that they are busy. At what clock time should we call back?" };
  const done = mine.decision?.yes === true, by = mine.decision_by?.at && formatTime(new Date(mine.decision_by.at));
  const end = firm && !done ? `say that we will call again ${by ? `soon after ${by}` : firm.again} if it is not done, thank them and end the call.` : "thank them and end the call.";
  const details = readBack(desk, facts, !!rejected?.sentOn), bye = end[0]!.toUpperCase() + end.slice(1);
  if (details === NOTHING) return { topic: null, ask: `Say that you could not get the details today. Then ${end}` };
  return { topic: null, bye, read: { text: details, details: readTopics(desk, facts) }, ask: `Read this back: "${details}" Then ask only: Is all of this right? Stop there and wait for the answer. Do not thank them or say goodbye yet.` };
}

/** What still holds from earlier calls. "Not approved yet" from this morning is a question again, and "it has arrived" is not. */
function upToDate(d: DeskFacts, chase: boolean): DeskFacts {
  const out = { ...d }, old = (t: Topic) => !!out[t] && out[t]!.eventId < d.since;
  if (old("received") && out.received!.yes === false) delete out.received;
  if (old("sent") && out.sent!.yes === false) delete out.sent;
  for (const t of chase ? [...MOVES, "review_by" as const] : MOVES) if (old(t) && !(t === "decision" && out.decision!.yes === true)) delete out[t];
  return out;
}
const hasFacts = (d: DeskFacts) => Object.keys(d).some((k) => k !== "asked" && k !== "refused" && k !== "callback" && k !== "since" && k !== "handed" && k !== "self");
/** A yes or a no is worth asking for again, even after "talk to my manager". */
const STILL_ASK: Topic[] = ["received", "decision", "owner", "senior"];
/** They told us who, but gave no name. */
function whoIs(d: DeskFacts, t: Topic): string | null {
  if (t !== "owner" && t !== "senior") return null;
  if (d.self.includes(t)) return t === "owner" ? "Say that the family needs to know whom it spoke to. Then ask: What is your own name, please?" : "Say that the family also needs someone above them, in case it is not done in time. Then ask: What is the name of your senior, and on which number do we reach them?";
  if (d.handed.includes(t)) return "What is that person's name" + (t === "senior" ? ", and on which number do we reach them?" : "?");
  return null;
}

/** The same questions without the cushions. */
const FIRMLY: Partial<Record<Topic, string>> = {
  decision: "Has the claim been approved? We need a yes or a no.",
  waiting_for: "Then what exactly is holding it up? Name the paper, or the person it is with.",
  decision_by: "By what clock time will it be decided? The family needs a time, not \"soon\".",
  review_by: "Within how many days will the family have a decision in writing? We need a number.",
};
/** Each call asks for more than the last: a name, then the senior, then a complaint number. */
function pressing(f: Firm, rejected: boolean): Q[] {
  const q: Q[] = [["owner", "Who is handling this file? Please give the name."]];
  if (f.rung >= 2) q.push(["senior", "Who is the senior person who can decide this today, and how do we reach them?"]);
  if (f.rung >= 3) q.push(["complaint", `Please register a complaint about this ${rejected ? "claim" : "delay"} now, and read out the complaint number.`]);
  return q;
}

type Q = [Topic, string];

function hospital({ hospital: h, insurer: i }: Facts): Q[] {
  if (h.sent?.yes === false)
    return [["missing", "What is still missing before the discharge request can be sent, and who has to give it?"], ["send_by", "By what clock time will it be sent?"]];
  if (h.sent?.yes !== true) return [["sent", "Have the final bill and discharge summary been sent to the insurer?"]];
  const q: Q[] = [["sent_at", "At what clock time was it sent?"], ["reference", "What is the claim or reference number?"]];
  if (i.received?.yes === false) q.push(["resend", "The insurer says it has not arrived. Could you send it again now, and tell me the clock time when it is sent?"]);
  if (i.waiting_for?.text && i.waiting_for.yes !== false) q.push(["send_by", `The insurer says it is waiting for ${i.waiting_for.text}. By what clock time can you send that?`]);
  return q;
}

function rejection({ insurer: i }: Facts, r: Rejected): Q[] {
  const q: Q[] = [["reject_reason", "Which clause of the policy is this rejection based on?"]];
  if (r.askProof) q.push(["reject_proof", "Which medical record shows that the illness began before the policy, and what is its date?"]);
  if (r.papers.length) q.push(["reject_papers", `The letter says this was not submitted: ${r.papers.join(" and ")}. Is anything else missing from the file?`]);
  q.push(["review", "If the family writes to you with its answers, will the claim be reviewed again?"]);
  if (i.review?.yes !== false) q.push(["review_to", "Where should the family send that letter?"], ["review_by", "Within how many days will they get a reply?"]);
  return q;
}

/** The letter has gone out. Has it arrived, and what came of it? */
function chasing({ insurer: i }: Facts, sentOn: string): Q[] {
  if (i.received?.yes !== true && i.received?.yes !== false) return [["received", `The family sent you its review letter on ${formatDate(new Date(sentOn))}. Has it reached you?`]];
  if (i.received.yes === false) return [["resend_to", "Where should the family send it again, so that it reaches you?"]];
  const q: Q[] = [["decision", "Has the claim been approved after the review?"]];
  if (i.decision?.yes !== true) q.push(["waiting_for", "Is anything still needed from the family or the hospital?"], ["review_by", "Within how many days will the family get the decision?"]);
  return q;
}

function insurer({ hospital: h, insurer: i }: Facts): Q[] {
  const sent = h.sent_at?.at ? ` at ${formatTime(new Date(h.sent_at.at))}` : "";
  if (i.received?.yes === undefined || i.received.yes === null)
    return [["received", h.sent?.yes ? `The hospital says it sent the final discharge request${sent}. Has it reached you?` : "Have you received the final discharge request from the hospital?"]];
  if (i.received.yes === false) {
    if (h.sent?.yes === false) {
      const by = h.send_by?.at ? ` and expects to by ${formatTime(new Date(h.send_by.at))}` : "";
      return [["waiting_for", `The hospital told us it has not sent it yet${by}. Is there any paper you already know you will need, so that it is not delayed?`]];
    }
    const q: Q[] = [];
    if (h.reference?.text) q.push(["check_reference", `The hospital gave reference number ${h.reference.text}. Can you check that number?`]);
    q.push(["resend_to", "Where should the hospital send it again?"]);
    return q;
  }
  const q: Q[] = [["received_at", "At what clock time did you receive it?"], ["decision", "Has the final approval been given?"]];
  if (i.decision?.yes !== true) q.push(["waiting_for", "Is anything still needed from the hospital or the family?"], ["decision_by", "By what clock time will the decision be given?"]);
  return q;
}

/** The plain question behind each topic, for checking a reply against it. */
export const QUESTION: Record<Topic, string> = {
  sent: "Have the final bill and discharge summary been sent to the insurer?", sent_at: "At what time was it sent?",
  reference: "What is the claim or reference number?", missing: "What is still missing before it can be sent, and who has to give it?", send_by: "By what time will it be sent?",
  resend: "Have you sent it to the insurer again now?", received: "Have you received the final discharge request from the hospital?",
  received_at: "At what time did you receive it?", check_reference: "Can you find this reference number in your system?",
  waiting_for: "Is anything still needed from the hospital or the family?", decision: "Has the final approval been given?",
  decision_by: "By what time will the decision be given?", resend_to: "Where should the hospital send it again?", callback: "At what time should we call back?",
  reject_reason: "Which policy clause is the rejection based on?", reject_proof: "Which medical record shows the illness began before the policy?", reject_papers: "Is anything else missing from the file?",
  review: "Will the claim be reviewed again if the family writes?", review_to: "Where should the letter be sent?", review_by: "Within how many days will they get a reply?",
  owner: "Who is handling this file?", senior: "Who is the senior person who can decide, and how can they be reached?", complaint: "What is the complaint number?",
};

const NOTHING = "I could not get the details today.";
export const IS_IT_RIGHT = "Is everything I just read back right?";
export const WHICH_IS_WRONG = "Which detail is wrong?";
/** What they can correct after the read-back, in words that also finish "What is the right ...?" */
const DETAIL: Partial<Record<Topic, string>> = {
  owner: "name of the person who has the file", senior: "name or number of the senior person", decision_by: "time by which it will be decided", received_at: "time it was received", decision: "answer on whether it is approved",
  sent_at: "time it was sent", send_by: "time by which it will be sent", reference: "reference number", complaint: "complaint number", waiting_for: "paper that is still needed", missing: "paper that is still missing",
  resend_to: "place to send it again", review_to: "place to send the letter", review_by: "number of days for the answer", reject_reason: "reason for the rejection", reject_proof: "medical record", callback: "time to call back",
};
/** The details that were read back, so that a correction can be matched to one of them. */
const readTopics = (desk: Desk, facts: Facts) => (Object.keys(DETAIL) as Topic[]).filter((t) => facts[desk][t]).map((topic) => ({ topic, detail: DETAIL[topic]! }));
export const askAgain = (t: Topic): { topic: Topic; ask: string } =>
  ({ topic: t, ask: t === "decision" ? "Ask only: So has the claim been approved? Yes or no?" : `Ask only: What is the right ${DETAIL[t]}?` });

/** What the desk told us, in fixed words, with times worked out by code. */
export function readBack(desk: Desk, facts: Facts, chase = false): string {
  const f = facts[desk];
  const time = (t: Topic) => {
    const x = f[t];
    if (!x?.at) return "";
    const clock = formatTime(new Date(x.at));
    return x.timeBasis === "relative" ? ` about ${clock}` : ` at ${clock}`;
  };
  const out: string[] = [];
  if (desk === "hospital") {
    if (f.sent) out.push(f.sent.yes ? `The request was sent${time("sent_at")}.` : "The request has not been sent yet.");
    if (f.missing?.text) out.push(`Still missing: ${f.missing.text}${f.missing.from ? `, which ${f.missing.from === "hospital" ? "you have" : `the ${f.missing.from} has`} to give` : ""}.`);
    if (f.send_by?.at) out.push(`It will be sent by ${formatTime(new Date(f.send_by.at))}.`);
    if (f.reference?.text) out.push(`Reference number ${f.reference.text}.`);
    if (f.resend?.yes) out.push(`You sent it again${time("resend")}.`);
  } else {
    if (f.received) out.push(f.received.yes ? `You received the ${chase ? "letter" : "request"}${time("received_at")}.` : `You have not received the ${chase ? "letter" : "request"}.`);
    if (f.decision) out.push(f.decision.yes ? "It is approved." : "It is not approved yet.");
    if (f.waiting_for?.text && f.waiting_for.yes !== false) out.push(`${f.received?.yes === false ? "You will need" : "You are waiting for"}: ${f.waiting_for.text}.`);
    if (f.decision_by?.at && f.decision?.yes !== true) out.push(`You will decide by ${formatTime(new Date(f.decision_by.at))}.`);
    if (f.resend_to?.text) out.push(`It should be sent to: ${f.resend_to.text}.`);
    if (f.reject_reason?.text) out.push(`The rejection is based on: ${f.reject_reason.text}.`);
    if (f.reject_proof?.text) out.push(`The record you rely on is: ${f.reject_proof.text}.`);
    if (f.reject_papers?.text && f.reject_papers.yes !== false) out.push(`Also missing: ${f.reject_papers.text}.`);
    if (f.review) out.push(f.review.yes ? "You will review the claim if the family writes." : "You will not review the claim.");
    if (f.review_to?.text) out.push(`The letter should go to: ${f.review_to.text}.`);
    if (f.review_by?.at) out.push(chase ? `The family will have a decision within ${daysPromised(f.review_by).en}.` : `They will get a reply within ${daysPromised(f.review_by).en} of the letter.`);
    if (f.owner?.text) out.push(`The file is with: ${f.owner.text}.`);
    if (f.senior?.text) out.push(`The senior person is: ${f.senior.text}.`);
    if (f.complaint?.text) out.push(`Complaint number ${f.complaint.text}.`);
  }
  if (f.callback?.at) out.push(`I will note that we should call back at ${formatTime(new Date(f.callback.at))}.`);
  return out.join(" ") || NOTHING;
}
