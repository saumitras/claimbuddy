import type { ReplyKind, Sender } from "@/lib/case/events";
import type { SpokenTime } from "@/lib/case/time";

/**
 * The voice model reports what a desk said. These checks make sure the numbers it
 * reports are really in the desk's words. On the first test call it turned
 * "one hour ago" into a clock time nobody had said.
 */

const DEVANAGARI = "०१२३४५६७८९";
const latinDigits = (s: string) => s.replace(/[०-९]/g, (d) => String(DEVANAGARI.indexOf(d)));

const WORDS: Record<string, number> = {
  zero: 0, shunya: 0, "शून्य": 0, "ज़ीरो": 0, "जीरो": 0,
  one: 1, ek: 1, "एक": 1, "वन": 1, two: 2, do: 2, "दो": 2, "टू": 2, three: 3, teen: 3, "तीन": 3, "थ्री": 3,
  four: 4, char: 4, chaar: 4, "चार": 4, "फोर": 4, five: 5, paanch: 5, panch: 5, "पांच": 5, "पाँच": 5, "फाइव": 5,
  six: 6, chhe: 6, che: 6, chhah: 6, "छह": 6, "छः": 6, "छे": 6, "सिक्स": 6, seven: 7, saat: 7, "सात": 7, "सेवन": 7,
  eight: 8, aath: 8, "आठ": 8, "एट": 8, nine: 9, nau: 9, "नौ": 9, "नाइन": 9,
  ten: 10, das: 10, "दस": 10, eleven: 11, gyarah: 11, "ग्यारह": 11, twelve: 12, barah: 12, "बारह": 12,
};
const HALF: Record<string, number> = Object.fromEntries(([["dedh", 1], ["डेढ़", 1], ["dhai", 2], ["ढाई", 2]] as const).map(([w, n]) => [w.normalize("NFC"), n]));
const QUARTER_TO = /(^|\s)(paune|quarter to|पौने)(\s|$)/i;

const tokens = (s: string) => latinDigits(s.normalize("NFC")).toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

