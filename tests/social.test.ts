import { describe, expect, it } from "vitest";
import type { CaseEvent, EventBody } from "@/lib/case/events";
import { MOST, privateIn, savedPosts, sizeOn, socialOf } from "@/lib/case/social";

const ist = (t: string, day = 29) => new Date(`2026-12-${day}T${t}:00+05:30`);
type E = [Date, EventBody];
const line = (l: E[]): CaseEvent[] => l.map(([at, body], i) => ({ id: i + 1, caseId: "c", at, actor: "", door: "app", body }));
const c = { insurerName: "Bharat Health Insurance", patientName: "Ramesh Kumar" };
let n = 0;
const call = (at: Date, answers: [string, object][]): E[] => { n++; const k = { callId: `k${n}`, desk: "insurer" }; return [[at, { type: "call.placed", ...k } as EventBody], ...answers.map(([topic, x]): E => [at, { type: "call.answer", ...k, topic, said: "ok", kind: "answered", yes: null, text: null, at: null, timeBasis: null, from: null, ...x } as EventBody]), [new Date(at.getTime() + 60_000), { type: "call.ended", ...k, outcome: "talked", seconds: 60 } as EventBody]]; };
const got = call(ist("12:10"), [["received", { yes: true }], ["received_at", { at: ist("12:00").toISOString(), timeBasis: "clock" }], ["decision_by", { at: ist("14:00").toISOString() }]]);
const no = (said: string) => call(ist("14:05"), [["decision", { yes: false, said }], ["owner", { text: "Kavita, claims desk" }]]);
const sent = (on: string): E => [new Date(`${on}T10:00:00+05:30`), { type: "letter.sent", letterId: "l", kind: "review", on }];
const discharge = (l: E[], now: Date) => socialOf("discharge", c, line(l), now);

describe("when a public post is ready", () => {
  it("gives the insurer three hours from when it got the request, or the time the family chose", () => {
    expect(discharge(got, ist("14:59")).state).toBe("counting");
    expect(discharge(got, ist("15:00"))).toMatchObject({ state: "ready", due: ist("15:00") });
    expect(discharge([...got, [ist("12:20"), { type: "social.limit", hours: 6 }]], ist("17:59")).state).toBe("counting");
  });
  it("counts from the day the review letter went out", () => {
    expect(socialOf("rejected", c, line([sent("2026-12-20")]), ist("12:00", 26)).state).toBe("counting");
    expect(socialOf("rejected", c, line([sent("2026-12-20")]), ist("12:00", 27)).state).toBe("ready");
  });
  it("does not blame an insurer that has nothing to answer yet", () => {
    expect(discharge([], ist("20:00")).state).toBe("held");
    expect(discharge(call(ist("12:00"), [["received", { yes: false }]]), ist("20:00")).state).toBe("held");
    expect(discharge([...got, ...call(ist("13:00"), [["waiting_for", { yes: true, text: "the final bill", from: "family" }]])], ist("20:00")).state).toBe("held");
    expect(socialOf("rejected", c, line([]), ist("20:00")).state).toBe("held");
    expect(socialOf("discharge", { ...c, insurerName: "" }, line(got), ist("20:00")).state).toBe("held");
  });
  it("stops when there is a result", () => {
    expect(discharge([...got, ...call(ist("14:30"), [["decision", { yes: true }]])], ist("20:00")).state).toBe("over");
    expect(socialOf("rejected", c, line([sent("2026-12-10"), [ist("12:00"), { type: "outcome.told", result: "paid", amount: 100 }]]), ist("20:00")).state).toBe("over");
    expect(socialOf("stay", c, line([]), ist("20:00")).state).toBe("none");
  });
});

describe("what the post says", () => {
  const texts = (s: ReturnType<typeof discharge>) => { if (s.state !== "ready") throw new Error(s.state); return s.drafts; };
  it("says only what happened, and never names the patient or staff", () => {
    const d = texts(discharge([...got, ...no("Abhi doctor dekh rahe hain.")], ist("16:30")));
    expect(d.x).toContain("Bharat Health Insurance has had the discharge request for 4 hours");
    expect(d.x).toContain("2:00 pm");
    expect(d.linkedin).toContain("called the insurer 2 times");
    expect(d.linkedin).toContain("“Abhi doctor dekh rahe hain.”");
    for (const t of Object.values(d)) expect(t).not.toMatch(/Ramesh|Kumar|Kavita/);
  });
  it("leaves out a quote that names someone or holds a number", () => {
    for (const said of ["Kavita ma'am se puchiye.", "Ramesh ji ka file ruka hai.", "File 558120 pending hai."]) expect(texts(discharge([...got, ...no(said)], ist("16:30"))).linkedin).not.toContain("last answer");
  });
  it("does not mention the three hours before they are over", () => {
    expect(texts(discharge([...got, [ist("12:20"), { type: "social.limit", hours: 1 }]], ist("13:30"))).x).not.toContain("3 hours");
  });
  it("always fits on X, also with a very long company name", () => {
    const s = socialOf("discharge", { ...c, insurerName: "The Oriental and Eastern United General and Health Insurance Company of India Limited" }, line([...got, ...no("ok")]), ist("16:30"));
    expect(sizeOn("x", texts(s).x)).toBeLessThanOrEqual(MOST.x);
  });
  it("counts letters as X does, warns about private things, and keeps what was saved and posted", () => {
    expect(sizeOn("x", "नमस्ते")).toBe(6); expect(sizeOn("x", "👍")).toBe(2);
    const p = { patientName: "Ramesh Kumar", claimNumber: "BHI/CL/26/558120" };
    expect(privateIn("Ramesh is waiting, claim BHI CL 26 558120, call 98765 43210", p)).toHaveLength(3);
    expect(privateIn("Our family is waiting for 4 hours.", p)).toEqual([]);
    const s = savedPosts(line([[ist("15:00"), { type: "social.saved", network: "x", text: "mine" }], [ist("15:10"), { type: "social.posted", network: "x", text: "mine" }]]));
    expect(s.x).toEqual({ text: "mine", posted: { at: ist("15:10"), text: "mine" } });
    expect(s.linkedin).toEqual({ text: null, posted: null });
  });
});
