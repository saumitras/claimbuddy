import { describe, expect, it } from "vitest";
import { CALLS_A_DAY, callsLeft, limitReached } from "@/lib/case/limits";
import { makeSession, readSession } from "@/lib/gate";
import { compose, type Turn } from "@/lib/chat/reply";
import { readFacts } from "@/lib/case/facts";

process.env.APP_SECRET ??= "test-only";

describe("calls left today", () => {
  it("uses the tighter limit", () => {
    expect(callsLeft(0, 0)).toEqual({ left: CALLS_A_DAY.claim, of: CALLS_A_DAY.claim, per: "claim" });
    expect(callsLeft(1, 11)).toEqual({ left: 1, of: CALLS_A_DAY.person, per: "person" });
    expect(callsLeft(8, 3).left).toBe(0);
  });
  it("never goes below zero, and the team has no personal limit", () => {
    expect(callsLeft(20, 40).left).toBe(0);
    expect(callsLeft(2, null)).toEqual({ left: 6, of: 8, per: "claim" });
  });
  it("says which limit it was", () => {
    expect(limitReached(callsLeft(8, 0))).toContain("This claim");
    expect(limitReached(callsLeft(0, 12))).toContain("You have used");
  });
});

describe("limit on WhatsApp", () => {
  const now = new Date("2026-12-28T12:00:00Z");
  const t: Turn = { case: { kind: "discharge", patientName: "Ramesh Kumar", hospitalName: "City Care", insurerName: "Bharat" }, facts: readFacts([]), now, want: "approve_calls", papers: [], trouble: [], hasLetter: false, hasCard: true, cardAsked: false, calling: false, heard: {} };
  it("says so once, and does not promise a call", () => {
    const r = compose({ ...t, placed: { ok: [], failed: [], limited: true } });
    expect(r.say.en).toContain("tomorrow"); expect(r.say.en).not.toContain("phoning"); expect(r.say.en).not.toContain("few minutes"); expect(r.buttons).toEqual([]);
  });
});

describe("when a session was made", () => {
  it("can be read from the cookie, so older ones can be signed out", async () => {
    const now = Date.now(), { value } = await makeSession({ kind: "person", phone: "917000000009" }, now);
    expect(await readSession(value)).toEqual({ kind: "person", phone: "917000000009", since: now });
  });
});
