import { describe, expect, it } from "vitest";
import { compare } from "@/lib/case/compare";
import type { CaseEvent, Desk, EventBody, Topic } from "@/lib/case/events";
import { readFacts } from "@/lib/case/facts";
import { formatTime, resolveTime } from "@/lib/case/time";
import { nextStep, readBack } from "@/lib/desk/script";

const ist = (hhmm: string, day = 28) => new Date(`2026-12-${day}T${hhmm}:00+05:30`);

describe("times", () => {
  it("works out 'one hour ago' from the moment it was said (the first real call got this wrong)", () => {
    expect(formatTime(resolveTime({ minutesAgo: 60 }, ist("16:45"), "past")!.at)).toBe("3:45 pm");
  });
  it.each([
    ["2:10", "16:45", "past", ist("14:10")],
    ["2:10 pm", "16:45", "past", ist("14:10")],
    ["14:10", "16:45", "past", ist("14:10")],
    ["11", "00:20", "past", ist("23:00", 27)],
    ["12:15", "12:40", "past", ist("12:15")],
    ["12", "00:30", "past", ist("00:00")],
    ["5", "16:45", "future", ist("17:00")],
    ["9:30 am", "20:00", "future", ist("09:30", 29)],
  ] as const)("reads %s said at %s as %s", (clock, said, dir, want) => {
    expect(resolveTime({ clock }, ist(said), dir)?.at).toEqual(want);
  });
  it("gives nothing rather than guessing", () => {
    for (const clock of ["evening", "25:00", "14:10 pm", "2:75", ""]) expect(resolveTime({ clock }, ist("16:45"), "past")).toBeNull();
    expect(resolveTime({}, ist("16:45"), "past")).toBeNull();
    expect(resolveTime({ minutesAgo: -5 }, ist("16:45"), "past")).toBeNull();
  });
});

let id = 0;
type A = Partial<Extract<EventBody, { type: "call.answer" }>>;
const say = (desk: Desk, topic: Topic, a: A = {}): CaseEvent => ({
  // Ten seconds apart, like separate replies.
  id: ++id, caseId: "c", at: new Date(ist("16:45").getTime() + id * 10_000), actor: desk, door: "call",
  body: { type: "call.answer", callId: desk, desk, topic, said: "", kind: "answered", yes: null, text: null, at: null, timeBasis: null, from: null, ...a },
});
const at = (t: string) => ({ at: ist(t).toISOString(), timeBasis: "clock" as const });
const find = (events: CaseEvent[], now = "16:50") => compare(readFacts(events), ist(now));
const sent = [say("hospital", "sent", { yes: true }), say("hospital", "sent_at", at("14:10")), say("hospital", "reference", { text: "4471" })];

describe("comparing the two desks", () => {
  it("starts with nothing", () => expect(find([]).code).toBe("nothing_yet"));
  it("finds a request that was sent but never arrived, and starts no clock", () => {
    const f = find([...sent, say("insurer", "received", { yes: false })]);
    expect(f).toMatchObject({ code: "sent_not_received", whoActs: "hospital", clock: null, conflict: "Hospital: sent at 2:10 pm. Insurer: not received." });
    expect(f.next).toContain("4471");
    expect(f.evidence).toHaveLength(4);
  });
  it("runs the clock from when the insurer received it, not from when it was sent", () => {
    const f = find([...sent, say("insurer", "received", { yes: true }), say("insurer", "received_at", at("14:40"))]);
    expect(f.code).toBe("clock_running");
    expect(formatTime(f.clock!.dueAt)).toBe("5:40 pm");
  });
  it("says the time the insurer promised, until it has passed", () => {
    const e = [say("insurer", "received", { yes: true }), say("insurer", "received_at", at("14:40")), say("insurer", "decision_by", at("15:30"))];
    expect(find(e, "15:00").next).toMatch(/decide by 3:30 pm\. Under the rules, the approval is due by 5:40 pm/);
    expect(find(e, "15:31").next).toMatch(/^The approval is due by 5:40 pm/);
  });
  it("is late at exactly three hours", () => {
    const e = [say("insurer", "received", { yes: true }), say("insurer", "received_at", at("14:00"))];
    expect(find(e, "16:59").code).toBe("clock_running");
    expect(find(e, "17:00").code).toBe("late");
  });
  it("does not invent a clock when the arrival time is unknown", () =>
    expect(find([...sent, say("insurer", "received", { yes: true })])).toMatchObject({ code: "clock_unknown", clock: null }));
  it("names the paper the insurer wants", () =>
    expect(find([say("insurer", "received", { yes: true }), say("insurer", "waiting_for", { text: "implant invoice" })]).headline).toContain("implant invoice"));
  it("does not treat 'nothing is needed' as a missing paper", () =>
    expect(find([say("insurer", "received", { yes: true }), say("insurer", "received_at", at("14:40")), say("insurer", "waiting_for", { yes: false, text: "nothing" })]).code).toBe("clock_running"));
  it("flags an arrival earlier than the sending", () =>
    expect(find([...sent, say("insurer", "received", { yes: true }), say("insurer", "received_at", at("13:00"))]).conflict).toContain("1:00 pm"));
  it("puts approval first", () => expect(find([...sent, say("insurer", "received", { yes: true }), say("insurer", "decision", { yes: true })]).code).toBe("approved"));
  it("stops blaming the hospital once it has sent the request again", () => {
    const e = [...sent, say("insurer", "received", { yes: false }), say("hospital", "resend", { yes: true, ...at("16:47") })];
    expect(find(e)).toMatchObject({ code: "resent", clock: null });
    expect(nextStep("insurer", readFacts(e))).toMatchObject({ topic: "received", ask: expect.stringContaining("sent it again") });
    expect(find([...e, say("insurer", "received", { yes: false })]).code).toBe("sent_not_received");
  });
  it("says 'about' for a time it worked out", () =>
    expect(find([sent[0]!, say("hospital", "sent_at", { at: ist("15:45").toISOString(), timeBasis: "relative" }), say("insurer", "received", { yes: false })]).conflict).toContain("about 3:45 pm"));
  it("lets a later resend replace 'not received'", () =>
    expect(find([...sent, say("insurer", "received", { yes: false }), say("insurer", "received", { yes: true }), say("insurer", "received_at", at("16:48"))]).code).toBe("clock_running"));
});

