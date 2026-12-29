import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { CaseEvent, EventBody } from "@/lib/case/events";
import { readFacts } from "@/lib/case/facts";
import { goesOn, laterOf } from "@/lib/case/kind";
import { pathOf } from "@/lib/case/path";
import { statusOf } from "@/lib/case/status";
import { readyOf, worthChecking } from "@/lib/case/stay";
import { titleOf, type Paper, type PaperKind } from "@/lib/chat/papers";
import { BUTTON, compose, type Turn } from "@/lib/chat/reply";
import { bundle, type Sheet } from "@/lib/claim/bundle";
import { checkClaim } from "@/lib/claim/check";
import { mayBe } from "@/lib/claim/match";
import { turnOf } from "@/lib/exif";

const now = new Date("2026-12-29T06:00:00Z");
const read = (kind: PaperKind, fields: Record<string, string> = {}, unsure: string[] = []): Paper => ({ kind, fields, unsure, reasons: [] });
const events = (bodies: EventBody[]): CaseEvent[] => bodies.map((body, i) => ({ id: i + 1, caseId: "c", at: new Date(now.getTime() + i * 1000), actor: "Family", door: "app", body }));
const add = (fileId: string, p: Paper): EventBody => ({ type: "paper.read", fileId, paper: p });
const file = (...p: Paper[]) => events(p.map((x, i) => add(`f${i}`, x)));
const MAIN: PaperKind[] = ["health_card", "policy", "prescription", "test_report", "receipt", "discharge_summary", "final_bill"];

describe("one stay is one claim", () => {
  it("goes on in the same file when it gets stuck or refused", () => {
    expect([goesOn("stay", "discharge", false), goesOn("stay", "rejected", false), goesOn("new", "stay", false), goesOn("discharge", "stay", false)]).toEqual([true, true, true, true]);
    expect([laterOf("stay", "rejected"), laterOf("discharge", "stay"), laterOf("rejected", "discharge"), laterOf("new", null)]).toEqual(["rejected", "discharge", "rejected", "new"]);
  });
  it("needs a paper to say that a stuck discharge is the claim that was refused", () => expect([goesOn("discharge", "rejected", false), goesOn("discharge", "rejected", true), goesOn("rejected", "stay", true), goesOn("rejected", "discharge", true)]).toEqual([false, true, false, false]));
});

describe("the papers of a stay", () => {
  it("counts the main papers, and asks in the order they turn up", () => {
    const next = (...k: PaperKind[]) => { const r = readyOf(file(...k.map((x) => read(x)))); return [r.have, r.next?.kind ?? null]; };
    expect(next()).toEqual([0, "health_card"]);
    expect(next("health_card", "health_card")).toEqual([1, "policy"]);
    expect(next("health_card", "policy", "prescription")).toEqual([3, "test_report"]);
    // Once they leave, the summary and the bill matter most, because the hospital still has them at hand.
    expect(next("health_card", "discharge_summary")).toEqual([2, "final_bill"]);
    expect(next(...MAIN)).toEqual([7, null]);
    expect(next("approval_letter", "hospital_record", "other")).toEqual([0, "health_card"]);
  });
  it("has a status and a path at every point", () => {
    expect(statusOf("stay", [], now).whoActs).toBe("family");
    expect(statusOf("stay", file(read("health_card"), read("policy")), now).headline).toBe("2 of the 7 main papers are here.");
    expect(statusOf("stay", file(...MAIN.map((k) => read(k))), now).whoActs).toBe("claimbuddy");
    const paid = events([{ type: "outcome.told", result: "paid", amount: null }]);
    expect(statusOf("stay", paid, now).whoActs).toBeNull(); expect(pathOf("stay", paid, now).every((s) => s.state === "done")).toBe(true);
    expect(pathOf("stay", file(read("health_card"), read("policy"), read("receipt")), now).map((s) => s.state)).toEqual(["done", "now", "next", "next"]);
  });
  it("warns about a different name or an old policy, and only when it was read clearly", () => {
    const card = read("health_card", { patient_name: "Meena Suresh Joshi", valid_to: "31-03-2026" });
    const w = worthChecking(file(card, read("final_bill", { patient_name: "Seema Shah", admitted_on: "27-12-2026" })), now);
    expect(w).toHaveLength(2); expect(w[0]!.en).toContain("Seema Shah"); expect(w[1]!.en).toContain("2026");
    expect(worthChecking(file(read("health_card", { patient_name: "Meena Suresh Joshi", valid_to: "31-03-2027" }), read("receipt", { patient_name: "Meena S. Joshi" }), read("policy", { patient_name: "Suresh Joshi" })), now)).toEqual([]);
    expect(worthChecking(file(card, read("policy", { valid_to: "31-03-2027" })), now)).toEqual([]);
    expect(worthChecking(file({ ...card, unsure: ["valid_to", "patient_name"] }, read("receipt", { patient_name: "Seema" })), now)).toEqual([]);
  });
  it("names a paper by its own heading", () => {
    expect(titleOf(read("test_report", { title: "X-RAY REPORT, RIGHT KNEE" }))).toBe("X-ray report, right knee");
    expect(titleOf(read("test_report", { title: "CBC" }, ["title"]))).toBe("Test report");
    expect(titleOf(read("final_bill", { title: "TAX INVOICE" }))).toBe("Hospital bill");
  });
});

