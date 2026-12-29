import { describe, expect, it } from "vitest";
import type { CaseEvent, EventBody } from "@/lib/case/events";
import { callFacts } from "@/lib/case/facts";
import { followUps } from "@/lib/case/followups";
import { callingHours, firmOf, houndOf, mayCallAt, nextWorkingDay, TONE } from "@/lib/case/hound";
import { composeChase, composeResult, houndOffer } from "@/lib/chat/reply";
import { nextStep, topicFor } from "@/lib/desk/script";

const ist = (t: string, day = 29) => new Date(`2026-12-${day}T${t}:00+05:30`); // the 29th is a Tuesday
type E = [Date, EventBody];
const line = (l: E[]): CaseEvent[] => l.map(([at, body], i) => ({ id: i + 1, caseId: "c", at, actor: "", door: "call", body }));
const on = (at: Date): E => [at, { type: "hound.on" }], off = (at: Date): E => [at, { type: "hound.off", why: "family" }];
let n = 0;
const said = (at: Date, topic: string, x: object = {}): E => [at, { type: "call.answer", callId: `k${n}`, desk: "insurer", topic, said: "ok", kind: "answered", yes: null, text: null, at: null, timeBasis: null, from: null, ...x } as EventBody];
const call = (at: Date, answers: [string, object?][] = [], outcome = "talked"): E[] => { n++; const end = new Date(at.getTime() + 60_000); return [[at, { type: "call.placed", callId: `k${n}`, desk: "insurer" }], ...answers.map(([t, x]) => said(at, t, x)), [end, { type: "call.ended", callId: `k${n}`, desk: "insurer", outcome, seconds: 60 } as EventBody]]; };
const no: [string, object] = ["decision", { yes: false }], got: [string, object] = ["received", { yes: true }];
const by = (t: Date): [string, object] => ["decision_by", { at: t.toISOString() }];

