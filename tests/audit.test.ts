import { expect, it } from "vitest";
import { auditOf } from "@/lib/case/audit";
import type { CaseEvent } from "@/lib/case/events";

const of = (body: object) => auditOf({ id: 1, at: new Date(), body } as unknown as CaseEvent);
const answer = { type: "call.answer", desk: "insurer", callId: "c", topic: "decision_by", said: "Dekhte hain", yes: null, at: null, text: null, from: null };

it("logs a decision with its reason, and stays quiet when no rule was involved", () => {
  expect(of({ type: "calls.approved", desks: ["insurer"] })?.verdict).toBe("Allowed");
  expect(of({ type: "hound.off", why: "family" })).toMatchObject({ verdict: "Stopped", reason: expect.stringContaining("said stop") });
  expect(of({ type: "hound.off", why: "won" })?.reason).not.toContain("said stop");
  expect(of({ type: "paper.read", paper: { unsure: ["hospital"] } })).toMatchObject({ verdict: "To check", reason: expect.stringContaining("hospital") });
  expect(of({ type: "paper.read", paper: { unsure: [] } })).toBeNull();
  expect(of({ type: "papers.deleted", count: 0 })).toBeNull();
  expect(of({ type: "case.opened", summary: "" })).toBeNull();
});
it("never counts a vague reply, and does not call a clear one vague", () => {
  expect(of({ ...answer, kind: "dodged" })?.verdict).toBe("Not counted");
  expect(of({ ...answer, kind: "checking" })).toBeNull();
  expect(of({ ...answer, kind: "gave_time", at: new Date().toISOString() })).toBeNull();
});
