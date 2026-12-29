import { describe, expect, it } from "vitest";
import { addMonths, inYears, monthsBetween, parseDate, parseRupees, todayInIndia } from "@/lib/claim/dates";
import { canBe, isInPolicy, keySentence, onePeriod, periods, roomLimit, splitClauses } from "@/lib/claim/policy";

const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
describe("dates on papers", () => {
  it.each([["18-11-2026", "2026-11-18"], ["18/11/26", "2026-11-18"], ["18 Nov 2026", "2026-11-18"], ["18th November, 2026", "2026-11-18"], ["November 18, 2026", "2026-11-18"], ["25-12-2026 09:40", "2026-12-25"], ["2026-11-18", "2026-11-18"], ["18-Nov-2026", "2026-11-18"], ["31-02-2026", null], ["soon", null], ["", null]])("%s", (s, want) => expect(day(parseDate(s))).toBe(want));
  it("counts only completed months", () => {
    const m = (a: string, b: string) => monthsBetween(parseDate(a)!, parseDate(b)!);
    expect([m("01-04-2021", "31-03-2026"), m("01-04-2021", "01-04-2026"), m("10-06-2024", "09-06-2026"), m("10-06-2024", "10-06-2026")]).toEqual([59, 60, 23, 24]);
  });
  it("adds months without spilling over", () => expect(day(addMonths(parseDate("31-01-2026")!, 1))).toBe("2026-02-28"));
  it("reads rupees", () => expect([parseRupees("Rs 1,86,400"), parseRupees("₹1,02,000.00"), parseRupees("nil")]).toEqual([186400, 102000, null]));
  it("says years and months", () => expect([inYears(67), inYears(12), inYears(1), inYears(0)]).toEqual(["5 years 7 months", "1 year", "1 month", "less than a month"]));
});
describe("policy text", () => {
  it.each([["excluded until 36 months of continuous cover", 36], ["sixty continuous months of cover", 60], ["2 (two) years of continuous cover", 24], ["completed three years", 36], ["thirty six months", 36], ["forty-eight months", 48], ["within 30 days", null], ["24 months, or 48 months if", null]])("%s", (t, want) => expect(onePeriod(t)).toBe(want));
  it("splits clauses, joins pages, and keeps lists inside their clause", () => {
    const pages = [{ page: 1, text: "4. Waiting periods\n4.1 Old illness: excluded for 36 months.\n4.2 Listed illnesses: excluded for 24 months.\n1. Cataract\n2. Hernia" }, { page: 2, text: "This does not apply to accidents.\n5.2 Moratorium: after sixty continuous months no claim can be contested." }];
    const c = splitClauses(pages);
    expect(c.map((x) => [x.number, x.page])).toEqual([["4.1", 1], ["4.2", 1], ["5.2", 2]]);
    expect(c[1]!.text).toContain("Hernia"); expect(c[1]!.text).toContain("accidents");
    expect(c.every((x) => isInPolicy(x, pages))).toBe(true);
    expect(isInPolicy({ ...c[0]!, text: "excluded for 48 months." }, pages)).toBe(false);
  });
  it("does not mistake a long numbered list for new sections", () => {
    const list = Array.from({ length: 8 }, (_, i) => `${i + 1}. Illness ${"abcdefgh"[i]}`).join("\n");
    expect(splitClauses([{ page: 1, text: `4.2 Listed: excluded for 24 months.\n${list}\n4.3 First days: 30 days.` }]).map((c) => c.number)).toEqual(["4.2", "4.3"]);
  });
  it("works out the room limit, not the intensive care limit", () => {
    expect(roomLimit("up to 1% of the sum insured per day, intensive care 2% of the sum insured per day", 1_000_000)).toMatchObject({ perDay: 10_000 });
    expect(roomLimit("Room charges are payable up to Rs 4,000 for each day", null)).toMatchObject({ perDay: 4000 });
    expect(roomLimit("up to 1% of the sum insured per day", null)).toBeNull();
    expect(roomLimit("1% of sum insured, at most Rs 5,000 a day", 1_000_000)).toMatchObject({ perDay: 5000 });
  });
  it("does not take a clause without a period as a time rule", () => {
    const c = (text: string) => ({ number: "1.1", title: "", text, page: 1 });
    expect(canBe("moratorium", c("All benefits are lost if a claim is fraudulent."))).toBe(false);
    expect(periods("for 5 years without a break")).toEqual([60]);
    expect(keySentence("We cover hospitals. Excluded until 36 months of cover pass. Thank you.", /exclu/i)).toBe("Excluded until 36 months of cover pass.");
  });
});

