import type { Kind } from "./kind";

export type CallNeed = "problem" | "insurer" | "hospital" | "letter";
/** What we must know before the insurer can be phoned about a claim. Null when we can call. */
export function callNeeds(c: { kind: Kind; hospital: string; insurer: string; letter: boolean }): CallNeed | null {
  if (c.kind !== "discharge" && c.kind !== "rejected") return "problem";
  if (!c.insurer) return "insurer";
  if (c.kind === "discharge") return c.hospital ? null : "hospital";
  return c.letter ? null : "letter";
}
