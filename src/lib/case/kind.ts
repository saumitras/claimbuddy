/** Where a hospital stay stands. "stay" means nothing is wrong yet, and we keep its papers ready. */
export type Kind = "new" | "stay" | "discharge" | "rejected";
/** What the family told us, once they have told us. */
export type Problem = Exclude<Kind, "new">;

/**
 * One hospital stay is one claim, from the day of admission to the last letter. So a stay that gets stuck, or is refused, goes on in the same file.
 * proven: a paper names the same patient or claim number. Without that, "it was rejected" may be about another claim.
 */
export function goesOn(from: Kind, to: Problem | null, proven: boolean): boolean {
  if (!to || from === "new" || from === "stay" || from === to) return true;
  // "He is still admitted" says nothing new about a discharge that is stuck.
  if (to === "stay") return from === "discharge";
  return from === "discharge" && proven;
}
/** A claim only moves forward. */
const ORDER: Kind[] = ["new", "stay", "discharge", "rejected"];
export const laterOf = (from: Kind, to: Problem | null): Kind => (to && ORDER.indexOf(to) > ORDER.indexOf(from) ? to : from);