import type { CaseEvent, EventBody } from "@/lib/case/events";
import { followUps } from "@/lib/case/followups";
import { readFacts } from "@/lib/case/facts";
import { pathOf } from "@/lib/case/path";
import { checkClaim, othersPapers } from "@/lib/claim/check";
import { lettersFor, writeLetter } from "@/lib/claim/letters";
import { drills } from "@/lib/claim/practice";
import { scoreCase } from "@/lib/claim/score";
import { AnswerInput, readAnswer } from "@/lib/desk/answer";
import { nextStep } from "@/lib/desk/script";
import { daysSaid } from "@/lib/desk/verify";

const now = new Date("2026-12-28T12:00:00Z");
const at = (min: number) => new Date(now.getTime() + min * 60_000);
const events = (list: (EventBody | [number, EventBody])[]): CaseEvent[] => list.map((x, i) => { const [min, body] = Array.isArray(x) ? x : [i - 100, x]; return { id: i + 1, caseId: "c", at: at(min), actor: "t", door: "app", body }; });
const paper = (fileId: string, kind: "policy" | "rejection_letter" | "final_bill" | "discharge_summary", fields: Record<string, string>, reasons: { words: string; clause: string | null }[] = []): EventBody => ({ type: "paper.read", fileId, paper: { kind, fields, unsure: [], reasons } });
const clause = (number: string, title: string, text: string) => ({ number, title, text, page: 2 });
const POLICY: EventBody[] = [paper("p", "policy", { covered_since: "01-04-2021", policy_number: "BH/1", sum_insured: "10,00,000", declared_illness: "None" }),
  { type: "policy.read", fileId: "p", pages: 3, clauses: 9, rules: [{ rule: "moratorium", clause: clause("5.2", "Moratorium", "once sixty continuous months of cover are complete, no claim can be contested by us.") }, { rule: "ped_waiting", clause: clause("4.1", "Pre-existing", "excluded until 36 months of continuous cover have passed.") }] }];
const LETTER_IN: EventBody[] = [paper("l", "rejection_letter", { letter_date: "11 December 2026", amount_claimed: "Rs 1,86,400" }, [{ words: "not declared", clause: "4.1" }, { words: "The operation theatre notes were not submitted.", clause: "7.3" }]),
  { type: "letter.read", fileId: "l", reasons: [{ kind: "not_declared", papers: [], clause: null, listed: null }, { kind: "papers_missing", papers: ["operation theatre notes"], clause: null, listed: null }] }];
const CARE = paper("d", "discharge_summary", { admitted_on: "18-11-2026", discharged_on: "22-11-2026", diagnosis: "Gall bladder stones" });
const names = { patientName: "Sunita Kumar", hospitalName: "City Care", insurerName: "Bharat", claimNumber: "C1" };