describe("a paper the insurer says it never got", () => {
  const p = (kind: PaperKind, title = "") => read(kind, title ? { title } : {});
  const mine = [p("test_report", "Complete Blood Count"), p("test_report", "X-RAY REPORT, RIGHT KNEE"), p("hospital_record", "OPERATION NOTES"), p("prescription", "Advice for admission"), p("receipt", "Pharmacy bill"), p("discharge_summary"), p("final_bill")].map((paper, i) => ({ fileId: `f${i}`, paper }));
  it.each([["operation theatre notes", "f2"], ["X-ray report", "f1"], ["the original discharge summary", "f5"], ["first consultation paper", "f3"], ["final bill with breakup", "f6"], ["pharmacy bills", "f4"], ["MRI report", null], ["anaesthesia chart", null], ["cancelled cheque", null], ["claim form", null]])("%s", (name, want) => expect(mayBe(name, mine)?.fileId ?? null).toBe(want));

  const letter: EventBody[] = [{ type: "paper.read", fileId: "l", paper: { ...read("rejection_letter", { patient_name: "Sunita Kumar" }), reasons: [{ words: "The operation theatre notes were not submitted.", clause: null }] } }, { type: "letter.read", fileId: "l", reasons: [{ kind: "papers_missing", papers: ["operation theatre notes"], clause: null, listed: null }] }];
  const kept = add("o", read("hospital_record", { title: "Operation notes", patient_name: "Mrs Sunita Kumar" }));
  const one = (...x: EventBody[]) => checkClaim(events([kept, ...letter, ...x])).checks[0]!;
  it("is offered, and counts only after they say yes", () => {
    expect(one()).toMatchObject({ verdict: "missing_paper", papers: [{ fileId: null, maybe: { fileId: "o", title: "Operation notes" } }] });
    expect(one({ type: "paper.have", name: "operation theatre notes", fileId: "o" }).verdict).toBe("strong");
    expect(one({ type: "paper.not", name: "operation theatre notes", fileId: "o" }).papers[0]!.maybe).toBeNull();
  });
  it("is not offered from another patient's papers", () => expect(checkClaim(events([add("o", read("hospital_record", { title: "Operation notes", patient_name: "Ramesh Yadav" })), ...letter])).checks[0]!.papers[0]!.maybe).toBeNull());
  it("is asked about in the chat", () => {
    const e = events([kept, add("p", read("policy")), { type: "policy.read", fileId: "p", pages: 1, clauses: 1, rules: [] }, ...letter]);
    const r = compose({ ...t0, case: { ...t0.case!, kind: "rejected" }, hasLetter: true, check: checkClaim(e) });
    expect(r.buttons.map((b) => b.id)).toEqual(["have:yes", "have:no"]); expect(r.say.en).toContain('"Operation notes"');
  });
  it("does not take a chemist's bill for the amount of the claim", () => {
    expect(checkClaim(file(read("final_bill", { amount_total: "1,04,130" }), read("receipt", { amount_total: "5,840" }))).facts.claimed?.value).toBe(104130);
    expect(checkClaim(file(read("receipt", { amount_total: "5,840" }))).facts.claimed).toBeNull();
  });
});