describe("when Hound mode calls", () => {
  it("is off until the family starts it, and off again when they stop it", () => {
    expect(houndOf("discharge", line(call(ist("12:00"), [got, no])), ist("12:30")).on).toBe(false);
    expect(houndOf("discharge", line([on(ist("12:00")), off(ist("12:01"))]), ist("12:30")).on).toBe(false);
  });
  it("calls at once, then soon after the time they gave, or in half an hour if they gave none", () => {
    expect(houndOf("discharge", line([on(ist("12:00"))]), ist("12:00"))).toMatchObject({ next: ist("12:00"), rung: 1 });
    expect(houndOf("discharge", line([on(ist("12:00")), ...call(ist("12:00"), [got, no, by(ist("16:00"))])]), ist("12:05"))).toMatchObject({ next: ist("16:03"), why: "promise", rung: 2 });
    expect(houndOf("discharge", line([on(ist("12:00")), ...call(ist("12:00"), [got, no])]), ist("12:05"))).toMatchObject({ next: ist("12:31"), why: "keep_on" });
  });
  it("tries again sooner when nobody picks up, but not for ever at that pace", () => {
    const miss = (t: string) => call(ist(t), [], "no_answer");
    expect(houndOf("discharge", line([on(ist("12:00")), ...miss("12:00")]), ist("12:05"))).toMatchObject({ next: ist("12:11"), calls: 0, rung: 1 });
    expect(houndOf("discharge", line([on(ist("12:00")), ...miss("12:00"), ...miss("12:11"), ...miss("12:22"), ...miss("12:33")]), ist("12:35")).next).toEqual(ist("13:34"));
  });
  it("calls again only from 8 am to 8 pm, unless demo phones are switched on", () => {
    const l = line([on(ist("20:00")), ...call(ist("23:15"), [got, no])]);
    expect(houndOf("discharge", l, ist("23:20"), Infinity, true).next).toEqual(ist("23:46"));
    expect([mayCallAt(ist("19:59")), mayCallAt(ist("20:00")), mayCallAt(ist("07:59")), mayCallAt(ist("08:00"))]).toEqual([true, false, false, true]);
    expect([mayCallAt(ist("23:50"), true), mayCallAt(ist("23:50"), false), mayCallAt(ist("12:00"), false)]).toEqual([true, false, true]);
  });
  it("never calls a real desk at night, on a used-up day, or on a Sunday about a letter", () => {
    expect(houndOf("discharge", line([on(ist("19:00")), ...call(ist("19:15"), [got, no])]), ist("19:20"), Infinity, false).next).toEqual(ist("19:46"));
    expect(houndOf("discharge", line([on(ist("20:00")), ...call(ist("23:15"), [got, no])]), ist("23:20"), Infinity, false).next).toEqual(ist("08:00", 30));
    expect(houndOf("discharge", line([on(ist("05:00"))]), ist("05:00"), Infinity, false).next).toEqual(ist("08:00"));
    expect(houndOf("discharge", line([on(ist("12:00")), ...call(ist("12:00"), [got, no])]), ist("12:05"), 0)).toMatchObject({ next: ist("08:00", 30), why: "limit" });
    expect(nextWorkingDay(ist("15:00", 26))).toEqual(ist("10:00", 28));
    expect([callingHours(ist("07:59")), callingHours(ist("08:00")), callingHours(ist("19:59")), callingHours(ist("20:00"))]).toEqual([false, true, true, false]);
  });
  it("stops by itself when they approve, when the family hears back, or after days without a result", () => {
    expect(houndOf("discharge", line([on(ist("12:00")), ...call(ist("12:00"), [got, ["decision", { yes: true }]])]), ist("12:05")).over).toBe("won");
    expect(houndOf("rejected", line([on(ist("12:00")), [ist("13:00"), { type: "outcome.told", result: "refused", amount: null }]]), ist("13:05")).over).toBe("refused");
    expect(houndOf("discharge", line([on(ist("12:00", 20))]), ist("12:05")).over).toBe("long");
  });
  it("waits when the insurer waits for the family, and goes on without starting the count again", () => {
    const e: E[] = [on(ist("12:00")), ...call(ist("12:00"), [got, no, ["waiting_for", { yes: true, text: "implant invoice", from: "family" }]])];
    expect(houndOf("discharge", line(e), ist("12:05"))).toMatchObject({ waits: { for: "paper", name: "implant invoice" }, next: null });
    expect(houndOf("discharge", line([...e, on(ist("13:00"))]), ist("13:00"))).toMatchObject({ waits: null, next: ist("13:00"), rung: 2, calls: 1 });
  });
  it("needs the letter first for a rejected claim, then asks every working day", () => {
    const e: E[] = [on(ist("12:00", 24)), ...call(ist("12:00", 24), [["review", { yes: true }], ["review_to", { text: "the grievance team" }]])];
    expect(houndOf("rejected", line(e), ist("12:05", 24)).waits).toEqual({ for: "letter" });
    const sent: E[] = [...e, [ist("18:00", 24), { type: "letter.sent", letterId: "l", kind: "review", on: "2026-12-24" }]];
    expect(houndOf("rejected", line(sent), ist("18:05", 24)).next).toEqual(ist("10:00", 25));
    expect(houndOf("rejected", line([...sent, ...call(ist("10:00", 26), [got, no])]), ist("11:00", 26))).toMatchObject({ next: ist("10:00", 28), why: "daily" });
  });
});

