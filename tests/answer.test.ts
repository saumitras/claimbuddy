import { describe, expect, it } from "vitest";
import { aboutReadBack, AnswerInput, correction, detailInWords, readAnswer, saysWrong } from "@/lib/desk/answer";
import { clockWasSaid, looksLikeName, personFromWords, referenceWasSaid } from "@/lib/desk/verify";
import { formatTime } from "@/lib/case/time";

const now = new Date("2026-12-28T16:45:00+05:30");
type J = NonNullable<Parameters<typeof readAnswer>[1]>;
/** By default Prism agrees with the voice model. */
const read = (x: Record<string, unknown>, j: Partial<J> | null = {}) => {
  const a = AnswerInput.parse({ call_token: "x".repeat(32), ...x });
  return readAnswer(a, j && { kind: "answered", answer: a.yes_or_no === false ? "no" : "yes", confidence: 0.95, from: null, ...j }, now);
};
const time = (a?: { at: string | null }) => (a?.at ? formatTime(new Date(a.at)) : null);

describe("numbers must be in the desk's own words", () => {
  it.each([["2:10", "2 बजकर 10 मिनट पर भेजा"], ["14:10", "दो बजकर दस मिनट"], ["2:10", "sent it at 2:10"], ["14:10", "1410 hours"], ["1:30", "डेढ़ बजे"], ["2:30", "dhai baje"], ["2:45", "पौने तीन बजे"], ["11", "gyarah baje"], ["3:30", "साढ़े तीन बजे"]])(
    "accepts %s from %s", (c, s) => expect(clockWasSaid(c, s)).toBe(true));
  it.each([["3:30", "1 घंटे पहले"], ["1:00", "1 घंटे पहले"], ["4:00", "थोड़ी देर पहले"], ["5:00", "shaam ko"], ["1:00", "one hour ago"]])(
    "rejects %s from %s", (c, s) => expect(clockWasSaid(c, s)).toBe(false));
  it("checks reference numbers", () => {
    expect(referenceWasSaid("1234", "1 2 3 4।")).toBe(true);
    expect(referenceWasSaid("4471", "चार चार सात एक")).toBe(true);
    expect(referenceWasSaid("CL-4471", "it is CL 4471")).toBe(true);
    expect(referenceWasSaid("4471", "4417 hai")).toBe(false);
  });
});

