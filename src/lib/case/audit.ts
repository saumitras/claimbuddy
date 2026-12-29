import type { CaseEvent } from "./events";
import { hasContent } from "./facts";
import { DEMO_PHONES, HOURS } from "./hound";
import { CALLS_A_DAY } from "./limits";

export type Verdict = "Allowed" | "Stopped" | "Not counted" | "To check" | "Waits for you" | "Deleted";
/** One decision a rule made, and why. Null when no rule was involved. */
export function auditOf(e: CaseEvent, field: (key: string) => string = (k) => k): { verdict: Verdict; reason: string } | null {
  const b = e.body;
  switch (b.type) {
    case "calls.approved": return { verdict: "Allowed", reason: "The family said yes. No call goes out without it." };
    case "call.placed": return { verdict: "Allowed", reason: `Covered by the family's yes, and within ${CALLS_A_DAY.claim} calls a day for this claim.` };
    case "call.answer": return b.kind === "checking" || hasContent(b) ? null : { verdict: "Not counted", reason: "The desk gave no clear time, name, yes or no, so no answer was written down." };
    case "hound.on": return { verdict: "Allowed", reason: DEMO_PHONES ? "Turned on by the family. It rings a demo phone, so it may call at any hour." : `Turned on by the family. It calls only between ${HOURS.from} and ${HOURS.to}.` };
    case "hound.off": return { verdict: "Stopped", reason: b.why === "family" ? "The family said stop, so no more calls go out." : "It ends by itself, so it cannot be left running." };
    case "paper.read": return b.paper.unsure.length ? { verdict: "To check", reason: `Not clear enough to use: ${b.paper.unsure.map(field).join(", ")}. Left out until the family checks.` } : null;
    case "letter.made": return b.edited ? null : { verdict: "Waits for you", reason: "Nothing is sent to the insurer from here. The family reads it and sends it." };
    case "social.posted": return { verdict: "Allowed", reason: "The family read the post and put it up themselves." };
    case "papers.deleted": return b.count ? { verdict: "Deleted", reason: "The family asked. The files and what we read from them are gone." } : null;
    default: return null;
  }
}
