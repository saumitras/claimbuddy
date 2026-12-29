import { z } from "zod";

/** Reads the rules out of a policy's own text. A model says which clause is about what. Code reads the numbers. */
export const Rule = z.enum(["ped_waiting", "specific_waiting", "moratorium", "room_rent", "claim_papers"]);
export type Rule = z.infer<typeof Rule>;

/** What a rejection reason is about. A model picks this. Everything after it is worked out by code. */
export const ReasonKind = z.enum(["not_declared", "ped_waiting", "specific_waiting", "papers_missing", "room_rent", "other"]);
export type ReasonKind = z.infer<typeof ReasonKind>;

export const Clause = z.object({ number: z.string(), title: z.string(), text: z.string(), page: z.number() });
export type Clause = z.infer<typeof Clause>;
export const PolicyRule = z.object({ rule: Rule, clause: Clause });
export type PolicyRule = z.infer<typeof PolicyRule>;

export const RULE_NAME: Record<Rule, string> = {
  ped_waiting: "Waiting period for earlier illnesses", specific_waiting: "Waiting period for listed illnesses", moratorium: "When the insurer can no longer question the policy",
  room_rent: "Room rent limit", claim_papers: "Papers for a claim",
};

/** Tables and headings come back as HTML or markdown. The words stay as they are. */
export const plain = (s: string) =>
  s.replace(/<\/(td|th)>/gi, " ").replace(/<\/(tr|p|li)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/^#+\s*/gm, "").replace(/\*\*/g, "").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();

const HEAD = /^(\d{1,2}(?:\.\d{1,3}){0,3})[.)]?\s+(\p{L}.*)$/u;

/** Splits the text at numbered headings such as "4.1 Pre-existing diseases". A list inside a clause that restarts at 1 stays in its clause. */
export function splitClauses(pages: { page: number; text: string }[]): Clause[] {
  const out: Clause[] = [];
  let top = 0, item = 0;
  for (const { page, text } of pages)
    for (const line of plain(text).split("\n")) {
      if (!line.trim()) continue;
      const m = HEAD.exec(line.trim());
      const major = m ? Number(m[1]!.split(".")[0]) : 0;
      const dotted = !!m?.[1]!.includes(".");
      // "5. Hernia" after "4. Fistula" is the next line of a list, not section 5.
      const listed = !!m && !dotted && item > 0 && major === item + 1;
      const opens = m && !listed && (top === 0 || (dotted ? major >= top && major <= top + 3 : major > top && major <= top + 2 && m[2]!.length < 80));
      item = m && !dotted && !opens ? major : m || !item ? 0 : item;
      if (opens) {
        top = major;
        const [title = "", ...rest] = m[2]!.split(/(?<=\p{L}{3}[.:])\s+/u);
        const short = title.length <= 90;
        out.push({ number: m[1]!, title: short ? title.replace(/[.:]$/, "") : "", text: short ? rest.join(" ") : m[2]!, page });
      } else if (out.length) { const c = out.at(-1)!; c.text = `${c.text}${c.text ? "\n" : ""}${line.trim()}`; }
    }
  return out.filter((c) => c.text).map((c) => ({ ...c, text: c.text.slice(0, 4000) }));
}

const HINT = /pre-?\s?existing|moratorium|waiting period|contest|continuous (cover|months)|room rent|room charges|accommodation|claim (documents|papers|form)|documents? (required|needed|to be submitted)|listed (condition|illness|disease)/i;
/** Clauses worth asking a model about. */
export const candidates = (clauses: Clause[]) => clauses.filter((c) => HINT.test(`${c.title} ${c.text}`) || periods(c.text).some((m) => m >= 12)).slice(0, 60);
/** A time rule must state a time, and a room limit must state a number. This catches a model calling a general fraud clause a moratorium. */
export function canBe(rule: Rule, c: Clause): boolean {
  if (rule === "claim_papers") return true;
  if (rule === "room_rent") return /room|accommodation/i.test(`${c.title} ${c.text}`) && /\d/.test(c.text);
  return periods(c.text).some((m) => m >= 12);
}

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, "forty eight": 48, "thirty six": 36, "twenty four": 24, sixty: 60, "ninety six": 96, eighteen: 18 };
const WORD: Record<string, number> = { ...Object.fromEntries(ONES.map((w, i) => [w, i])), ...TENS };
const NUM = Object.keys(WORD).sort((a, b) => b.length - a.length).map((w) => w.replace(" ", "[\\s-]")).join("|");
const PERIOD = new RegExp(`\\b(\\d{1,3}|${NUM})\\b(?:\\s*\\([^)]{1,20}\\))?(?:\\s+(?:continuous|consecutive|completed|policy|full|calendar)){0,2}\\s+(months?|years?)`, "gi");

/** Every period in a clause, in months. "sixty continuous months" and "5 (five) years" are both 60. */
export function periods(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(PERIOD)) {
    const w = m[1]!.toLowerCase().replace(/[\s-]+/g, " ");
    const n = /^\d+$/.test(w) ? Number(w) : WORD[w]!;
    if (n) out.add(m[2]!.toLowerCase().startsWith("y") ? n * 12 : n);
  }
  return [...out];
}
/** The one period a clause sets. Null when it names none, or several, because then a person has to look. */
export const onePeriod = (text: string) => { const p = periods(text); return p.length === 1 ? p[0]! : null; };

/** Room rent allowed for one day. "1% of the sum insured per day" needs the sum insured. */
export function roomLimit(text: string, sumInsured: number | null): { perDay: number; how: string } | null {
  const pct = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|per\s?cent)\s*(?:of\s+(?:the\s+)?(?:basic\s+)?sum\s+insured)/gi)].map((m) => Number(m[1]));
  const flat = [...text.matchAll(/(?:₹|rs\.?|inr)\s*(\d[\d,]*)/gi)].map((m) => Number(m[1]!.replace(/,/g, "")));
  // An intensive care limit often sits in the same clause. The room limit is the lower one.
  const p = pct.length ? Math.min(...pct) : null, f = flat.length ? Math.min(...flat) : null;
  if (p !== null && p > 0 && p <= 5) {
    if (!sumInsured) return null;
    const byPct = (sumInsured * p) / 100;
    return f !== null && f < byPct ? { perDay: f, how: `at most ₹${f.toLocaleString("en-IN")} a day` } : { perDay: byPct, how: `${p}% of the sum insured a day` };
  }
  return f !== null ? { perDay: f, how: `₹${f.toLocaleString("en-IN")} a day` } : null;
}

const flat = (s: string) => plain(s).replace(/\s+/g, " ").trim();
/** A clause may be shown only if its words are in the policy, exactly. */
export const isInPolicy = (c: Clause, pages: { page: number; text: string }[]) => {
  const all = flat(pages.map((p) => p.text).join("\n"));
  return c.text.split("\n").every((line) => all.includes(flat(line)));
};
/** The part of a clause that carries the rule, for showing on a small screen. */
export function keySentence(text: string, about: RegExp): string {
  const all = text.replace(/\n/g, " ").split(/(?<=[.;])\s+(?=[A-Z(])/);
  return all.find((s) => about.test(s) && periods(s).length > 0) ?? all.find((s) => about.test(s)) ?? all[0] ?? text;
}
