import type { Kind } from "@/lib/case/kind";
import { delayOf } from "@/lib/case/compare";
import type { CaseEvent, LetterKind } from "@/lib/case/events";
import { readFacts } from "@/lib/case/facts";
import { papersIn } from "@/lib/case/status";
import { formatTime, span } from "@/lib/case/time";
import { checkClaim, othersPapers, RULEBOOK, type Check } from "./check";
import { addMonths, formatDate, rupees } from "./dates";

export const LETTER: Record<LetterKind, { name: string; to: string; about: string }> = {
  review: { name: "Review letter", to: "The insurer's Grievance Officer", about: "Asks the insurer to look at the rejection again, with an answer to each reason." },
  delay: { name: "Delay complaint", to: "The insurer's Grievance Officer", about: "For a discharge approval that took more than three hours, with the extra charges." },
  ombudsman: { name: "Ombudsman complaint", to: "The Insurance Ombudsman", about: "If the insurer refuses again, or does not answer within one month." },
};
type Names = { patientName: string; hospitalName: string; insurerName: string; claimNumber: string | null };

/** Which letters fit a case, and whether it is time for them. */
export function lettersFor(kind: Kind, events: CaseEvent[], now: Date): { kind: LetterKind; ready: boolean; why: string }[] {
  if (kind === "new" || kind === "stay") return [];
  if (kind === "discharge") return [{ kind: "delay", ready: !!delayOf(readFacts(events), now)?.late, why: "You can write this if the insurer takes more than three hours after it gets the request." }];
  const sent = events.findLast((e) => e.body.type === "letter.sent" && e.body.kind === "review")?.body, outcome = events.findLast((e) => e.body.type === "outcome.told")?.body;
  const refused = outcome?.type === "outcome.told" && outcome.result !== "paid", silent = sent?.type === "letter.sent" && !outcome && now >= addMonths(new Date(sent.on), 1);
  return [{ kind: "review", ready: checkClaim(events).checks.length > 0, why: "Add the rejection letter first, so we can answer its reasons." }, { kind: "ombudsman", ready: refused || silent, why: "This comes after the insurer refuses again, or does not answer your review letter in one month." }];
}

/** Letters are filled in from the case by code. Every date, amount and clause in them is one we can point to. */
export function writeLetter(kind: LetterKind, c: Names, events: CaseEvent[], today: Date): string {
  const papers = papersIn(events), field = (k: string) => papers.find((p) => !othersPapers(events)[p.fileId] && p.paper.fields[k] && !p.paper.unsure.includes(k))?.paper.fields[k];
  const { checks, facts } = checkClaim(events);
  const about = [`Patient: ${c.patientName || "[patient's name]"}`, `Policy number: ${field("policy_number") ?? "[policy number]"}`, `Claim number: ${c.claimNumber ?? field("claim_number") ?? "[claim number]"}`, c.hospitalName && `Hospital: ${c.hospitalName}`, facts.claimed && kind !== "delay" && `Amount claimed: ${rupees(facts.claimed.value)}`].filter(Boolean).join("\n");
  const sign = "Yours sincerely,\n\n[your name]\n[your phone number and address]";
  const date = formatDate(today);
  const insurer = c.insurerName || "[insurance company]";

  if (kind === "delay") {
    const all = readFacts(events), h = all.hospital, i = all.insurer, t = delayOf(all, today);
    const lines = [
      h.sent_at?.at && `The hospital says it sent the final discharge request at ${formatTime(new Date(h.sent_at.at))}${h.reference?.text ? `, reference number ${h.reference.text}` : ""}.`,
      t && `Your desk told us it received the request ${t.estimated ? "at about" : "at"} ${formatTime(t.startedAt)}. The three hours ended at ${formatTime(t.dueAt)}.`,
      t?.approvedAt && t.late && `Your desk told us of the approval at ${formatTime(t.approvedAt)}, ${span(t.approvedAt.getTime() - t.dueAt.getTime())} late.`,
      t && !t.approvedAt && t.late && `At ${formatTime(today)} there was still no final decision.`,
      i.waiting_for?.text && `Your desk said it was waiting for: ${i.waiting_for.text}.`,
    ].filter(Boolean).join("\n");
    return `${date}\n\nTo\nThe Grievance Officer\n${insurer}\n\nSubject: Final discharge approval not given within three hours\n\n${about}\n\nDear Sir or Madam,\n\nThe patient was ready to leave hospital and had to wait for your final approval.\n\n${lines || "[write when the hospital sent the request and when you were told it arrived]"}\n\n${RULEBOOK.threeHours.text} (${RULEBOOK.threeHours.from}.)\n\n${facts.extraCharges ? `The hospital charged ${rupees(facts.extraCharges)} extra because of the wait. Please pay this amount.` : "If the hospital charges extra because of the wait, please pay that amount."}\n\n${t?.approvedAt ? "Please reply" : "Please give the final approval now, and reply"} in writing with the times recorded on your side.\n\n${sign}`;
  }

  const reasons = checks.map((k, n) => `${n + 1}. You wrote: "${k.words}"${k.clauseQuoted ? ` (clause ${k.clauseQuoted.replace(/^clause\s*/i, "")})` : ""}\n${answer(k)}`).join("\n\n");
  const others = othersPapers(events), enclosed = [...new Set(papers.filter((p) => !others[p.fileId] && !checks.some((k) => k.papers.some((x) => x.fileId === p.fileId))).map((p) => ({ rejection_letter: "Your rejection letter", policy: "The policy", discharge_summary: "Discharge summary", final_bill: "Hospital bill", prescription: "Prescriptions" } as Record<string, string>)[p.paper.kind]).filter(Boolean)), ...checks.flatMap((k) => k.papers.filter((p) => p.fileId).map((p) => p.name))];
  const letterDate = facts.letterDate ? ` dated ${formatDate(facts.letterDate.value)}` : "";
  const list = enclosed.length ? `\n\nEnclosed:\n${enclosed.map((x) => `- ${x}`).join("\n")}` : "";
  if (kind === "review")
    return `${date}\n\nTo\nThe Grievance Officer\n${insurer}\n\nSubject: Please review the rejected claim\n\n${about}\n\nDear Sir or Madam,\n\nYour letter${letterDate} rejects this claim. I ask you to review it. My answer to each reason is below.\n\n${reasons || "[the insurer's reasons and your answers]"}\n\nPlease also send me:\n- the decision of your claims review committee on this claim\n- the records you relied on for each reason\n\n${RULEBOOK.review.text} (${RULEBOOK.review.from}.)\n\nIf I do not get a reply within one month, I will go to the Insurance Ombudsman.\n\n${sign}${list}`;

  const sent = events.findLast((e) => e.body.type === "letter.sent" && e.body.kind === "review")?.body;
  const outcome = events.findLast((e) => e.body.type === "outcome.told")?.body;
  const story = `${sent?.type === "letter.sent" ? `I wrote to the insurer on ${formatDate(new Date(sent.on))} and asked for a review.` : "[I wrote to the insurer on ... and asked for a review.]"} ${outcome?.type === "outcome.told" && outcome.result !== "paid" ? (outcome.result === "refused" ? "It refused again." : `It agreed to pay only a part${outcome.amount ? `, ${rupees(outcome.amount)}` : ""}.`) : "It did not reply within one month."}`;
  return `${date}\n\nTo\nThe Insurance Ombudsman\n[the office for your area, listed at cioins.co.in]\n\nSubject: Complaint against ${insurer} about a rejected health claim\n\n${about}\n\nDear Sir or Madam,\n\n${insurer} rejected this claim${letterDate ? ` in its letter${letterDate}` : ""}. ${story}\n\nThe insurer's reasons and my answers:\n\n${reasons || "[the insurer's reasons and your answers]"}\n\nI ask you to direct the insurer to pay the claim${facts.claimed ? ` of ${rupees(facts.claimed.value)}` : ""}. This matter is not before any court or consumer commission.\n\n${sign}${list}`;
}