describe("turning a reply into facts", () => {
  it("fixes the first real call: the invented 3:30 is dropped and code works out 3:45", () => {
    const [a] = read({ topic: "sent_at", said: "1 घंटे पहले।", clock_time: "3:30 pm", minutes_ago: "60" });
    expect(time(a)).toBe("3:45 pm");
    expect(a!.timeBasis).toBe("relative");
  });
  it("records an invented time as no answer when nothing else was said", () =>
    expect(read({ topic: "sent_at", said: "थोड़ी देर पहले", clock_time: "4:15 pm" })[0]).toMatchObject({ at: null, kind: "dodged" }));
  it("takes several facts from one reply", () => {
    const f = read({ topic: "sent", said: "Yes, sent at 2:10, reference 4471", yes_or_no: "yes", clock_time: "2:10", reference: "4471" });
    expect(f.map((x) => x.topic)).toEqual(["sent", "sent_at", "reference"]);
    expect(time(f[1])).toBe("2:10 pm");
  });
  it("reads 'no, by 5 pm' as a promise, not as the time it was sent", () => {
    const f = read({ topic: "sent", said: "No, by 5 pm", yes_or_no: "no", clock_time: "5 pm" });
    expect(f.map((x) => x.topic)).toEqual(["sent", "send_by"]);
    expect(time(f[1])).toBe("5:00 pm");
  });
  it("accepts blanks the way voice models write them", () =>
    expect(read({ topic: "received", said: "नहीं", yes_or_no: "No", clock_time: "null", minutes_ago: "unknown", detail: "" })[0]).toMatchObject({ yes: false, at: null, text: null }));
  it("does not list 'nothing' as a missing paper", () =>
    expect(read({ topic: "waiting_for", said: "No, nothing needed", yes_or_no: "no", detail: "nothing" })[0]).toMatchObject({ yes: false, text: null }));
  it("saves nothing for small talk, instead of failing the call", () => {
    for (const topic of ["none", "", "confirm", undefined]) expect(read({ topic, said: "जी हाँ, बोलिए" })).toEqual([]);
  });
  it("does not turn 'I am busy' into 'not received' (the voice model did this)", () => {
    const busy = { topic: "received", said: "अभी busy हूँ, बाद में फोन कीजिए", yes_or_no: "no", detail: "user is busy, asked to call later" };
    expect(read(busy, { kind: "dodged", answer: "not_said" })[0]).toMatchObject({ yes: null, kind: "dodged" });
    expect(read(busy, null)[0]).toMatchObject({ yes: null });
  });
  it("does not take a yes the second model heard as a no", () =>
    expect(read({ topic: "received", said: "nothing came", yes_or_no: "yes" }, { answer: "no" })[0]!.yes).toBeNull());
  it("keeps the voice model's answer when Prism is unsure", () =>
    expect(read({ topic: "resend", said: "ठीक है, अभी दोबारा भेज दिया", yes_or_no: "yes", minutes_ago: 0 }, { answer: "not_said", confidence: 0.36 })[0]!.yes).toBe(true));
  it("does not list a brush-off as a missing paper", () => {
    for (const topic of ["waiting_for", "missing", "resend_to"])
      expect(read({ topic, said: "बाद में फोन कीजिए", yes_or_no: "", detail: "call later" }, { kind: "dodged", answer: "not_said" })[0]).toMatchObject({ yes: null, text: null });
  });
  it("does not ask again for a paper they already named", () =>
    expect(read({ topic: "decision", said: "नहीं, हॉस्पिटल ने implant का invoice नहीं भेजा", yes_or_no: "no", detail: "implant invoice" }, { kind: "asked_for_paper" }))
      .toMatchObject([{ topic: "decision", yes: false }, { topic: "waiting_for", yes: true, text: "implant invoice" }]));
  it("keeps who has to send a paper, from the real call", () =>
    expect(read({ topic: "missing", said: "नहीं, आपको भेजना होगा। हमारे पास रिकॉर्ड नहीं है आपका।", detail: "hospital does not have record, family needs to send", paper: "" }, { kind: "asked_for_paper", answer: "not_said", from: "family" })[0])
      .toMatchObject({ topic: "missing", from: "family", text: null }));
  it("takes the promise in 'not yet, another hour'", () => {
    const f = read({ topic: "sent", said: "अभी तो थोड़ा टाइम लगेगा, 1 घंटा और लगेगा।", yes_or_no: "no", minutes_from_now: 60 }, { kind: "gave_time" });
    expect(f.map((x) => x.topic)).toEqual(["sent", "send_by"]);
    expect(time(f[1])).toBe("5:45 pm");
  });
  it("lists a named paper", () =>
    expect(read({ topic: "waiting_for", said: "implant का invoice नहीं भेजा", detail: "implant invoice" }, { kind: "asked_for_paper" })[0]).toMatchObject({ yes: true, text: "implant invoice" }));
  it("takes 'that number is not in our system' as an answer, not a dodge", () =>
    expect(read({ topic: "check_reference", said: "यह नंबर हमारे सिस्टम में नहीं है", yes_or_no: "no" }, { kind: "answered", answer: "no" })[0]).toMatchObject({ yes: false, kind: "answered" }));
  it("keeps a refusal as a refusal", () => expect(read({ topic: "received", said: "I cannot share that" }, { kind: "refused", answer: "not_said" })[0]!.kind).toBe("refused"));
});

describe("a reason for a rejection", () => {
  const said = { topic: "reject_reason", said: "क्लॉज़ 4.1, पुरानी बीमारी थी।", detail: "clause 4.1, pre-existing disease" };
  it("is kept when the reply was an answer", () => expect(read(said, { kind: "answered", answer: "not_said" })[0]!.text).toBe("clause 4.1, pre-existing disease"));
  it("is asked again when we are not sure what the reply was", () => expect(read(said, { kind: null, answer: "not_said" })[0]!).toMatchObject({ text: null, kind: "dodged" }));
});

