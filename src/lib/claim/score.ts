import type { Kind } from "@/lib/case/kind";
import { compare } from "@/lib/case/compare";
import type { CaseEvent } from "@/lib/case/events";
import { readFacts } from "@/lib/case/facts";
import { papersIn } from "@/lib/case/status";
import type { PaperKind } from "@/lib/chat/papers";
import { checkClaim, othersPapers, REASON_NAME, type Check, type Verdict } from "./check";

/** Where in the case screen to go to fix something. */
export type Place = "now" | "check" | "papers" | "calls" | "letters";
export type Part = { label: string; got: number; of: number; note: string };
export type Raise = { label: string; points: number; go: Place };
export type Score = { total: number; band: string; tone: Tone; parts: Part[]; raise: Raise[]; cap: string | null };
export type Tone = "good" | "fair" | "low" | "bad";

export const BANDS: { from: number; name: string; tone: Tone }[] = [{ from: 80, name: "Strong", tone: "good" }, { from: 60, name: "Good", tone: "fair" }, { from: 40, name: "Needs work", tone: "low" }, { from: 0, name: "Weak", tone: "bad" }];
const band = (n: number) => BANDS.find((b) => n >= b.from)!;

const WORTH: Record<Verdict, number> = { strong: 1, arguable: 0.6, missing_paper: 0.4, need_answer: 0.3, need_policy: 0.3, cannot_check: 0.3, insurer_right: 0 };
/** One standing reason is enough to refuse a claim, so the weakest reason limits the whole score. */
const LIMIT: Record<Verdict, number> = { strong: 100, arguable: 80, missing_paper: 60, need_answer: 50, need_policy: 50, cannot_check: 50, insurer_right: 20 };

/** How ready a claim is, out of 100. Added up by code from what is in the case. It is not the chance of winning. */
export function scoreCase(kind: Kind, events: CaseEvent[], now: Date): Score | null {
  if (kind === "new" || kind === "stay") return null;
  return kind === "discharge" ? discharge(events, now) : rejected(events);
}

const finish = (parts: Part[], raise: Raise[], limit = 100, cap: string | null = null): Score => {
  const total = Math.min(limit, Math.round(parts.reduce((s, p) => s + p.got, 0)));
  const b = band(total);
  return { total, band: b.name, tone: b.tone, parts, cap: total === limit && limit < 100 ? cap : null, raise: raise.filter((r) => r.points > 0).sort((a, b) => b.points - a.points).slice(0, 4) };
};

function discharge(events: CaseEvent[], now: Date): Score {
  const facts = readFacts(events), f = compare(facts, now), { hospital: h, insurer: i } = facts;
  const has = (k: PaperKind) => papersIn(events).some((p) => p.paper.kind === k);
  const approved = f.code === "approved";
  const got = i.received?.yes === true || approved, sent = h.sent?.yes === true || h.resend?.yes === true || got;
  const open = i.waiting_for?.yes === true || !!h.missing;
  const clear = approved || (got && i.waiting_for?.yes === false);
  const agree = approved || (!!h.sent && !!i.received && !f.conflict && h.sent.yes === i.received.yes);
  const parts: Part[] = [
    { label: "The hospital sent the request", of: 20, got: sent ? 20 : 0, note: sent ? "Yes" : h.sent ? "Not yet" : "Not known yet" },
    { label: "There is proof of sending", of: 10, got: (h.sent_at || h.resend?.at ? 5 : 0) + (h.reference ? 5 : 0), note: [h.sent_at || h.resend?.at ? "time" : "", h.reference ? "reference number" : ""].filter(Boolean).join(" and ") || "No time or number yet" },
    { label: "The insurer has it", of: 20, got: got ? 20 : 0, note: got ? "Yes" : i.received ? "It says no" : "Not known yet" },
    { label: "Nothing is missing", of: 15, got: clear ? 15 : 0, note: clear ? "Nothing asked for" : open ? "A paper is missing" : "Not known yet" },
    { label: "Both desks agree", of: 10, got: agree ? 10 : 0, note: agree ? "Yes" : f.conflict ? "They contradict each other" : "Not known yet" },
    { label: "Papers in the case", of: 5, got: (has("health_card") ? 3 : 0) + (has("final_bill") ? 2 : 0), note: [has("health_card") ? "" : "health card", has("final_bill") ? "" : "final bill"].filter(Boolean).map((x) => `no ${x}`).join(", ") || "Health card and bill" },
    { label: "The insurer has approved", of: 20, got: approved ? 20 : 0, note: approved ? "Yes" : f.code === "late" ? "Not yet, and the three hours are over" : "Not yet" },
  ];
  const raise: Raise[] = [
    !h.sent && { label: "Ask the hospital whether it has been sent", points: 20, go: "calls" as const },
    i.received?.yes === false && { label: "Get the hospital to send it again", points: 20, go: "now" as const },
    !i.received && { label: "Ask the insurer whether it arrived", points: 20, go: "calls" as const },
    open && { label: "Get the missing paper to them", points: 15, go: "now" as const },
    got && !approved && !open && { label: "Ask the insurer for its decision", points: 20, go: "calls" as const },
    sent && !h.reference && { label: "Get the reference number from the hospital", points: 5, go: "calls" as const },
    !has("health_card") && { label: "Add the health card", points: 3, go: "papers" as const },
    !has("final_bill") && { label: "Add the final bill", points: 2, go: "papers" as const },
  ].filter((x) => !!x);
  return approved ? { ...finish(parts, []), total: 100, band: "Strong", tone: "good" } : finish(parts, raise);
}

