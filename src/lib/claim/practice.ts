import type { Check } from "./check";

/** One hard question the insurer may ask, and the true points that answer it. Both come from the family's own papers. */
export type Drill = { id: string; ask: string; askHi: string; points: { text: string; test: string }[]; show: string | null };

export function drills(checks: Check[], patient: string): Drill[] {
  const who = patient.split(" ")[0] || "the patient";
  return checks.flatMap((k, i): Drill[] => {
    const w = Object.fromEntries(k.working.map((x) => [x.label, x.value]));
    const quote = k.quotes.find((q) => q.rule !== "quoted") ?? k.quotes[0];
    const show = quote ? `Clause ${quote.clause.number}, page ${quote.clause.page} of the policy` : null;
    const d = (ask: string, askHi: string, points: Drill["points"]): Drill[] => [{ id: `q${i}`, ask, askHi, points, show }];
    const start = { text: `The first policy started on ${w["First policy started"]}`, test: `The speaker says when the first policy started, or for how long the cover has run, such as ${w["Covered for"]}.` };
    if (k.kind === "not_declared" && k.verdict === "strong")
      return d(`${who}'s illness was there before the policy. Why did you not declare it?`, `${who} की बीमारी policy से पहले की थी। आपने बताया क्यों नहीं?`, [start,
        { text: "After 60 months the insurer cannot refuse for this", test: "The speaker says that after five years or 60 months the insurer can no longer refuse a claim for this." },
        { text: "Only proven fraud is an exception", test: "The speaker says the insurer must prove fraud, or that there was no fraud." }]);
    if (k.kind === "not_declared" && k.verdict === "arguable")
      return d(`${who}'s illness was there before the policy. Why did you not declare it?`, `${who} की बीमारी policy से पहले की थी। आपने बताया क्यों नहीं?`, [
        { text: "Nobody had found the illness before the policy", test: "The speaker says the illness was not known or not found by a doctor before the policy." },
        { text: "Ask which medical record they rely on", test: "The speaker asks the insurer to show its medical record or proof." }]);
    if ((k.kind === "ped_waiting" || k.kind === "specific_waiting") && k.verdict === "strong" && w["Waiting period in the policy"])
      return d("This treatment has a waiting period. Why should we pay?", "इस इलाज का waiting period होता है। हम पैसे क्यों दें?", [start,
        { text: `The waiting period of ${w["Waiting period in the policy"]} was over`, test: "The speaker says the waiting period was already over or completed." }]);
    if (k.kind === "papers_missing" && k.papers.length)
      return d(`You never sent us the ${k.papers[0]!.name}. How can we pay?`, `आपने ${k.papers[0]!.name} नहीं भेजे। हम पैसे कैसे दें?`, [
        { text: k.verdict === "strong" ? "The paper has now been sent" : "The hospital has been asked for a copy", test: k.verdict === "strong" ? "The speaker says the paper has been sent or is enclosed." : "The speaker says they asked the hospital for the paper or are getting it." },
        { text: "Collecting papers from the hospital is the insurer's job", test: "The speaker says the insurer should collect the papers from the hospital." }]);
    if (k.kind === "room_rent" && (k.verdict === "arguable" || k.verdict === "strong"))
      return d("You took a costlier room than the policy allows. Why should we pay?", "आपने policy से महँगा room लिया। हम पैसे क्यों दें?", k.verdict === "strong"
        ? [{ text: `The room was within the limit of ${w["Limit in the policy"]}`, test: "The speaker says the room rent was within the policy limit." }]
        : [{ text: "The limit allows a cut, not a refusal", test: "The speaker says the insurer may reduce the amount but cannot refuse the whole claim." }, { text: "Ask for a written breakup", test: "The speaker asks for the calculation or breakup in writing." }]);
    return [];
  });
}