describe("who has the file, in Hound mode", () => {
  const hear = (x: Record<string, unknown>, person: { points: "senior" | "self" | null; named: boolean } | null, kind: J["kind"] = "answered") =>
    readAnswer(AnswerInput.parse({ call_token: "x".repeat(32), ...x }), { kind, answer: "not_said", confidence: 0.9, from: null }, now, person)[0]!;
  it("does not take 'I am handling it' for a name, as it did on the test call of 29 December", () => {
    expect(hear({ topic: "owner", said: "मैं ही कर रहा हूँ।", detail: "current agent is handling it" }, { points: "self", named: false })).toMatchObject({ text: null, kind: "dodged", points: "self" });
    expect(hear({ topic: "senior", said: "मैं एक घंटे में सेटल कर दूँगा इसको।", detail: "will settle in one hour" }, { points: "self", named: false }, "gave_time")).toMatchObject({ text: null, points: "self" });
  });
  it("keeps a name, and a senior's number", () => {
    expect(hear({ topic: "owner", said: "मेरा नाम सुरेश है।", detail: "Suresh" }, { points: null, named: true })).toMatchObject({ text: "Suresh", kind: "answered" });
    expect(hear({ topic: "senior", said: "Mr Deshpande se baat kijiye", detail: "Mr Deshpande" }, { points: "senior", named: true }, "dodged")).toMatchObject({ text: "Mr Deshpande" });
    expect(hear({ topic: "senior", said: "manager ka extension 204 hai", detail: "manager, extension 204" }, { points: "senior", named: false })).toMatchObject({ text: "manager, extension 204" });
    expect(hear({ topic: "senior", said: "manager se baat karo", detail: "manager, extension 204" }, { points: "senior", named: false })).toMatchObject({ text: null, points: "senior" });
  });
  it("knows a name from a note, and the manager from a name, when Prism does not answer", () => {
    expect(["Kavita", "Kundan Mishra", "Mr Rao, extension 204", "Mr. Deshpande"].map(looksLikeName)).toEqual([true, true, true, true]);
    expect(["will settle in one hour", "current agent is handling it", "Manager", "Current agent is handling it", "the manager"].map(looksLikeName)).toEqual([false, false, false, false, false]);
    expect(personFromWords("हमारे मैनेजर से बात करिए अब आप।", null)).toEqual({ points: "senior", named: false });
    expect(personFromWords("मैं ही कर रहा हूँ।", "current agent is handling it")).toEqual({ points: "self", named: false });
    expect(personFromWords("नहीं, कुछ नहीं चाहिए।", null)).toEqual({ points: null, named: false });
  });
  it("notes that they sent us to the manager", () => expect(hear({ topic: "waiting_for", said: "हमारे मैनेजर से बात करिए अब आप।" }, { points: "senior", named: false }, "dodged")).toMatchObject({ kind: "dodged", points: "senior" }));
});

describe("the answer to 'is all of this right?'", () => {
  const wrong = (yes_or_no: string | null, j: { answer: J["answer"]; confidence?: number } | null) =>
    saysWrong(AnswerInput.parse({ call_token: "x".repeat(32), topic: "confirm", said: "ok", yes_or_no }), j && { kind: "answered", confidence: 0.9, from: null, ...j });
  it("is told apart from small talk, and is never saved as a fact", () => {
    expect([{ topic: "confirm" }, { topic: "which_detail" }, { topic: "none" }, null].map(aboutReadBack)).toEqual(["confirm", "which_detail", null, null]);
    expect(AnswerInput.parse({ call_token: "x".repeat(32), topic: "confirm", said: "हाँ, सही है।" }).topic).toBeNull();
  });
  it("opens the details again only when they say something is wrong", () => {
    expect([wrong("no", { answer: "no" }), wrong("no", null), wrong(null, { answer: "no" })]).toEqual([true, true, true]);
    const alone = (said: string) => saysWrong(AnswerInput.parse({ call_token: "x".repeat(32), topic: "confirm", said }), null);
    expect(["नहीं, नाम गलत है।", "Galat hai.", "हाँ, सही है।", "Haan theek hai."].map(alone)).toEqual([true, true, false, false]);
    expect([wrong("yes", { answer: "yes" }), wrong("no", { answer: "yes" }), wrong("yes", { answer: "no" }), wrong(null, { answer: "not_said" }), wrong(null, { answer: "no", confidence: 0.5 })]).toEqual([false, false, false, false, false]);
  });
  it("knows the detail from a single word, and leaves the rest to Prism", () => {
    const read = ["decision_by", "senior", "owner"] as const, which = (said: string) => detailInWords(said, [...read]);
    expect(["नाम।", "Naam galat hai.", "the name"].map(which)).toEqual(["owner", "owner", "owner"]);
    expect(["नाम सही है।", "टाइम गलत है।", "नंबर।", "कुछ नहीं, सब ठीक है।"].map(which)).toEqual([null, null, null, null]);
    expect(detailInWords("नंबर।", ["sent_at", "reference"])).toBe("reference");
  });
  it("takes a correction that came with the reply, and leaves the rest to be asked", () => {
    const fix = (topic: "owner" | "decision_by" | "decision", x: object) => correction(AnswerInput.parse({ call_token: "x".repeat(32), topic: "confirm", yes_or_no: "no", ...x }), topic, now);
    expect(fix("owner", { said: "नहीं, मेरा नाम कुंदन शर्मा है।", detail: "Kundan Sharma" })).toMatchObject({ topic: "owner", text: "Kundan Sharma", yes: null });
    expect(fix("owner", { said: "नाम गलत है।" })).toBeNull();
    expect(time(fix("decision_by", { said: "नहीं, पाँच बजे", clock_time: "5:00 pm" })!)).toBe("5:00 pm");
    expect(fix("decision", { said: "नहीं, approve तो हो गया है।" })).toBeNull(); // their "no" is not "not approved"
  });
});