describe("what Hound mode says", () => {
  const start: E[] = [on(ist("12:00")), ...call(ist("12:00"), [got, ["received_at", { at: ist("11:00").toISOString() }], no, by(ist("15:00"))])];
  const ask = (e: CaseEvent[], now: Date, kind: "discharge" | "rejected" = "discharge") => { const { facts, letter } = callFacts(kind, e); return nextStep("insurer", facts, kind === "rejected" ? { askProof: false, papers: [], sentOn: letter?.on } : null, firmOf(kind, e, now)); };
  const placed = (t: Date): E => { n++; return [t, { type: "call.placed", callId: `k${n}`, desk: "insurer" }]; };
  it("opens with the promise they broke, and asks again what they answered last time", () => {
    const s = ask(line([...start, placed(ist("15:03"))]), ist("15:03"));
    expect(s.topic).toBe("decision");
    expect(s.ask).toContain("You told us it would be decided by 3:00 pm, and it was not.");
    expect(s.ask).toContain("a yes or a no");
  });
  it("does not say a broken promise twice in one call, and calls out a vague answer", () => {
    const e = line([...start, placed(ist("15:03")), said(ist("15:04"), "decision", { kind: "dodged" })]);
    expect(ask(e, ist("15:04")).ask).toMatch(/^That was not an answer/);
    expect(ask(e, ist("15:04")).ask).not.toContain("You told us");
  });
  it("asks for more on each call: a name, a senior, a complaint number", () => {
    const run = (calls: number) => {
      const l: E[] = [on(ist("09:00"))]; for (let i = 0; i < calls; i++) l.push(...call(ist(`${10 + i}:00`), [got, no]));
      l.push(placed(ist("14:00"))); const asked: string[] = [];
      for (let i = 0; i < 15; i++) { const s = ask(line(l), ist("14:00")); if (!s.topic) break; asked.push(s.topic); l.push(said(ist("14:01"), s.topic, s.topic === "decision" ? { yes: false } : { text: "x", yes: true, at: ist("18:00").toISOString() })); }
      return asked;
    };
    expect(run(0)).toContain("owner"); expect(run(0)).not.toContain("senior");
    expect(run(1)).toContain("senior"); expect(run(1)).not.toContain("complaint");
    expect(run(2)).toContain("complaint");
  });
  it("asks for the manager as soon as they mention one, then moves on", () => {
    const l: E[] = [on(ist("12:00")), placed(ist("12:00")), said(ist("12:01"), "received", { yes: true }), said(ist("12:01"), "received_at", { at: ist("11:00").toISOString() }), said(ist("12:02"), "decision", { yes: false }), said(ist("12:03"), "waiting_for", { kind: "dodged", points: "senior" })];
    const first = ask(line(l), ist("12:03"));
    expect(first).toMatchObject({ topic: "senior", ask: expect.stringMatching(/their name, and on which number/) }); expect(first.ask).not.toContain("not an answer");
    expect(ask(line([...l, said(ist("12:04"), "senior", { kind: "dodged", points: "senior" })]), ist("12:04"))).toEqual({ topic: "senior", ask: "What is that person's name, and on which number do we reach them?" });
    expect(ask(line([...l, said(ist("12:04"), "senior", { text: "Mr Rao" })]), ist("12:04")).topic).toBe("decision_by");
  });
  it("asks for a name when they only say it is them, and does not call that no answer", () => {
    const l: E[] = [on(ist("12:00")), placed(ist("12:00")), said(ist("12:01"), "received", { yes: true }), said(ist("12:01"), "received_at", { at: ist("11:00").toISOString() }), said(ist("12:02"), "decision", { yes: false }), said(ist("12:03"), "waiting_for", { yes: false }), said(ist("12:03"), "decision_by", { at: ist("13:00").toISOString() }), said(ist("12:04"), "owner", { kind: "dodged", points: "self" })];
    const s = ask(line(l), ist("12:04")); expect(s).toMatchObject({ topic: "owner", ask: expect.stringContaining("What is your own name") }); expect(s.ask).not.toContain("not an answer");
    expect(ask(line([...l, said(ist("12:05"), "owner", { text: "Suresh" })]), ist("12:05")).ask).toContain("The file is with: Suresh.");
  });
  it.each([null, "senior", "self"])("ends every call, however little they say (%s)", (points) => {
    const l: E[] = [...start, placed(ist("15:03"))]; let i = 0;
    for (; i < 40; i++) { const s = ask(line(l), ist("15:04")); if (!s.topic) break; l.push(said(new Date(ist("15:04").getTime() + i * 10_000), s.topic, { kind: "dodged", points })); }
    expect(i).toBeLessThanOrEqual(13);
  });
  it("says when it will call again, and thanks them once it is approved", () => {
    const l: E[] = [...start, placed(ist("15:03")), said(ist("15:04"), "decision", { yes: false }), said(ist("15:04"), "waiting_for", { yes: false }), said(ist("15:05"), "decision_by", { at: ist("17:00").toISOString() }), said(ist("15:05"), "owner", { text: "Kavita" }), said(ist("15:05"), "senior", { text: "Mr Rao" })];
    expect(ask(line(l), ist("15:06"))).toMatchObject({ topic: null, ask: expect.stringContaining("The file is with: Kavita."), bye: expect.stringContaining("call again soon after 5:00 pm") });
    expect(ask(line([...start, placed(ist("15:03")), said(ist("15:04"), "decision", { yes: true })]), ist("15:06")).ask).not.toMatch(/call again|will decide by/);
  });
  it("reads the details back as a question, and keeps the goodbye for after the answer", () => {
    const s = ask(line([...start, placed(ist("15:03")), said(ist("15:04"), "decision", { yes: true })]), ist("15:06"));
    expect(s.ask).toContain("Is all of this right?"); expect(s.ask).not.toMatch(/end the call/); expect(topicFor(s)).toBe("confirm");
    expect(s).toMatchObject({ topic: null, bye: "Thank them and end the call." });
  });
  it("asks about the letter once it is sent, not about the rejection again", () => {
    const e = line([on(ist("12:00", 24)), ...call(ist("12:00", 24), [["review_to", { text: "grievance team" }]]), [ist("18:00", 24), { type: "letter.sent", letterId: "l", kind: "review", on: "2026-12-24" }], placed(ist("10:00", 28))]);
    const s = ask(e, ist("10:00", 28), "rejected");
    expect(s).toMatchObject({ topic: "received", ask: expect.stringContaining("24 Dec 2026") });
    expect(s.ask).not.toContain("You have had");
  });
  it("keeps the voice agent civil", () => expect(TONE(firmOf("discharge", line(start), ist("15:03"))!)).toMatch(/call number 2.*Never shout, insult or threaten/));
  it("stays polite outside Hound mode, and still asks for news on a second call", () => {
    const e = line([...start.slice(1), placed(ist("15:03"))]), s = nextStep("insurer", callFacts("discharge", e).facts);
    expect(s).toEqual({ topic: "decision", ask: "Has the final approval been given?" });
  });
});

