/** Dates as printed on Indian papers: 18-11-2026, 18/11/2026, 18 Nov 2026, 18 November 2026, November 18, 2026. Always day first. */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function parseDate(text: string | null | undefined): Date | null {
  if (!text) return null;
  const make = (y: number, m: number, d: number) => {
    const year = y < 100 ? 2000 + y : y;
    const at = new Date(Date.UTC(year, m - 1, d));
    return year > 1900 && year < 2100 && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at : null;
  };
  const s = text.trim();
  let m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(s);
  if (m) return make(+m[1]!, +m[2]!, +m[3]!);
  m = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/.exec(s);
  if (m) return make(+m[3]!, +m[2]!, +m[1]!);
  m = /\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*[\s,.-]+(\d{4}|\d{2})\b/i.exec(s);
  if (m) { const i = MONTHS.indexOf(m[2]!.toLowerCase()); return i < 0 ? null : make(+m[3]!, i + 1, +m[1]!); }
  m = /\b([a-z]{3})[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i.exec(s);
  if (m) { const i = MONTHS.indexOf(m[1]!.toLowerCase()); return i < 0 ? null : make(+m[3]!, i + 1, +m[2]!); }
  return null;
}

/** Whole months completed between two dates. 1 April to 31 March is 11, to 1 April is 12. */
export function monthsBetween(from: Date, to: Date): number {
  const n = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  return to.getUTCDate() < from.getUTCDate() ? n - 1 : n;
}
/** 31 January plus one month is the last day of February. */
export function addMonths(d: Date, n: number): Date {
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d.getUTCDate(), last)));
}
export const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000);

/** Today's date in India, as 2026-12-29. The server's own clock is still on yesterday until 5:30 am. */
export const todayInIndia = (now = new Date()) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);

export const formatDate = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }).format(d);
/** "Rs 1,02,000.00" is 102000. */
export function parseRupees(text: string | null | undefined): number | null {
  const m = /\d[\d,]*(?:\.\d+)?/.exec(text ?? "");
  const n = m ? Number(m[0].replace(/,/g, "")) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}
export const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
export const inYears = (months: number) => { const y = Math.floor(months / 12), m = months % 12; return [y && `${y} ${y === 1 ? "year" : "years"}`, m && `${m} ${m === 1 ? "month" : "months"}`].filter(Boolean).join(" ") || "less than a month"; };