function answer(k: Check): string {
  const w = Object.fromEntries(k.working.map((x) => [x.label, x.value]));
  const quote = k.quotes.find((q) => q.rule !== "quoted") ?? k.quotes[0];
  const clause = quote ? ` Clause ${quote.clause.number} of the policy says: "${quote.key}"` : "";
  switch (k.verdict) {
    case "strong":
      if (k.rules.includes("moratorium")) return `The first policy started on ${w["First policy started"]} and the patient was admitted on ${w.Admitted}. That is ${w["Covered for"]} of cover. ${RULEBOOK.moratorium.text} (${RULEBOOK.moratorium.from}.)${clause}`;
      if (k.kind === "papers_missing") return `These papers are enclosed: ${k.papers.map((p) => p.name).join(", ")}.`;
      if (k.kind === "room_rent") return `The policy allows ${w["Limit in the policy"]} and the hospital charged ${w["Hospital charged"]}. This is within the limit.${clause}`;
      if (w["Waiting period in the policy"] && /accident/i.test(k.why.en)) return `The treatment was needed because of an accident, so this waiting period does not apply.${clause}`;
      return `The first policy started on ${w["First policy started"]} and the patient was admitted on ${w.Admitted}, after ${w["Covered for"]}. The waiting period of ${w["Waiting period in the policy"]} was already over.${clause}`;
    case "missing_paper": return `${RULEBOOK.papers.text} (${RULEBOOK.papers.from}.) Please collect ${k.papers.filter((p) => !p.fileId).map((p) => p.name).join(", ")} from the hospital. I have also asked the hospital for a copy.`;
    case "arguable":
      if (k.kind === "room_rent") return `A room above the limit allows a smaller payment. It does not allow you to refuse the whole claim. Please pay the rest and send a written breakup of every deduction.${clause}`;
      if (k.kind === "papers_missing") return "Your letter does not say which papers are missing. Please send me the list. " + RULEBOOK.papers.text;
      if (k.kind === "specific_waiting") return `The illness treated is not in the list this waiting period applies to. Please tell me which line you rely on.${clause}`;
      return "The illness was not known before the policy began. Please send me the medical record you rely on.";
    default: return "Please send me the exact policy term and the record you rely on for this reason.";
  }
}
