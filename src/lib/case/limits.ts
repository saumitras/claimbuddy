/** How many calls may go out in one day in India. Follow-up calls count too. A call that could not be placed does not. */
export const CALLS_A_DAY = { claim: 8, person: 12 } as const;
export type CallsLeft = { left: number; of: number; per: "claim" | "person" };

/** The tighter of the two limits. A person is null for the team and for follow-ups nobody tapped for. */
export function callsLeft(claimUsed: number, personUsed: number | null): CallsLeft {
  const claim = Math.max(0, CALLS_A_DAY.claim - claimUsed), person = personUsed === null ? Infinity : Math.max(0, CALLS_A_DAY.person - personUsed);
  return person < claim ? { left: person, of: CALLS_A_DAY.person, per: "person" } : { left: claim, of: CALLS_A_DAY.claim, per: "claim" };
}
export const limitReached = (l: CallsLeft) => (l.per === "claim" ? `This claim has used its ${l.of} calls for today. You can call again tomorrow.` : `You have used your ${l.of} calls for today. You can call again tomorrow.`);
