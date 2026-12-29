/** Works out real times from what a desk said. No model does arithmetic here. */

const IST_OFFSET_MIN = 330;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

export type SpokenTime = {
  /** Clock time as spoken: "2:10", "14:10", "2:10 pm". */
  clock?: string | null;
  /** "One hour ago" is 60. */
  minutesAgo?: number | null;
  /** "In half an hour" is 30. */
  minutesAhead?: number | null;
};

export type ResolvedTime = { at: Date; basis: "clock" | "relative" };

/**
 * `spokenAt` is the moment the desk said it. "past" picks the latest matching clock
 * time before that moment, "future" the first one after it.
 */
export function resolveTime(t: SpokenTime, spokenAt: Date, direction: "past" | "future"): ResolvedTime | null {
  if (t.clock) {
    const at = resolveClock(t.clock, spokenAt, direction);
    if (at) return { at, basis: "clock" };
  }
  const minutes = direction === "past" ? t.minutesAgo : t.minutesAhead;
  if (typeof minutes === "number" && Number.isFinite(minutes) && minutes >= 0 && minutes <= 7 * 24 * 60) {
    const ms = spokenAt.getTime() + (direction === "past" ? -minutes : minutes) * MIN;
    return { at: new Date(ms), basis: "relative" };
  }
  return null;
}

function resolveClock(text: string, spokenAt: Date, direction: "past" | "future"): Date | null {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*$/i.exec(text);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  const half = m[3]?.toLowerCase().startsWith("p") ? "pm" : m[3] ? "am" : null;
  if (hour > 23 || minute > 59 || (half && (hour > 12 || hour === 0))) return null;

  let hours: number[];
  if (half) hours = [(hour % 12) + (half === "pm" ? 12 : 0)];
  else if (hour > 12 || hour === 0) hours = [hour];
  else hours = [hour % 12, (hour % 12) + 12];

  const istMidnight = Math.floor((spokenAt.getTime() + IST_OFFSET_MIN * MIN) / DAY) * DAY - IST_OFFSET_MIN * MIN;
  const candidates = [-1, 0, 1]
    .flatMap((day) => hours.map((h) => istMidnight + day * DAY + (h * 60 + minute) * MIN))
    .sort((a, b) => a - b);
  // Desks round their clocks, so allow a few minutes past "now".
  const slack = 5 * MIN;
  const now = spokenAt.getTime();
  const found =
    direction === "past" ? candidates.filter((c) => c <= now + slack).at(-1) : candidates.find((c) => c >= now - slack);
  return found === undefined ? null : new Date(found);
}

const IST = "Asia/Kolkata";
export const formatTime = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: IST, hour: "numeric", minute: "2-digit", hour12: true }).format(d).toLowerCase();

const day = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: IST, day: "numeric", month: "short" }).format(d);
/** "4:10 pm" today, "Yesterday, 4:10 pm", or "18 Nov, 4:10 pm". */
export function formatWhen(d: Date, now: Date): string {
  const t = formatTime(d);
  if (day(d) === day(now)) return t;
  if (day(d) === day(new Date(now.getTime() - DAY))) return `Yesterday, ${t}`;
  if (day(d) === day(new Date(now.getTime() + DAY))) return `Tomorrow, ${t}`;
  return `${day(d)}, ${t}`;
}
/** "2 hours 5 minutes". */
export function span(ms: number): string {
  const min = Math.max(0, Math.floor(Math.abs(ms) / MIN)), d = Math.floor(min / 1440), h = Math.floor(min / 60) % 24, m = min % 60;
  const n = (x: number, one: string) => (x ? `${x} ${one}${x === 1 ? "" : "s"}` : "");
  return (d ? [n(d, "day"), d < 3 ? n(h, "hour") : ""] : [n(h, "hour"), n(m, "minute")]).filter(Boolean).join(" ") || "less than a minute";
}
/** "1 h 41 min", for small labels. */
export function short(ms: number): string {
  const min = Math.floor(Math.abs(ms) / MIN), d = Math.floor(min / 1440), h = Math.floor(min / 60) % 24, m = min % 60;
  return d ? `${d} ${d === 1 ? "day" : "days"}` : [h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ") || "under a minute";
}
