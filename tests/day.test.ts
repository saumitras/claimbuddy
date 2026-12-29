import { describe, expect, it } from "vitest";
import { dayOf } from "@/lib/case/day";
import type { CaseEvent, EventBody } from "@/lib/case/events";
import { pathOf } from "@/lib/case/path";
import { statusOf } from "@/lib/case/status";
import { keyPart, markReply } from "@/lib/case/words";

const at = (hhmm: string) => new Date(`2026-12-28T${hhmm}:00+05:30`);
let n = 0;
const ev = (time: string, body: EventBody): CaseEvent => ({ id: ++n, caseId: "c", at: at(time), actor: "x", door: "call", body });
const answer = (topic: string, more: object) => ({ type: "call.answer", callId: "i1", desk: "insurer", topic, said: "x", kind: "answered", yes: null, text: null, at: null, timeBasis: null, from: null, ...more }) as EventBody;
const placed = ev("17:30", { type: "call.placed", callId: "i1", desk: "insurer" }), ended = ev("17:32", { type: "call.ended", callId: "i1", desk: "insurer", outcome: "talked", seconds: 90 });
const got = [placed, ev("17:31", answer("received", { yes: true })), ev("17:31", answer("received_at", { at: at("17:07").toISOString(), timeBasis: "clock" })), ev("17:31", answer("decision_by", { at: at("19:00").toISOString(), kind: "gave_time" })), ended];

describe("the day of a discharge", () => {
  it("draws nothing before the first call", () => expect(dayOf([], at("18:00"))).toBeNull());
  it("counts three hours from the insurer's own receipt time", () => {
    const d = dayOf(got, at("21:48"))!;
    expect(d.clock).toMatchObject({ start: at("17:07"), due: at("20:07"), end: at("21:48"), approved: false });
    expect(d.promises).toEqual([{ at: at("19:00"), desk: "insurer", state: "missed" }]);
    expect(d.calls).toEqual([{ at: at("17:30"), desk: "insurer", answered: true }]);
    expect(d.ticks.length).toBeGreaterThan(2);
    expect(d.ticks.length).toBeLessThan(9);
  });
  it("shows an open promise before it is due, and keeps everything inside the picture", () => {
    const d = dayOf(got, at("18:00"))!;
    expect(d.promises[0]!.state).toBe("open");
    for (const x of [d.clock!.start, d.clock!.due, d.now!]) { expect(x >= d.from).toBe(true); expect(x <= d.to).toBe(true); }
  });
  it("still has time marks a few minutes after the first call", () => expect(dayOf([placed, ended], at("17:34"))!.ticks.length).toBeGreaterThan(2));
  it("says a stuck claim is with whoever has to act", () => {
    const h = ev("17:20", { ...answer("sent", { yes: true }), desk: "hospital", callId: "h1" } as EventBody), i = ev("17:31", answer("received", { yes: false }));
    expect(pathOf("discharge", [placed, h, i], at("17:40")).find((s) => s.state === "stuck")).toMatchObject({ name: "Insurer receives it", holder: "hospital" });
  });
  it("stops at the approval", () => {
    const d = dayOf([...got, ev("18:40", answer("decision", { yes: true }))], at("23:00"))!;
    expect(d.now).toBeNull();
    expect(d.clock).toMatchObject({ end: at("18:40"), approved: true });
    expect(d.to < at("21:00")).toBe(true);
  });
  it("covers at most one day when a case runs long", () => {
    const d = dayOf(got, new Date(at("18:00").getTime() + 5 * 86_400_000))!;
    expect(d.to.getTime() - d.from.getTime()).toBeLessThan(28 * 3_600_000);
  });
});

describe("marked words", () => {
  const a = (more: object) => ({ text: null, at: null, yes: null, ...more });
  const word = (said: string, x: object) => { const r = keyPart(said, a(x)); return r && said.slice(...r); };
  it("marks the exact words an answer came from", () => {
    expect(word("The number is BHI-CC-88213, please note.", { text: "BHI-CC-88213" })).toBe("BHI-CC-88213");
    expect(word("We got it around 5:07 pm today.", { at: "x" })).toBe("5:07 pm");
    expect(word("Give us half an hour more.", { at: "x" })).toBe("half an hour");
    expect(word("Sir thoda time lagega, do ghante aur de dijiye.", { at: "x" })).toBe("do ghante");
    expect(word("Das minute pehle aayi hai.", { at: "x" })).toBe("Das minute");
    expect(word("Do dhai ghante mein ho jayega.", { at: "x" })).toBe("Do dhai ghante");
    expect(word("Theek hai, abhi dobara upload kar diya.", { at: "x" })).toBe("abhi");
    expect(word("No, it has not come.", { yes: false })).toBe("No");
    expect(word("नहीं मिला है", { yes: false })).toBe("नहीं");
  });
  it("marks nothing it cannot find", () => { expect(word("Please hold.", { yes: true })).toBeNull(); expect(word("Knowing that, now", { yes: false })).toBeNull(); });
  it("never changes the desk's words", () => {
    const line = "Yes. We got it at 5:07 pm. Decision by 7 pm.";
    const parts = markReply(line, [{ said: "We got it at 5:07 pm.", ...a({ at: "x" }) }, { said: "Decision by 7 pm.", ...a({ at: "x" }) }]);
    expect(parts.map((p) => p.text).join("")).toBe(line);
    expect(parts.filter((p) => p.key).map((p) => p.text)).toEqual(["5:07 pm", "7 pm"]);
  });
});

describe("the claim page while the phone rings", () => {
  const placed = (time: string, desk: "hospital" | "insurer", callId: string) => ev(time, { type: "call.placed", callId, desk });
  it("says who we are calling, and does not ask for a yes that was given", () => {
    expect(statusOf("discharge", [placed("15:00", "hospital", "a")], at("15:01"))).toMatchObject({ headline: "We are calling the hospital now.", whoActs: "claimbuddy" });
    expect(statusOf("discharge", [placed("15:00", "hospital", "a"), placed("15:00", "insurer", "b")], at("15:01")).headline).toBe("We are calling the hospital and the insurer now.");
  });
  it("asks again once the call is over, or was lost", () => {
    const over = ev("15:01", { type: "call.ended", callId: "a", desk: "hospital", outcome: "no_answer", seconds: null });
    expect(statusOf("discharge", [placed("15:00", "hospital", "a"), over], at("15:02")).whoActs).toBe("family");
    expect(statusOf("discharge", [placed("12:00", "hospital", "a")], at("15:00")).whoActs).toBe("family");
  });
});