function rejected(events: CaseEvent[]): Score {
  const { checks, letter } = checkClaim(events), others = othersPapers(events);
  const has = (k: PaperKind) => papersIn(events).some((p) => p.paper.kind === k && !others[p.fileId]);
  const made = events.some((e) => e.body.type === "letter.made"), sent = events.some((e) => e.body.type === "letter.sent");
  const answers = (list: Verdict[]) => (list.length ? (60 * list.reduce((s, v) => s + WORTH[v], 0)) / list.length : 0);
  const verdicts = checks.map((c) => c.verdict);
  const papers = (letter ? 5 : 0) + (has("policy") ? 8 : 0) + (has("discharge_summary") ? 6 : 0) + (has("final_bill") ? 6 : 0);
  const steps = (made ? 5 : 0) + (sent ? 10 : 0);
  const weakest = [...checks].sort((a, b) => LIMIT[a.verdict] - LIMIT[b.verdict])[0];
  const limit = weakest ? LIMIT[weakest.verdict] : 100;
  const total = (list: Verdict[], extra = 0) => Math.min(list.length ? Math.min(...list.map((v) => LIMIT[v])) : 100, Math.round(answers(list) + papers + steps + extra));
  const now = total(verdicts);
  const fix = (c: Check, i: number): Raise => {
    const label = c.verdict === "missing_paper" ? `Add: ${c.papers.filter((p) => !p.fileId).map((p) => p.name).join(", ")}` : c.verdict === "need_policy" ? "Add the full policy" : c.verdict === "need_answer" ? "Answer our question about the illness" : "Get the doctor's note or the insurer's proof";
    const best: Verdict = c.verdict === "arguable" || c.verdict === "missing_paper" ? "strong" : "arguable";
    return { label: c.verdict === "need_answer" && c.ask ? `Answer: ${c.ask.question.en}` : label, points: total(verdicts.map((v, k) => (k === i ? best : v))) - now, go: c.verdict === "need_policy" ? "papers" : "check" };
  };
  const raise: Raise[] = [
    ...checks.flatMap((c, i) => (c.verdict === "strong" || c.verdict === "insurer_right" || c.verdict === "cannot_check" ? [] : [fix(c, i)])),
    ...(!letter ? [{ label: "Add the rejection letter", points: 5, go: "papers" as const }] : []),
    ...(!has("policy") && !verdicts.includes("need_policy") ? [{ label: "Add the full policy", points: Math.max(1, total(verdicts, 8) - now), go: "papers" as const }] : []),
    ...(!has("discharge_summary") ? [{ label: "Add the discharge summary", points: total(verdicts, 6) - now, go: "papers" as const }] : []),
    ...(!has("final_bill") ? [{ label: "Add the hospital bill", points: total(verdicts, 6) - now, go: "papers" as const }] : []),
    ...(checks.length && !made ? [{ label: "Write the review letter", points: total(verdicts, 5) - now, go: "letters" as const }] : []),
    ...(made && !sent ? [{ label: "Send the review letter", points: total(verdicts, 10) - now, go: "letters" as const }] : []),
  ];
  const strong = verdicts.filter((v) => v === "strong").length;
  const parts: Part[] = [
    { label: "Answers to the insurer's reasons", of: 60, got: Math.round(answers(verdicts)), note: checks.length ? `${strong} of ${checks.length} ${checks.length === 1 ? "reason has" : "reasons have"} a strong answer` : "No reasons read yet" },
    { label: "Papers in the case", of: 25, got: papers, note: [letter ? "" : "letter", has("policy") ? "" : "policy", has("discharge_summary") ? "" : "discharge summary", has("final_bill") ? "" : "bill"].filter(Boolean).map((x) => `no ${x}`).join(", ") || "All four are here" },
    { label: "Steps taken", of: 15, got: steps, note: sent ? "Letter sent" : made ? "Letter written, not sent" : "Letter not written yet" },
  ];
  // More papers do not help when the policy itself is against the claim.
  return finish(parts, verdicts.includes("insurer_right") ? [] : raise, limit, weakest && limit < 100 ? `One reason holds this at ${limit}: ${REASON_NAME[weakest.kind].toLowerCase()}. The insurer needs only one valid reason to refuse.` : null);
}
