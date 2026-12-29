/** Every second: reads new WhatsApp messages, places waiting calls and tells families what came of them. Also checks every 15 seconds how calls ended and which promised times have passed, and phones insurers in Hound mode. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as { __settle?: NodeJS.Timeout };
  if (g.__settle) return;
  const { chase, hunt, nextCalls, settleCalls } = await import("./lib/server/calls");
  const { workInbox } = await import("./lib/server/inbox");
  const { tellFamilies } = await import("./lib/server/talk");
  const log = (what: string) => (e: Error) => console.error(`${what} failed:`, e.message);
  setInterval(() => { void workInbox().catch(log("inbox")); void nextCalls().catch(log("second calls")); void tellFamilies().catch(log("telling the family")); }, 1_000);
  g.__settle = setInterval(() => { settleCalls().catch(log("settling calls")); chase().catch(log("follow-ups")).then(() => hunt()).catch(log("hound mode")); }, 15_000);
}
