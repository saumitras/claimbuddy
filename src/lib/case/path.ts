import { checkClaim } from "@/lib/claim/check";
import { compare } from "./compare";
import type { CaseEvent, Desk } from "./events";
import type { Kind } from "./kind";
import { readFacts } from "./facts";
import { readyOf } from "./stay";

/** The steps a claim goes through, and whose hands it is in. Drawn on every case. */
export type Step = { name: string; holder: "family" | Desk | "claimbuddy"; state: "done" | "now" | "stuck" | "next" };

export function pathOf(kind: Kind, events: CaseEvent[], now: Date): Step[] {
  const steps = (list: [string, Step["holder"], boolean][], stuck = false): Step[] => {
    const at = list.findIndex((s) => !s[2]);
    return list.map(([name, holder], i) => ({ name, holder, state: at === -1 || i < at ? "done" : i === at ? (stuck ? "stuck" : "now") : "next" }));
  };
  if (kind === "new") return steps([["Tell us what happened", "family", false], ["Add the papers", "family", false], ["We find who is holding it up", "claimbuddy", false]]);
  if (kind === "stay") {
    const r = readyOf(events), has = (...k: string[]) => k.every((x) => r.list.some((n) => n.need.kind === x && n.papers.length)), paid = events.some((e) => e.body.type === "outcome.told" && e.body.result === "paid");
    // Each step is about its own papers, so a late health card does not hide what is already here.
    const list: [string, Step["holder"], boolean][] = [["Card and policy", "family", has("health_card", "policy")], ["Reports and receipts", "family", has("test_report", "receipt")], ["Final bill and summary", "family", has("final_bill", "discharge_summary")], ["Claim paid", "insurer", paid]];
    const at = list.findIndex((s) => !s[2]);
    return list.map(([name, holder, done], i) => ({ name, holder, state: done || paid ? "done" : i === at ? "now" : "next" }));
  }
  if (kind === "discharge") {
    const facts = readFacts(events), f = compare(facts, now), got = facts.insurer.received?.yes === true || f.code === "approved";
    const sent = got || facts.hospital.sent?.yes === true;
    // A stuck step is with whoever has to act next, which is not always the one the step is named after.
    return steps([["Hospital sends the request", "hospital", sent], ["Insurer receives it", "insurer", got], ["Insurer approves", "insurer", f.code === "approved"], ["Patient goes home", "family", false]], ["late", "sent_not_received", "waiting_for_paper"].includes(f.code)).map((s) => (s.state === "stuck" ? { ...s, holder: f.whoActs } : s));
  }
  const { letter, checks } = checkClaim(events);
  const sent = events.some((e) => e.body.type === "letter.sent" && e.body.kind === "review"), outcome = events.findLast((e) => e.body.type === "outcome.told")?.body;
  const paid = outcome?.type === "outcome.told" && outcome.result === "paid";
  const settled = checks.length > 0 && !checks.some((c) => c.verdict === "need_answer" || c.verdict === "need_policy" || c.verdict === "missing_paper");
  return steps([["Letter read", "family", !!letter], [checks.length && !settled ? "Complete the answers" : "Reasons checked", checks.length && !settled ? "family" : "claimbuddy", settled || sent], ["Review letter sent", "family", sent], ["Insurer answers", "insurer", !!outcome], paid ? ["Claim paid", "insurer", true] : ["Ombudsman, if needed", "family", events.some((e) => e.body.type === "letter.sent" && e.body.kind === "ombudsman")]]);
}