describe("a rejected claim", () => {
  const full = events([...LETTER_IN, ...POLICY, CARE]);
  it("judges each reason from the papers", () => expect(checkClaim(full).checks.map((c) => c.verdict)).toEqual(["strong", "missing_paper"]));
  it("ignores a start date that was not read clearly", () => {
    const e = structuredClone(full); (e[2]!.body as { paper: { unsure: string[] } }).paper.unsure = ["covered_since"];
    expect(checkClaim(e).checks[0]!.ask?.key).toBe("covered_since");
  });
  it("lets the weakest reason hold the score down, and shows how to raise it", () => {
    const s = scoreCase("rejected", full, now)!;
    expect(s.total).toBe(60); expect(s.cap).toMatch(/missing papers/); expect(s.raise[0]).toMatchObject({ label: "Add: operation theatre notes", go: "check" });
    const more = events([...LETTER_IN, ...POLICY, CARE, { type: "paper.have", name: "operation theatre notes", fileId: "x" }]);
    expect(checkClaim(more).checks[1]!.verdict).toBe("strong");
    expect(scoreCase("rejected", more, now)!.total).toBe(79);
    expect(scoreCase("rejected", more, now)!.cap).toBeNull();
  });
  it("never promises more points than an action gives", () => {
    const before = scoreCase("rejected", full, now)!, r = before.raise[0]!;
    const after = scoreCase("rejected", events([...LETTER_IN, ...POLICY, CARE, { type: "paper.have", name: "operation theatre notes", fileId: "x" }]), now)!;
    expect(after.total - before.total).toBe(r.points);
  });
  it("does not use a bill that names someone else", () => {
    const l = structuredClone(LETTER_IN); (l[0] as { paper: { fields: Record<string, string> } }).paper.fields.patient_name = "Mrs Sunita Kumar";
    const e = events([...l, ...POLICY, CARE, paper("z", "final_bill", { patient_name: "Mr Ramesh Kumar", admitted_on: "25-12-2026" })]);
    expect(othersPapers(e)).toEqual({ z: "Mr Ramesh Kumar" });
    expect(checkClaim(e).facts.admitted!.text).toBe("18-11-2026");
    expect(writeLetter("review", names, e, now)).not.toContain("Hospital bill");
  });
  it("writes a letter with only facts from the case", () => {
    const t = writeLetter("review", names, full, now);
    for (const x of ["1 Apr 2021", "18 Nov 2026", "5 years 7 months", "Clause 5.2", "₹1,86,400", "operation theatre notes", "paragraph 13"]) expect(t).toContain(x);
    expect(t).not.toMatch(/undefined|null|NaN/);
    for (const k of ["delay", "ombudsman"] as const) expect(writeLetter(k, { patientName: "", hospitalName: "", insurerName: "", claimNumber: null }, [], now)).not.toMatch(/undefined|null|NaN/);
  });
  it("asks hard questions whose answers are in the papers", () => { const d = drills(checkClaim(full).checks, "Sunita Kumar"); expect(d).toHaveLength(2); expect(d[0]!.points[0]!.text).toContain("1 Apr 2021"); });
  it("shows where the claim is", () => expect(pathOf("rejected", full, now).map((s) => s.state)).toEqual(["done", "now", "next", "next", "next"]));
  it("starts the one month from the day the letter was sent, then points to the ombudsman", () => {
    const e = events([...LETTER_IN, { type: "letter.sent", letterId: "a", kind: "review", on: "2026-11-20" }]);
    expect(followUps("rejected", e, now).map((f) => [f.state, f.who, f.dueAt.toISOString().slice(0, 10)])).toEqual([["late", "insurer", "2026-12-20"], ["open", "family", "2027-12-20"]]);
  });
});
describe("promises", () => {
  const say = (min: number, desk: "hospital" | "insurer", topic: string, x: object): [number, EventBody] => [min, { type: "call.answer", callId: "c", desk, topic, said: "ok", kind: "answered", yes: null, text: null, at: null, timeBasis: null, from: null, ...x } as EventBody];
  const by = (min: number) => ({ at: at(min).toISOString() });
  it("is late when the time passes, done when it is kept, missed when a new time is given after it ran out", () => {
    const f = (l: [number, EventBody][]) => followUps("discharge", events(l), now).map((x) => x.state);
    expect(f([say(-60, "hospital", "send_by", by(30))])).toEqual(["open"]);
    expect(f([say(-60, "hospital", "send_by", by(-10))])).toEqual(["late"]);
    expect(f([say(-60, "hospital", "send_by", by(-10)), say(-5, "hospital", "sent", { yes: true })])).toEqual(["done"]);
    expect(f([say(-60, "hospital", "send_by", by(-30)), say(-20, "hospital", "send_by", by(30))])).toEqual(["missed", "open"]);
    expect(f([say(-60, "hospital", "send_by", by(-30)), say(-50, "hospital", "send_by", by(30))])).toEqual(["open"]);
  });
});
describe("the call about a rejection", () => {
  const T = "t".repeat(24), r = { askProof: true, papers: ["operation theatre notes"] };
  const reply = (topic: string, said: string, x: object = {}) => readAnswer(AnswerInput.parse({ call_token: T, topic, said, ...x }), null, now);
  it("asks for the clause, the proof, the papers and a review", () => {
    const e: CaseEvent[] = [], asked: string[] = [];
    for (let i = 0; i < 9; i++) {
      const s = nextStep("insurer", readFacts(e), r); if (!s.topic) break;
      asked.push(s.topic);
      e.push({ id: i + 1, caseId: "c", at: at(i), actor: "", door: "call", body: { type: "call.answer", callId: "c", desk: "insurer", topic: s.topic, said: "x", kind: "answered", yes: true, text: "x", at: now.toISOString(), timeBasis: null, from: null } });
    }
    expect(asked).toEqual(["reject_reason", "reject_proof", "reject_papers", "review", "review_to", "review_by"]);
  });
  it("keeps a clause number only if it was spoken", () => {
    expect(reply("reject_reason", "It is clause four point one", { detail: "clause 4.1" })[0]!.text).toBe("clause 4.1");
    expect(reply("reject_reason", "It is about the old illness", { detail: "clause 4.1" })[0]!.text).toBeNull();
  });
  it.each([["within 15 days", 15], ["पंद्रह दिन में", 15], ["do hafte lagenge", 14], ["ek mahina", 30], ["10 to 15 days", 15], ["jaldi", null], ["7 working days", 7]])("hears %s", (s, n) => expect(daysSaid(s)).toBe(n));
  it("turns days into a date", () => expect(reply("review_by", "within 15 days")[0]!.at).toBe("2027-01-12T12:00:00.000Z"));
});

