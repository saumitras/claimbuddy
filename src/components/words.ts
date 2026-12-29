import type { CaseEvent, Desk, FactKey, LetterKind, Topic } from "@/lib/case/events";
import { daysPromised, hasContent, SAME_REPLY_MS, type DeskFacts, type Fact } from "@/lib/case/facts";
import { limitName, NETWORK_NAME } from "@/lib/case/social";
import { formatTime } from "@/lib/case/time";
import { formatDate, rupees } from "@/lib/claim/dates";
import { LETTER } from "@/lib/claim/letters";
import { FIELD, PAPER_NAME, titleOf, type Field, type Paper } from "@/lib/chat/papers";

export { PAPER_NAME, titleOf };

export const KIND = { new: "New", stay: "Hospital stay", discharge: "Stuck at discharge", rejected: "Rejected claim" } as const;
export const patientOf = (c: { patientName: string }) => c.patientName || "Patient not named yet";
export const CALL_OUTCOME = { talked: "Answered", voicemail: "Voicemail", no_answer: "Not picked up", failed: "Did not go through" } as const;
export const length = (s: number) => (s < 60 ? `${s} sec` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} sec` : ""}`);
export type LetterNow = { letterId: string; kind: LetterKind; text: string; edited: boolean; at: Date; sentOn: string | null };
/** The latest version of each kind of letter. */
export function lettersIn(events: CaseEvent[]): LetterNow[] {
  const out = new Map<LetterKind, LetterNow>();
  for (const { at, body: b } of events) {
    if (b.type === "letter.made") out.set(b.kind, { letterId: b.letterId, kind: b.kind, text: b.text, edited: b.edited, at, sentOn: null });
    if (b.type === "letter.sent" && out.get(b.kind)?.letterId === b.letterId) out.get(b.kind)!.sentOn = b.on;
  }
  return [...out.values()];
}
export const DESK: Record<Desk, string> = { hospital: "Hospital", insurer: "Insurer" };

const LABEL: Record<Topic, string> = {
  sent: "Sent to the insurer", sent_at: "Time sent", reference: "Reference number", missing: "Still missing", send_by: "Will send by",
  resend: "Sent again", received: "Request received", received_at: "Time received", check_reference: "Found the number",
  waiting_for: "Waiting for", decision: "Approved", decision_by: "Will decide by", resend_to: "Send again to", callback: "Call back at",
  reject_reason: "Rejected under", reject_proof: "Record it relies on", reject_papers: "Also missing", review: "Will review again", review_to: "Send the letter to", review_by: "Reply by",
  owner: "Handled by", senior: "Their senior", complaint: "Complaint number",
};
const ORDER = Object.keys(LABEL) as Topic[];

export function value(f: Pick<Fact, "at" | "text" | "yes" | "timeBasis" | "from"> & { topic?: Topic; saidAt?: Date }) {
  if (f.at && f.saidAt && f.topic === "review_by") return `Within ${daysPromised({ at: f.at, saidAt: f.saidAt }).en} of the letter`;
  if (f.at) return `${f.timeBasis === "relative" ? "About " : ""}${formatTime(new Date(f.at))}`;
  const who = f.from && (f.from === "family" ? "you" : `the ${f.from}`);
  if (f.text) return who ? `${f.text}, from ${who}` : f.text;
  if (who) return `To be given by ${who}`;
  return f.yes === null ? "" : f.yes ? "Yes" : "No";
}

export const factRows = (d: DeskFacts) =>
  ORDER.flatMap((t) => { const f = d[t]; return f ? [{ topic: t, label: LABEL[t], value: (t === "waiting_for" || t === "reject_papers") && f.yes === false ? "Nothing" : value(f), said: f.said }] : []; });

const UNCLEAR = { dodged: "No clear answer", refused: "Would not say", blamed_other: "Pointed to the other side", checking: "Looking it up", asked_for_paper: "Asked for a paper", answered: "", gave_time: "" };

/** Hides the first piece of a reply when the rest of it follows straight away. */
export const isFragment = (e: CaseEvent, next: CaseEvent | undefined) =>
  e.body.type === "call.answer" && !hasContent(e.body) && next?.body.type === "call.answer" && next.body.callId === e.body.callId &&
  next.body.topic === e.body.topic && next.at.getTime() - e.at.getTime() < SAME_REPLY_MS;

export const fieldRows = (p: Paper) => (Object.keys(FIELD) as Field[]).filter((k) => p.fields[k] && k !== "title").map((k) => ({ key: k, label: FIELD[k], value: p.fields[k]!, unsure: p.unsure.includes(k) }));
const CHANGED: Record<string, string> = { patientName: "patient", hospitalName: "hospital", insurerName: "insurer", claimNumber: "claim number" };
export const known = (name: string) => name || "Not known yet";