/** True if the hour of a clock time appears in the desk's words. */
export function clockWasSaid(clock: string, said: string): boolean {
  const hour = Number(/^\s*(\d{1,2})/.exec(latinDigits(clock))?.[1] ?? NaN);
  if (Number.isNaN(hour)) return false;
  const twelve = hour % 12 || 12;
  const words = tokens(said);
  const heard = new Set<number>();
  for (const w of words) {
    if (/^\d+$/.test(w)) {
      heard.add(Number(w));
      if (w.length === 3 || w.length === 4) heard.add(Number(w.slice(0, -2))); // "1410"
    }
    if (w in WORDS) heard.add(WORDS[w]!);
    if (w in HALF) heard.add(HALF[w]!);
  }
  if (QUARTER_TO.test(said)) heard.forEach((n) => heard.add(n === 1 ? 12 : n - 1));
  if (!heard.has(hour) && !heard.has(twelve)) return false;
  if (/\d{3,4}\s*(hours|hrs)/i.test(latinDigits(said))) return true; // "1410 hours" is a clock time
  // "1 घंटे पहले" holds a number, but it is a length of time and not a clock time.
  return !/(घंट|घण्ट|ghant|hour|मिनट पहले|minute[s]? ago|minat pehle)/i.test(said) || /(बजे|बजकर|baje|bajkar|o'?clock|\bam\b|\bpm\b|\d[:.]\d{2})/i.test(said);
}

/** True if every digit of the reference number was spoken, in order. */
export function referenceWasSaid(reference: string, said: string): boolean {
  const want = latinDigits(reference).replace(/\D/g, "");
  if (!want) return false;
  const heard = tokens(said).map((w) => (w in WORDS ? String(WORDS[w]) : w.replace(/\D/g, ""))).join("");
  return heard.includes(want);
}

/** True if every number in the model's note was spoken. "clause 4.1" needs a four and a one. */
export const digitsWereSaid = (note: string, said: string) => (latinDigits(note).match(/\d+/g) ?? []).every((n) => referenceWasSaid(n, said));

const COUNT: Record<string, number> = { ...WORDS, fifteen: 15, pandrah: 15, "पंद्रह": 15, "पन्द्रह": 15, "फिफ्टीन": 15, twenty: 20, bees: 20, "बीस": 20, thirty: 30, tees: 30, "तीस": 30, "थर्टी": 30 };
const NFC = Object.fromEntries(Object.entries(COUNT).map(([k, v]) => [k.normalize("NFC"), v]));
/** "Within 15 days", "do hafte", "एक महीना", in days. Read from the desk's own words, never from the model. */
export function daysSaid(said: string): number | null {
  const w = tokens(said);
  let best: number | null = null;
  w.forEach((x, i) => {
    const unit = /^(days?|din|दिन|दिनों|डेज|डेज़|working|business)$/.test(x) ? 1 : /^(weeks?|hafte?|हफ्ते|हफ़्ते|हफ्ता|हफ़्ता|सप्ताह|वीक)$/.test(x) ? 7 : /^(months?|mahin[ae]|महीने|महीना|मंथ)$/.test(x) ? 30 : 0;
    if (!unit || !i) return;
    const prev = w[i - 1]!, n = /^\d+$/.test(prev) ? Number(prev) : (NFC[prev] ?? 0);
    // "10 to 15 days" means they have until 15.
    if (n > 0 && n * unit <= 180) best = Math.max(best ?? 0, n * unit);
  });
  return best;
}

export function checkSpokenTime(t: SpokenTime, said: string): SpokenTime {
  return { ...t, clock: t.clock && clockWasSaid(t.clock, said) ? t.clock : null };
}

/** Prism's reading of a reply. */
export type Judgement = { kind: ReplyKind | null; answer: "yes" | "no" | "not_said"; confidence: number; from: Sender | null };
/** Who they pointed us to, and whether they gave a person's name. */
export type Person = { points: "senior" | "self" | null; named: boolean };

const CLEAR = /(^|\s)(हाँ|हां|जी|नहीं|नही|haan|han|nahi|nahin|yes|no|not)(?=\s|$|[,.।!?])/i;

/**
 * A yes or no counts only if both models heard it. "I am busy, call later" once came
 * back from the voice model as "no, not received".
 */
export function agreedYesNo(claimed: boolean | null, said: string, j: Judgement | null): boolean | null {
  if (claimed === null) return null;
  if (!j) return CLEAR.test(said) ? claimed : null;
  if (j.answer === "not_said") return j.confidence < NOT_SAID ? claimed : null;
  return (j.answer === "yes") === claimed ? claimed : null;
}
/** Below this, "did not say" is too unsure to overrule the voice model. */
export const NOT_SAID = 0.45;

const SENIOR = /(manager|supervisor|senior|boss|मैनेजर|मैनेज़र|सुपरवाइजर|सुपरवाइज़र|सीनियर|बॉस)/i;
const SELF = /(मैं ही|मैं खुद|मैं ख़ुद|main hi|mai hi|main khud|i am handling|i'm handling|i am doing|myself)/i;
/** "Kavita", "Mr Rao, extension 204". A note such as "will settle in one hour" is not a name. */
export const looksLikeName = (note: string) => /^\p{Lu}[\p{L}.']*( \p{Lu}[\p{L}.']*){0,3}(,? .*\d{3}.*)?$/u.test(note.trim()) && !SENIOR.test(note.replace(/,.*/, ""));
/** For when Prism does not answer in time. Plain words, so it knows less, and when unsure we ask for the name again. */
export const personFromWords = (said: string, note: string | null): Person =>
  ({ points: SELF.test(said) ? "self" : SENIOR.test(said) ? "senior" : null, named: !!note && looksLikeName(note) });