describe("a stuck discharge", () => {
  const say = (min: number, desk: "hospital" | "insurer", topic: string, x: object): [number, EventBody] => [min, { type: "call.answer", callId: "c", desk, topic, said: "ok", kind: "answered", yes: null, text: null, at: null, timeBasis: null, from: null, ...x } as EventBody];
  const known = [say(-300, "hospital", "sent", { yes: true }), say(-299, "hospital", "sent_at", { at: at(-301).toISOString() }), say(-298, "hospital", "reference", { text: "A1" }), say(-290, "insurer", "received", { yes: true }), say(-289, "insurer", "received_at", { at: at(-290).toISOString() }), say(-288, "insurer", "waiting_for", { yes: false })];
  const papers = [paper("h", "health_card" as never, {}), paper("b", "final_bill", {})];
  it("cannot be full marks before the approval", () => {
    const s = scoreCase("discharge", events([...papers, ...known]), now)!;
    expect(s.total).toBe(80); expect(s.parts.reduce((n, p) => n + p.of, 0)).toBe(100); expect(s.raise[0]!.points).toBe(20);
    expect(scoreCase("discharge", events([...papers, ...known, say(-1, "insurer", "decision", { yes: true })]), now)!.total).toBe(100);
  });
  it("writes how late the approval was, also after it came", () => {
    const e = events([...known, say(-60, "insurer", "decision", { yes: true })]);
    expect(lettersFor("discharge", e, now)[0]!.ready).toBe(true);
    expect(writeLetter("delay", names, e, now)).toContain("50 minutes late");
    expect(lettersFor("discharge", events([...known, say(-120, "insurer", "decision", { yes: true })]), now)[0]!.ready).toBe(false);
  });
});
it("counts a promised reply from the day the letter is sent", () => {
  const promise: [number, EventBody] = [-3 * 1440, { type: "call.answer", callId: "c", desk: "insurer", topic: "review_by", said: "15 days", kind: "gave_time", yes: null, text: null, at: at(12 * 1440).toISOString(), timeBasis: "relative", from: null }];
  expect(followUps("rejected", events([promise]), now)).toHaveLength(0);
  const f = followUps("rejected", events([promise, [-10, { type: "letter.sent", letterId: "a", kind: "review", on: "2026-12-28" }]]), now);
  expect(f.map((x) => x.dueAt.toISOString().slice(0, 10))).toEqual(["2027-01-12", "2027-01-28"]);
});

describe("today in India", () => {
  it("changes at midnight in India, not at 5:30 am", () => {
    expect(todayInIndia(new Date("2026-12-28T18:29:00Z"))).toBe("2026-12-28");
    expect(todayInIndia(new Date("2026-12-28T18:31:00Z"))).toBe("2026-12-29");
  });
});
