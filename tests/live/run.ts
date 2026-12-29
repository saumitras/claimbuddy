import { it, expect } from "vitest";
import type { CaseEvent, EventBody } from "@/lib/case/events";
import { checkClaim, type Verdict } from "@/lib/claim/check";
import type { PolicyRule, ReasonKind } from "@/lib/claim/policy";
import { isListed, papersNamed, reasonKind } from "@/lib/server/reader";

export type P = { pages: { page: number; text: string }[]; rules: PolicyRule[]; fields: Record<string, string>; unsure: string[] };
export type Case = [policy: string, reason: string, clause: string | null, facts: { admitted: string; diagnosis?: string; room?: string; before?: string; accident?: string; since?: string; declared?: string }, kind: ReasonKind, verdict: Verdict];

/** Runs invented rejection reasons through the real models and the real check, and counts the right verdicts. */
export function runCases(name: string, CASES: Case[], policy: Record<string, P>) {
  let right = 0;
    it.concurrent.each(CASES)("%s: %s", async (name, words, clause, x, kind, verdict) => {
      const p = policy[name]!;
      const got = await reasonKind(words);
      const specific = p.rules.find((r) => r.rule === "specific_waiting")!.clause.text;
      const read = { kind: got, papers: got === "papers_missing" ? await papersNamed(words) : [], clause: null, listed: got === "specific_waiting" && x.diagnosis ? await isListed(x.diagnosis, specific) : null };
      const bodies: EventBody[] = [
        { type: "paper.read", fileId: "p", paper: { kind: "policy", fields: { ...p.fields, ...(x.declared ? { declared_illness: x.declared } : {}) }, unsure: [], reasons: [] } },
        { type: "paper.read", fileId: "b", paper: { kind: "final_bill", fields: { admitted_on: x.admitted, ...(x.room ? { room_rent: x.room } : {}) }, unsure: [], reasons: [] } },
        { type: "paper.read", fileId: "l", paper: { kind: "rejection_letter", fields: x.diagnosis ? { diagnosis: x.diagnosis } : {}, unsure: [], reasons: [{ words, clause }] } },
        { type: "policy.read", fileId: "p", pages: 3, clauses: 9, rules: p.rules }, { type: "letter.read", fileId: "l", reasons: [read] },
        ...(x.before ? [{ type: "fact.told", key: "had_before", value: x.before } as const] : []), ...(x.accident ? [{ type: "fact.told", key: "accident", value: x.accident } as const] : []),
      ];
      const events = bodies.map((body, i) => ({ id: i + 1, caseId: "c", at: new Date(), actor: "t", door: "app", body })) as CaseEvent[];
      const c = checkClaim(events).checks[0]!;
      if (c.kind === kind && c.verdict === verdict) right++; else console.log(`WRONG ${c.kind}/${c.verdict} instead of ${kind}/${verdict}: ${words} listed=${read.listed}`);
      expect([c.kind, c.verdict]).toEqual([kind, verdict]);
    });
    it("prints the score", () => console.log(`${name}: right ${right} of ${CASES.length}`));
}