const t0: Turn = { case: { kind: "stay", patientName: "Meena Joshi", hospitalName: "City Care", insurerName: "Bharat" }, facts: readFacts([]), now, want: "tell", papers: [], trouble: [], hasLetter: false, hasCard: true, cardAsked: true, calling: false, heard: {} };
describe("the chat during a stay", () => {
  const kept = (...k: PaperKind[]) => readyOf(file(...k.map((x) => read(x))));
  it("says what it will do, once, and asks for the card", () => {
    const r = compose({ ...t0, hasCard: false, cardAsked: false, kept: kept(), moved: { to: "stay", papers: 0 } });
    expect(r.say.en).toContain("within 24 hours"); expect(r.card).toBe(true); expect(r.buttons.map((b) => b.id)).toEqual(["card:no"]);
    expect(compose({ ...t0, kept: kept("health_card") }).say.en).not.toContain("within 24 hours");
  });
  it("takes papers without asking for a name after each one", () => {
    const r = compose({ ...t0, case: { ...t0.case!, hospitalName: "" }, papers: [read("receipt", { title: "PHARMACY BILL", amount_total: "5,840" })], kept: kept("health_card", "receipt") });
    expect(r.say.en).toBe("I have saved the bill.\nPharmacy bill\nBill total: 5,840\n\n2 of the 7 main papers are here. Next, please send the full policy, as a PDF."); expect(r.buttons).toEqual([]);
  });
  it("offers help when the last papers come in", () => expect(compose({ ...t0, papers: [read("final_bill")], kept: kept(...MAIN) }).buttons.map((b) => b.id)).toEqual(["kind:discharge", "kind:rejected"]));
  it("never offers to phone anyone while nothing is wrong", () => { for (const want of ["tell", "status", "approve_calls", "small_talk"] as const) expect(compose({ ...t0, want, kept: kept("health_card") }).buttons.some((b) => b.id.startsWith("call:"))).toBe(false); });
  it("says the papers are already there when it goes wrong", () => {
    const r = compose({ ...t0, case: { ...t0.case!, kind: "discharge" }, kept: kept(...MAIN), moved: { to: "discharge", papers: 7 } });
    expect(r.say.en).toContain("The 7 papers you saved are already in it."); expect(r.buttons[0]!.id).toBe("call:both");
  });
  it("fits every button on WhatsApp", () => { for (const b of Object.values(BUTTON)) for (const s of [b.en, b.hi, b.hl]) expect(s.length, s).toBeLessThanOrEqual(20); });
});

describe("all papers in one PDF", () => {
  const sheet = (kind: PaperKind, f: string, x: Partial<Sheet> = {}): Sheet => ({ paper: read(kind), at: now, mime: f.endsWith("pdf") ? "application/pdf" : "image/jpeg", data: new Uint8Array(readFileSync(`samples/${f}`)), ...x });
  const who = { patientName: "मीना Joshi", hospitalName: "City Care", insurerName: "Bharat", claimNumber: null };
  it("puts a list in front and keeps every page", async () => {
    const policy = (await PDFDocument.load(readFileSync("samples/policy-bharat.pdf"))).getPageCount();
    const doc = await PDFDocument.load(await bundle(who, [sheet("policy", "policy-bharat.pdf"), sheet("health_card", "health-card.jpg"), sheet("receipt", "receipt-meena.jpg")], now));
    expect(doc.getPageCount()).toBe(1 + 2 + policy);
  });
  it("gives a damaged file a page that says so", async () => expect((await PDFDocument.load(await bundle(who, [sheet("policy", "policy-bharat.pdf", { data: new Uint8Array([37, 80, 68, 70, 45, 49]) }), sheet("receipt", "receipt-meena.jpg")], now))).getPageCount()).toBe(3));
  it("reads how the phone was held", () => {
    const tiff = (o: number, little: boolean) => { const n = (v: number, b: number) => { const a = Array.from({ length: b }, (_, i) => (v >> (8 * (b - 1 - i))) & 255); return little ? a.reverse() : a; }; return [...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...n(42, 2), ...n(8, 4), ...n(1, 2), ...n(0x0112, 2), ...n(3, 2), ...n(1, 4), ...n(o, 2), 0, 0, ...n(0, 4)]; };
    const jpg = (o: number, little: boolean) => { const t = tiff(o, little); return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, t.length + 8, 0x45, 0x78, 0x69, 0x66, 0, 0, ...t, 0xff, 0xda, 0, 2]); };
    for (const o of [1, 3, 6, 8]) for (const l of [true, false]) expect(turnOf(jpg(o, l))).toBe(o);
    expect(turnOf(new Uint8Array(readFileSync("samples/health-card.jpg")))).toBe(1); expect(turnOf(new Uint8Array([1, 2]))).toBe(1);
  });
});
