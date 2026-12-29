import type { EventBody } from "./events";

type Answer = Pick<Extract<EventBody, { type: "call.answer" }>, "text" | "at" | "yes">;
const TIME = /(?<!\p{L})(?:\d{1,2}(?:[:.]\d{2})(?:\s?(?:[ap]m\b|[ap]\.m\.))?|\d{1,2}\s?(?:[ap]m\b|[ap]\.m\.|o'?clock|baje|बजे)|(?:do |दो )?(?:\d{1,3}|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|half an|ek|do|teen|char|paanch|das|pandrah|bees|tees|dhai|dedh|aadha|एक|दो|तीन|चार|पाँच|पांच|आधा|आधे)\s(?:minutes?|mins?|hours?|days?|ghanta|ghante|din|मिनट|घंटा|घंटे|दिन)|abhi|just now|right now|अभी)/iu;
const NO = /(?<!\p{L})(?:not|no|nahi|nahin|haven't|hasn't|didn't|नहीं)(?!\p{L})/iu, YES = /(?<!\p{L})(?:yes|haan|han ji|approved|received|हाँ|हां|जी)(?!\p{L})/iu;

/** The few words in a desk's reply that we took the answer from. They are always the desk's own words, never ours. */
export function keyPart(said: string, a: Answer): [number, number] | null {
  const text = a.text?.trim(), at = text ? said.toLowerCase().indexOf(text.toLowerCase()) : -1;
  if (text && at >= 0) return [at, at + text.length];
  const m = (a.at ? TIME : a.yes === true ? YES : a.yes === false ? NO : null)?.exec(said);
  return m ? [m.index, m.index + m[0].length] : null;
}
/** Splits a reply into plain and marked pieces, using every answer that came from it. */
export function markReply(line: string, answers: (Answer & { said: string })[]): { text: string; key: boolean }[] {
  const cuts = answers.flatMap((a) => {
    const start = line.indexOf(a.said), part = start >= 0 ? keyPart(a.said, a) : a.said.includes(line) ? keyPart(line, a) : null, from = Math.max(0, start);
    return part ? [[from + part[0], from + part[1]] as const] : [];
  }).sort((x, y) => x[0] - y[0]);
  const out: { text: string; key: boolean }[] = []; let i = 0;
  for (const [s, e] of cuts) { if (s < i) continue; if (s > i) out.push({ text: line.slice(i, s), key: false }); out.push({ text: line.slice(s, e), key: true }); i = e; }
  if (i < line.length) out.push({ text: line.slice(i), key: false });
  return out;
}