const FACT: Record<FactKey, string> = { covered_since: "when the first policy started", admitted_on: "the admission date", had_before: "if the illness was known before the policy", accident: "if it was an accident", room_rent: "the room rent for a day", extra_charges: "the extra hospital charges" };
const ANSWER: Record<string, string> = { yes: "Yes", no: "No", not_sure: "Not sure" };

export function describe(e: CaseEvent): { title: string; quote?: string; desk?: Desk; fileId?: string } {
  const b = e.body;
  switch (b.type) {
    case "case.opened": return { title: "Case started", quote: b.summary };
    case "message.received": return { title: b.voice ? "Voice note from the family" : "Message from the family", quote: b.text, fileId: b.voice ? b.fileId : undefined };
    case "message.sent": return { title: "We told the family", quote: b.text };
    case "paper.read": return { title: `Paper received: ${titleOf(b.paper)}` };
    case "case.updated": return { title: `Added to the case${b.fromPaper ? " from a paper" : ""}: ${Object.entries(b.changes).map(([k, v]) => `${CHANGED[k] ?? k} ${v}`).join(", ")}` };
    case "kind.changed": return { title: { stay: "Keeping the papers of this hospital stay", discharge: "Marked as stuck at discharge", rejected: "Marked as rejected" }[b.to] };
    case "papers.deleted": return { title: b.count ? `The family deleted ${b.count === 1 ? "1 paper or voice note" : `${b.count} papers and voice notes`}` : "The family asked to delete papers. There were none" };
    case "letter.read": return { title: `Read the rejection letter: ${b.reasons.length === 1 ? "1 reason" : `${b.reasons.length} reasons`}` };
    case "policy.read": return { title: b.rules.length ? `Read the policy: ${b.pages} pages, ${b.rules.length} rules that matter for claims` : `Read ${b.pages} pages of the policy, but found no rules we can use` };
    case "fact.told": return { title: `You told us: ${FACT[b.key]}`, quote: ANSWER[b.value] ?? b.value };
    case "paper.have": return { title: `You added a paper the insurer asked for: ${b.name}` };
    case "paper.not": return { title: `You said this is not the paper the insurer asked for: ${b.name}` };
    case "letter.made": return { title: `${LETTER[b.kind].name} ${b.edited ? "changed" : "written"}` };
    case "letter.sent": return { title: `You sent the ${LETTER[b.kind].name.toLowerCase()}`, quote: undefined };
    case "outcome.told": return { title: b.result === "paid" ? "The claim was paid" : b.result === "part_paid" ? "The insurer paid a part" : "The insurer refused again", quote: b.amount ? rupees(b.amount) : undefined };
    case "promise.missed": return { title: `The ${b.desk} did not do what it promised by ${formatTime(new Date(b.dueAt))}`, desk: b.desk };
    case "member.added": return { title: `${b.name || "A family member"} was added, and can ${b.role === "approve" ? "approve" : "view"}` };
    case "member.removed": return { title: `${b.name || "A family member"} was removed` };
    case "practice.done": return { title: `Practised a hearing question: ${b.points.filter((p) => p.made).length} of ${b.points.length} points made` };
    case "calls.approved": return { title: `You approved ${b.desks.length === 2 ? "calls to both desks" : `a call to the ${b.desks[0]}`}${b.followUp ? ", and one more call if they miss a promised time" : ""}` };
    case "hound.on": return { title: "Hound mode: we keep phoning the insurer" };
    case "hound.off": return { title: { family: "Hound mode stopped", won: "Hound mode ended: the insurer says yes", refused: "Hound mode ended: the insurer has answered", long: "Hound mode ended by itself after a long time", phone: "Hound mode stopped: we may no longer ring that phone" }[b.why] };
    case "social.limit": return { title: `The insurer gets ${limitName(b.hours)} before you post in public` };
    case "social.saved": return { title: `You changed the post for ${NETWORK_NAME[b.network]}` };
    case "social.posted": return { title: `You posted about the insurer on ${NETWORK_NAME[b.network]}`, quote: b.text };
    case "call.placed": return { title: `Calling the ${b.desk}`, desk: b.desk };
    case "call.answer": if (b.topic === "review_by" && b.at) { const n = Math.round((new Date(b.at).getTime() - e.at.getTime()) / 86_400_000); return { title: `Will reply to the letter within ${n} ${n === 1 ? "day" : "days"}`, quote: b.said, desk: b.desk }; }
      return { title: `${LABEL[b.topic]}: ${value(b) || UNCLEAR[b.kind] || "No clear answer"}`, quote: b.said, desk: b.desk };
    case "call.ended": {
      const how = b.outcome === "talked" ? `finished${b.seconds ? ` after ${b.seconds} seconds` : ""}` : b.outcome === "voicemail" ? "went to voicemail, so nobody has answered yet" : b.outcome === "no_answer" ? "was not picked up" : "did not go through";
      return { title: `The call to the ${b.desk} ${how}`, desk: b.desk };
    }
  }
}
