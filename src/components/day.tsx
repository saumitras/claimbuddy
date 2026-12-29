import type { Desk } from "@/lib/case/events";
import type { Day } from "@/lib/case/day";
import { formatTime, short } from "@/lib/case/time";
import { DESK } from "./words";

const hour = (d: Date) => formatTime(d).replace(":00", "");
const plain = (d: Date) => formatTime(d).replace(/ [ap]m/, "");
const PROMISE = { missed: "Missed", kept: "Kept", open: "Next" } as const;

/** Puts each label beside its marker, on whichever side has room. */
function place(at: number[]): ("left" | "right" | null)[] {
  const NEED = 17; let taken = 0;
  return at.map((x, i) => {
    if (x - taken >= NEED) { taken = x + 2; return "left"; }
    if ((at[i + 1] ?? 100) - x >= NEED) { taken = x + NEED; return "right"; }
    taken = x + 2; return null;
  });
}

export function DayChart({ day }: { day: Day }) {
  const span = day.to.getTime() - day.from.getTime(), at = (d: Date) => Math.min(100, Math.max(0, ((d.getTime() - day.from.getTime()) / span) * 100));
  const c = day.clock, over = c ? c.end.getTime() - c.due.getTime() : 0, sides = place(day.promises.map((p) => at(p.at)));
  const words = [
    ...day.calls.map((k) => `${formatTime(k.at)}: called the ${k.desk}${k.answered ? "" : ", no answer"}`), ...day.promises.map((p) => `${formatTime(p.at)}: time promised by the ${p.desk}, ${p.state === "open" ? "still to come" : p.state}`),
    ...(c ? [`${formatTime(c.start)}: the insurer got the request. Its three hours ended at ${formatTime(c.due)}. ${c.approved ? `Approved at ${formatTime(c.end)}` : over > 0 ? `It is ${short(over)} over` : `It has ${short(over)} left`}`] : []),
  ];
  const lane = (name: string, inside: React.ReactNode, tall = false) => (
    <div className="grid grid-cols-[6.5rem_1fr] items-center"><span className="text-sm text-soft">{name}</span><div className={`relative border-t border-line ${tall ? "h-11" : "h-[2.125rem]"}`}>{inside}</div></div>
  );
  const dots = (desk: Desk) => day.calls.filter((k) => k.desk === desk).map((k) => (
    <span key={k.at.getTime()} title={`${DESK[desk]} call, ${formatTime(k.at)}${k.answered ? "" : ", no answer"}`} className={`absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${k.answered ? "border-card bg-action" : "border-action bg-card"}`} style={{ left: `${at(k.at)}%` }} />
  ));
  return (
    <figure>
      <ul className="sr-only">{words.map((w, i) => <li key={i}>{w}</li>)}</ul>
      <div aria-hidden className="relative hidden sm:block">
        <div className="absolute inset-y-0 left-[6.5rem] right-0">
          {day.ticks.map((t) => <span key={t.getTime()} className="absolute bottom-7 top-0 w-px bg-line" style={{ left: `${at(t)}%` }} />)}
          {day.now && <span className="absolute -top-1 bottom-7 z-10 w-0.5 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${at(day.now)}%` }} />}
        </div>
        <div className="relative">
          {lane("Hospital calls", dots("hospital"))}
          {lane("Insurer calls", dots("insurer"))}
          {day.promises.length > 0 && lane("Promises", day.promises.map((p, i) => {
            const side = sides[i], tone = p.state === "missed" ? "text-alert" : p.state === "kept" ? "text-good" : "text-ink";
            return (
              <span key={i} title={`${PROMISE[p.state]}: ${DESK[p.desk]}, ${formatTime(p.at)}`} className={`absolute top-1/2 z-20 -translate-y-1/2 text-sm ${tone}`} style={{ left: `${at(p.at)}%` }}>
                <span className={`absolute left-0 top-0 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[2px] border-2 border-current ${p.state === "open" ? "bg-card" : "bg-current"}`} />
                {side && <span className={`absolute top-0 -translate-y-1/2 whitespace-nowrap bg-card px-1 ${side === "left" ? "right-2.5" : "left-2.5"}`}>{PROMISE[p.state]} {plain(p.at)}</span>}
              </span>
            );
          }))}
          {c && lane("Decision", (() => {
            const a = at(c.start), due = at(c.due), end = at(c.end), solid = Math.min(due, end), text = "truncate px-2.5 text-sm font-semibold leading-[1.625rem]";
            return (
              <>
                <span className={`absolute top-[0.5625rem] h-[1.625rem] ${over > 0 ? "rounded-l-md" : "rounded-md"} ${c.approved && over <= 0 ? "bg-good-wash text-good" : "bg-[#dce6ff]"} ${text}`} style={{ left: `${a}%`, width: `${solid - a}%` }}>{solid - a > 12 && (c.approved && over <= 0 ? "Approved in time" : "Three hours to decide")}</span>
                {over <= 0 && !c.approved && <span className={`absolute top-[0.5625rem] h-[1.625rem] rounded-r-md border border-dashed border-action-mid text-action ${text} !leading-6`} style={{ left: `${solid}%`, width: `${due - solid}%` }}>{due - solid > 12 && `${short(over)} left`}</span>}
                {over > 0 && <span className={`absolute top-[0.5625rem] h-[1.625rem] rounded-r-md bg-alert text-white ${text}`} style={{ left: `${due}%`, width: `${Math.max(0.6, end - due)}%` }}>{end - due > 12 && `${short(over)} over`}</span>}
              </>
            );
          })(), true)}
          <div className="grid grid-cols-[6.5rem_1fr]"><span /><div className="relative h-7 border-t border-line">{day.ticks.map((t) => { const x = at(t); return x > 2 && x < 97 && <span key={t.getTime()} className="absolute top-1.5 -translate-x-1/2 whitespace-nowrap text-xs text-soft" style={{ left: `${x}%` }}>{hour(t)}</span>; })}</div></div>
        </div>
      </div>
      {c && (
        <div aria-hidden className="sm:hidden">
          <div className="flex gap-0.5"><span className="h-2 rounded bg-[#dce6ff]" style={{ flex: Math.min(c.due.getTime(), c.end.getTime()) - c.start.getTime() }} />{over > 0 ? <span className="h-2 rounded bg-alert" style={{ flex: over }} /> : !c.approved && <span className="h-2 rounded border border-dashed border-action-mid" style={{ flex: -over }} />}</div>
          <p className="mt-1.5 flex justify-between text-sm text-soft"><span>Got it {plain(c.start)}</span><span>{over > 0 ? `Due ${plain(c.due)}` : c.approved ? "" : "Now"}</span><span>{c.approved ? `Approved ${plain(c.end)}` : over > 0 ? "Now" : `Due ${plain(c.due)}`}</span></p>
        </div>
      )}
    </figure>
  );
}