describe("what the family hears", () => {
  const now = ist("15:10"), late = line([...call(ist("11:30"), [got, ["received_at", { at: ist("11:00").toISOString() }], no])]);
  it("is offered Hound mode when the insurer is late, within WhatsApp's three short buttons", () => {
    const r = composeResult(callFacts("discharge", late).facts, now, [], houndOf("discharge", late, now));
    expect(r.buttons.map((b) => b.id)).toEqual(["call:insurer", "hound:on", "call:no"]);
    for (const b of [...r.buttons, ...houndOffer().buttons]) for (const t of [b.en, b.hi, b.hl]) expect(t.length).toBeLessThanOrEqual(20);
  });
  it("hears the next call time and can stop, with no question to answer", () => {
    const e = line([on(ist("14:00")), ...call(ist("15:03"), [got, no, ["owner", { text: "Kavita" }]])]), r = composeResult(callFacts("discharge", e).facts, now, [], houndOf("discharge", e, now));
    expect(r.say.en).toContain("Kavita"); expect(r.say.en).toContain("3:34 pm"); expect(r.say.en).not.toContain("Shall I");
    expect(r.buttons.map((b) => b.id)).toEqual(["hound:off"]);
  });
  it("hears that the review was approved", () => {
    const e = line([[ist("10:00", 24), { type: "letter.sent", letterId: "l", kind: "review", on: "2026-12-24" }], on(ist("11:00")), ...call(ist("12:00"), [got, ["decision", { yes: true }]])]), { facts } = callFacts("rejected", e);
    expect(composeChase(facts, [], now, houndOf("rejected", e, now))).toMatchObject({ buttons: [{ id: "outcome:paid" }], say: { en: expect.stringContaining("approved now") } });
  });
  it("counts days promised after the letter from the day they said it", () => {
    const e = line([[ist("10:00", 20), { type: "letter.sent", letterId: "l", kind: "review", on: "2026-12-20" }], ...call(ist("12:00"), [got, ["review_by", { at: ist("12:00", 31).toISOString() }]])]);
    expect(followUps("rejected", e, now).find((f) => f.topic === "review_by")!.dueAt).toEqual(ist("12:00", 31));
  });
});
