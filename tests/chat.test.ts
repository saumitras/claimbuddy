import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CaseEvent, EventBody } from "@/lib/case/events";
import { readFacts } from "@/lib/case/facts";
import { readAnswer, AnswerInput } from "@/lib/desk/answer";
import { splitOgg } from "@/lib/chat/ogg";
import { differentPerson, hideAadhaar, readExtracted, sameNumber, surelyDifferent, tidyName, type Paper } from "@/lib/chat/papers";
import { askedForCard, BUTTON, compose, composeResult, type Turn } from "@/lib/chat/reply";
import { desksToCall, sayFinding } from "@/lib/chat/say";

const now = new Date("2026-12-28T12:00:00Z");
type A = Extract<EventBody, { type: "call.answer" }>;
let id = 0;
const ev = (x: Partial<A>): CaseEvent => ({ id: ++id, at: new Date(now.getTime() + id * 10_000), actor: "ClaimBuddy", door: "call", body: { type: "call.answer", callId: "c", desk: "hospital", topic: "sent", kind: "answered", said: "x", yes: null, text: null, at: null, timeBasis: null, from: null, ...x } }) as CaseEvent;
const nums = (s: string) => (s.match(/\d+/g) ?? []).sort();
const t0: Turn = { case: { kind: "discharge", patientName: "Ramesh Kumar", hospitalName: "City Care", insurerName: "Bharat" }, facts: readFacts([]), now, want: "tell", papers: [], trouble: [], hasLetter: false, hasCard: true, cardAsked: false, calling: false, heard: {} };
const paper = (p: Partial<Paper>): Paper => ({ kind: "health_card", fields: {}, unsure: [], reasons: [], ...p });

describe("findings in Hindi", () => {
  const T = "2026-12-28T08:40:00Z";
  const cases: [string, CaseEvent[]][] = [
    ["nothing_yet", []],
    ["approved", [ev({ desk: "insurer", topic: "decision", yes: true })]],
    ["sent_not_received", [ev({ yes: true }), ev({ topic: "sent_at", at: T, timeBasis: "clock" }), ev({ topic: "reference", text: "4471" }), ev({ desk: "insurer", topic: "received", yes: false })]],
    ["not_sent", [ev({ yes: false }), ev({ topic: "missing", text: "past claim record", from: "family" }), ev({ topic: "send_by", at: T, timeBasis: "clock" })]],
    ["not_sent", [ev({ yes: false })]],
    ["resent", [ev({ desk: "insurer", topic: "received", yes: false }), ev({ topic: "resend", yes: true, at: T, timeBasis: "clock" })]],
    ["clock_running", [ev({ desk: "insurer", topic: "received", yes: true }), ev({ desk: "insurer", topic: "received_at", at: "2026-12-28T11:00:00Z", timeBasis: "clock" })]],
    ["clock_running", [ev({ desk: "insurer", topic: "received", yes: true }), ev({ desk: "insurer", topic: "received_at", at: "2026-12-28T11:00:00Z", timeBasis: "clock" }), ev({ desk: "insurer", topic: "decision_by", at: "2026-12-28T13:10:00Z", timeBasis: "clock" })]],
    ["late", [ev({ desk: "insurer", topic: "received", yes: true }), ev({ desk: "insurer", topic: "received_at", at: T, timeBasis: "clock" })]],
    ["clock_unknown", [ev({ desk: "insurer", topic: "received", yes: true })]],
    ["waiting_for_paper", [ev({ desk: "insurer", topic: "received", yes: true }), ev({ desk: "insurer", topic: "waiting_for", yes: true, text: "implant invoice", from: "family" })]],
    ["one_side_only", [ev({ yes: true })]],
    ["call_later", [ev({ topic: "callback", at: "2026-12-28T13:30:00Z", timeBasis: "clock" })]],
  ];
  it.each(cases)("%s carries the same times and numbers as the English", (code, events) => {
    const s = sayFinding(readFacts(events), now);
    expect(s.finding.code).toBe(code);
    expect(s.hi).toMatch(/[\u0900-\u097f]/);
    expect(nums(s.hi)).toEqual(nums(s.en));
  });
  it("never offers a call while the family or the hospital has to act", () => {
    const f = readFacts(cases[2]![1]);
    expect(desksToCall("sent_not_received", f)).toEqual([]);
    expect(desksToCall("not_sent", f)).toEqual([]);
    expect(desksToCall("resent", f)).toEqual(["insurer"]);
  });
});