describe("the first real two-desk call", () => {
  const h = (topic: Topic, a: A, hhmmss: string) => ({ ...say("hospital", topic, a), at: new Date(`2026-12-28T${hhmmss}+05:30`) });
  const real = [
    h("sent", { yes: false }, "17:34:36"),
    h("missing", { kind: "dodged" }, "17:34:44"),
    h("missing", { text: "past claim record", kind: "asked_for_paper" }, "17:34:48"),
    h("send_by", { at: ist("18:34").toISOString(), timeBasis: "relative" }, "17:34:57"),
    h("missing", { from: "family", kind: "asked_for_paper" }, "17:35:11"),
  ];
  it("tells the family it is their turn, and names the paper", () => {
    const f = find(real);
    expect(f).toMatchObject({ code: "not_sent", whoActs: "family", headline: "The hospital needs this from you: past claim record." });
    expect(f.next).toContain("6:34 pm");
  });
  it("counts a reply said in two pieces once", () => expect(readFacts(real.slice(0, 3)).hospital.asked.missing).toBe(1));
  it("tells the insurer it was never sent, instead of asking where to send it again", () => {
    const s = nextStep("insurer", readFacts([...real, say("insurer", "received", { yes: false })]));
    expect(s.topic).toBe("waiting_for");
    expect(s.ask).toContain("has not sent it yet and expects to by 6:34 pm");
  });
  it("keeps it the family's turn after the insurer says it has nothing", () =>
    expect(find([...real, say("insurer", "received", { yes: false })]).whoActs).toBe("family"));
  it("does not blame the family for a different paper named later", () => {
    const f = readFacts([...real, h("missing", { text: "doctor's signature", kind: "asked_for_paper" }, "17:35:30")]);
    expect(f.hospital.missing).toMatchObject({ text: "doctor's signature", from: null });
  });
  it("says so when the insurer needs something from the family", () =>
    expect(find([say("insurer", "received", { yes: true }), say("insurer", "waiting_for", { yes: true, text: "bank details", from: "family" })])).toMatchObject({ code: "waiting_for_paper", whoActs: "family" }));
});

describe("what to ask next", () => {
  const step = (desk: Desk, e: CaseEvent[]) => nextStep(desk, readFacts(e));
  it("walks the hospital through the questions", () => {
    expect(step("hospital", []).topic).toBe("sent");
    expect(step("hospital", sent.slice(0, 1)).topic).toBe("sent_at");
    expect(step("hospital", sent.slice(0, 2)).topic).toBe("reference");
    expect(step("hospital", sent).topic).toBeNull();
  });
  it("asks the hospital to resend as soon as the insurer says it never arrived", () =>
    expect(step("hospital", [...sent, say("insurer", "received", { yes: false })]).topic).toBe("resend"));
  it("gives the insurer the hospital's time and reference", () => {
    expect(step("insurer", sent).ask).toContain("2:10 pm");
    expect(step("insurer", [...sent, say("insurer", "received", { yes: false })]).ask).toContain("4471");
  });
  it("asks a vague desk once more, then moves on", () => {
    const vague = () => say("hospital", "sent_at", { kind: "dodged" });
    expect(step("hospital", [sent[0]!, vague()]).ask).toMatch(/once more/);
    expect(step("hospital", [sent[0]!, vague(), vague()]).topic).toBe("reference");
  });
  it("gets a callback time from a desk that is too busy to answer", () => {
    const busy = () => say("insurer", "received", { kind: "dodged" });
    expect(step("insurer", [busy()]).ask).toMatch(/only a minute/);
    expect(step("insurer", [busy(), busy()]).topic).toBe("callback");
    const e = [busy(), busy(), say("insurer", "callback", at("17:30"))];
    expect(step("insurer", e)).toMatchObject({ topic: null, ask: expect.stringContaining("5:30 pm") });
    expect(find(e).code).toBe("call_later");
  });
  it("does not ask for a callback once it has a fact", () => {
    const vague = () => say("hospital", "reference", { kind: "dodged" });
    expect(step("hospital", [...sent.slice(0, 2), vague(), vague()]).topic).toBeNull();
  });
  it("stops when a desk refuses twice, but not after one refusal, because one label can be wrong", () => {
    const no = say("insurer", "received", { kind: "refused" });
    expect(step("insurer", [no]).topic).not.toBeNull();
    expect(step("insurer", [no, say("insurer", "decision", { kind: "refused" })]).topic).toBeNull();
  });
  it("keeps the corrected reference number", () =>
    expect(readBack("hospital", readFacts([...sent, say("hospital", "reference", { text: "4417" })]))).toContain("4417"));
  it("says 'about' when the time was worked out", () =>
    expect(readBack("hospital", readFacts([sent[0]!, say("hospital", "sent_at", { at: ist("15:45").toISOString(), timeBasis: "relative" })]))).toBe("The request was sent about 3:45 pm."));
});