describe("replies", () => {
  it("asks for one missing thing at a time", () => {
    expect(compose({ ...t0, case: { ...t0.case!, hospitalName: "" } }).say.en).toMatch(/Which hospital is it\?$/);
    expect(compose({ ...t0, case: null }).buttons.map((b) => b.id)).toEqual(["kind:stay", "kind:discharge", "kind:rejected"]);
    expect(compose(t0).buttons.map((b) => b.id)).toEqual(["call:both", "call:no"]);
  });
  describe("the health card", () => {
    const no = { ...t0, hasCard: false }, blank = { ...no.case!, hospitalName: "", insurerName: "", patientName: "" };
    it("is the first thing we ask for", () => {
      for (const c of [null, { ...blank, kind: "new" as const }]) { const r = compose({ ...no, case: c }); expect(r.card).toBe(true); expect(askedForCard(r.say.en)).toBe(true); expect(r.buttons.map((b) => b.id)).toEqual(["kind:stay", "kind:discharge", "kind:rejected"]); }
      const r = compose({ ...no, case: blank }); expect(r.card).toBe(true); expect(r.buttons.map((b) => b.id)).toEqual(["card:no"]);
      expect(compose({ ...no, case: { ...blank, kind: "rejected" } }).say.en).toMatch(/rejection letter and the patient's health insurance card/);
    });
    it("is asked for once, and holds nothing up", () => {
      expect(compose({ ...no, cardAsked: true, case: blank }).say.en).toMatch(/Which hospital is it\?$/);
      expect(compose({ ...no, cardAsked: true }).buttons.map((b) => b.id)).toEqual(["call:both", "call:no"]);
      expect(compose({ ...no, cardAsked: true, case: { ...blank, kind: "rejected" } }).say.en).not.toContain("card");
    });
    it("is not asked for once we have it, or once calls have started", () => { for (const x of [{ hasCard: true }, { called: true }, { calling: true }]) expect(compose({ ...no, ...x }).card).toBeUndefined(); });
    it("does not come before a rejection letter we already have", () => expect(compose({ ...no, hasLetter: true, case: { ...blank, kind: "rejected" } }).say.en).toMatch(/full policy/));
  });
  it("does not offer a call while one is running", () => expect(compose({ ...t0, calling: true }).buttons).toEqual([]));
  it("asks before deleting", () => expect(compose({ ...t0, want: "delete_papers" }).buttons.map((b) => b.id)).toEqual(["delete:yes", "delete:no"]));
  it("shows unclear values only as something to check", () => {
    const s = compose({ ...t0, papers: [paper({ fields: { patient_name: "Rameh", policy_number: "P1" }, unsure: ["patient_name"] })] }).say.en;
    expect(s).toContain("Policy number: P1");
    expect(s).toContain("Please check it: Patient: Rameh");
    expect(s.match(/Rameh/g)).toHaveLength(1);
  });
  it("asks for the policy before it judges any reason", () =>
    expect(compose({ ...t0, case: { ...t0.case!, kind: "rejected" }, hasLetter: true, papers: [paper({ kind: "rejection_letter", reasons: [{ words: "Not disclosed", clause: "4.1" }] })] }).say.en).toMatch(/clause 4\.1[\s\S]*full policy as a PDF/));
  it("offers to try again when a call did not get through", () => {
    const r = composeResult(readFacts([]), now, ["insurer"]);
    expect(r.say.en).toContain("could not get through to the insurer");
    expect(r.buttons[0]!.id).toBe("call:insurer");
  });
  it("keeps every button within WhatsApp's 20 letters", () => {
    for (const b of Object.values(BUTTON)) for (const s of [b.en, b.hi, b.hl]) expect(s.length).toBeLessThanOrEqual(20);
  });
});

describe("papers", () => {
  const extracted = (result: object, annotations: object = {}) => ({ result, annotations });
  it("keeps clear values and flags unclear ones", () => {
    const p = readExtracted(extracted({ kind: "health_card", patient_name: "RAMESH KUMAR", policy_number: "P 12", tpa_name: null }, { patient_name: { confidence: 0.79 }, policy_number: { confidence: 0.99 } }));
    expect(p.fields).toEqual({ patient_name: "RAMESH KUMAR", policy_number: "P 12" });
    expect(p.unsure).toEqual(["patient_name"]);
  });
  it("keeps nothing from an identity card", () => expect(readExtracted(extracted({ kind: "id_proof", patient_name: "Ramesh", member_id: "1234 5678 9012" })).fields).toEqual({}));
  it("hides Aadhaar numbers but not claim numbers", () => {
    expect(hideAadhaar("mera aadhaar 1234 5678 9012 hai")).toBe("mera aadhaar [number hidden] hai");
    expect(hideAadhaar("123456789012")).toBe("[number hidden]");
    expect(hideAadhaar("CLM-2026-1234567")).toBe("CLM-2026-1234567");
    expect(hideAadhaar("BHI/2026/123456789012345")).toBe("BHI/2026/123456789012345");
  });
  it("matches people and numbers", () => {
    expect(tidyName("Mr RAMESH  KUMAR")).toBe("Ramesh Kumar");
    expect(differentPerson("Ramesh", "RAMESH KUMAR")).toBe(false);
    expect(differentPerson("Ramesh Kumar", "Sunita Kumar")).toBe(true);
    expect(differentPerson("Ramesh Kumar", "")).toBe(false);
    expect(surelyDifferent("Mrs Sunita Kumar", "Ramesh Yadav")).toBe(true);
    for (const [a, b] of [["Rameh Kumar", "Ramesh Kumar"], ["Sunita", "Mrs Sunita Kumar"], ["Sunita Kumar", ""], ["Sunita Kumar", "सुनीता कुमार"]]) expect(surelyDifferent(a!, b!)).toBe(false);
    expect(sameNumber("CLM-26/001", "clm 26 001")).toBe(true);
  });
});

describe("voice notes", () => {
  const note = readFileSync("samples/voice-note-hindi.ogg");
  it("leaves a short note alone", () => expect(splitOgg(note, 3600)).toHaveLength(1));
  it("cuts a long one into playable pieces and loses nothing", () => {
    const parts = splitOgg(note, 4).map((p) => Buffer.from(p));
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) { expect(p.toString("latin1", 0, 4)).toBe("OggS"); expect(p.includes("OpusHead")).toBe(true); }
    const header = parts.reduce((n, p) => n + p.length, 0) - note.length;
    expect(header % (parts.length - 1)).toBe(0);
  });
});

describe("being put on hold", () => {
  const a = AnswerInput.parse({ call_token: "x".repeat(24), topic: "sent", said: "एक मिनट, check करके बताता हूँ", detail: "checking" });
  it("is saved as checking and does not use up a question", () => {
    const [x] = readAnswer(a, { kind: "checking" } as never, now);
    expect(x).toMatchObject({ kind: "checking", yes: null, text: null });
    expect(readFacts([ev({ ...x })]).hospital.asked).toEqual({});
  });
});
