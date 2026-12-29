import Link from "next/link";
import { useState } from "react";
import { Dog, Square } from "lucide-react";
import { callFacts } from "@/lib/case/facts";
import { DEMO_PHONES, HOURS, houndOf, type Hound } from "@/lib/case/hound";
import { socialOf } from "@/lib/case/social";
import { formatTime, formatWhen } from "@/lib/case/time";
import { formatDate } from "@/lib/claim/dates";
import { Card, Pill } from "../ui";
import type { View } from "./screen";

const RUNGS = [
  { name: "A yes or no", about: "When it will be decided, and who has the file" },
  { name: "The senior", about: "Who can decide, and how to reach them" },
  { name: "A complaint", about: "Registered with the insurer, with its number" },
];
const whyNext = (h: Hound, now: Date) => {
  switch (h.why) {
    case "promise": return `They said it would be decided by ${formatWhen(h.promised!, now)}.`;
    case "asked_to_call": return `They asked us to call back at ${formatTime(h.promised!)}.`;
    case "no_answer": return "Nobody picked up the last time.";
    case "keep_on": return "They gave no time, so we call again after half an hour.";
    case "daily": return "We ask about the letter every working day.";
    case "limit": return "Today's calls are used up, so we go on tomorrow.";
    default: return "The first call.";
  }
};
export const houndIn = (v: View) => houndOf(v.snap.case.kind, v.snap.events, v.now, v.snap.claimLeft);

/** Hound mode: we stay after the insurer until there is a result. */
export function HoundCard({ v }: { v: View }) {
  const { snap, now, canEdit } = v, c = snap.case, h = houndIn(v), { facts, letter } = callFacts(c.kind, snap.events), i = facts.insurer;
  const [phone, setPhone] = useState(Math.max(0, Math.min(1, snap.phones.length - 1))), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const done = snap.events.some((e) => e.body.type === "outcome.told") || (i.decision?.yes === true && (c.kind === "discharge" || !!letter));
  if ((c.kind !== "discharge" && c.kind !== "rejected") || (c.kind === "rejected" && !v.claim.letter) || !c.insurerName || done || (!h.on && !canEdit)) return null;
  const set = async (on: boolean) => { setBusy(true); setError(await v.act({ do: "hound", on, phone })); setBusy(false); };
  const social = socialOf(c.kind, c, snap.events, now);
  const ringing = snap.calls.some((k) => k.desk === "insurer" && k.status !== "ended"), mine = snap.phones.length === 1 && snap.phones[0]!.own;
  const got = [["File is with", i.owner?.text], ["Their senior", i.senior?.text], ["Complaint no.", i.complaint?.text]].filter((x): x is [string, string] => !!x[1]);
  const errors = error && <p role="alert" className="mt-3 text-alert">{error}</p>;
  if (!h.on)
    return (
      <Card title="Hound mode">
        <p className="max-w-prose text-soft">We keep phoning the insurer until there is a result. The caller turns firm, holds them to every time they gave, and does not accept “soon”.</p>
        <Rungs at={null} />
        <p className="mt-4 max-w-prose text-soft">Up to 8 calls a day, {DEMO_PHONES ? "at any hour in this demo" : `from ${HOURS.from} to ${HOURS.to}`}. You hear after each one and can stop at any time. {mine && "We do not call real insurers yet, so your own phone rings and you play the desk."}</p>
        {!mine && snap.phones.length > 1 && <select aria-label="Phone for the insurer" className="field mt-4 max-w-sm" value={phone} onChange={(e) => setPhone(Number(e.target.value))}>{snap.phones.map((p, n) => <option key={n} value={n}>{p.name}</option>)}</select>}
        {errors}
        {/* Before the first call, asking politely is the main button on this page. */}
        <button className={`${snap.calls.some((k) => k.desk === "insurer") ? "btn" : "btn-quiet"} mt-4 w-full sm:w-auto`} disabled={busy || !snap.phones.length} onClick={() => set(true)}><Dog aria-hidden /> {busy ? "Starting" : "Start Hound mode"}</button>
      </Card>
    );
  return (
    <Card title="Hound mode" side={<Pill tone="insurer">{h.waits ? "Waiting for you" : "On"}</Pill>}>
      <div aria-live="polite">
        <p className="text-lg font-semibold">{h.waits?.for === "letter" ? "Send the review letter, and we start pressing for the answer." : h.waits ? `Send the insurer this paper${h.waits.name ? `: ${h.waits.name}` : ""}.` : ringing ? "We are on the phone with the insurer now." : !h.next || h.next <= now ? "We are about to call the insurer." : `Next call to the insurer: ${formatWhen(h.next, now)}`}</p>
        <p className="mt-0.5 max-w-prose text-soft">{h.waits?.for === "letter" ? "Mark it as sent under Letters. We call from the next working day." : h.waits ? "The insurer says this is what it is waiting for, so calling it again does not help until it has it." : ringing ? "What they say shows up here as they say it." : whyNext(h, now)}{letter && !h.waits ? ` Your letter went out on ${formatDate(new Date(letter.on))}.` : ""}</p>
      </div>
      <Rungs at={h.rung} />
      {social.state === "ready" ? <p className="mt-4">The time you gave has passed. <Link className="link" href="/socials">Your posts for X and LinkedIn are ready</Link></p> : social.state === "counting" && <p className="mt-4 text-soft">No result by {formatWhen(social.due, now)}? <Link className="link" href="/socials">A public post is ready to go</Link></p>}
      {got.length > 0 && <dl className="mt-4">{got.map(([k, x]) => <div key={k} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-2 border-t border-line py-2"><dt className="text-soft">{k}</dt><dd className="break-words font-semibold">{x}</dd></div>)}</dl>}
      {errors}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {canEdit && h.waits?.for === "paper" && <button className="btn" disabled={busy} onClick={() => set(true)}>I have sent it</button>}
        {canEdit && h.waits?.for === "letter" && <button className="btn" onClick={() => v.go("letters")}>Go to the letter</button>}
        {canEdit && <button className="btn-quiet" disabled={busy} onClick={() => set(false)}><Square aria-hidden /> Stop</button>}
        <p className="text-soft">{h.calls === 1 ? "1 call so far" : `${h.calls} calls so far`}, {snap.claimLeft} left today</p>
      </div>
    </Card>
  );
}

/** What the next call asks for. Each one also asks for everything before it. */
function Rungs({ at }: { at: number | null }) {
  return (
    <ol aria-label="What each call presses for" className="mt-4 grid gap-3 sm:grid-cols-3">
      {RUNGS.map((r, n) => { const now = at === n + 1, on = at !== null && n < at; return (
        <li key={r.name} aria-current={now ? "step" : undefined} className="grid grid-cols-[0.25rem_1fr] gap-x-3 sm:block">
          <span aria-hidden className={`rounded-full sm:block sm:h-1 ${on ? "bg-action" : "bg-line"}`} />
          <span className="block py-0.5 sm:pt-2.5"><span className={`block leading-snug ${on ? "font-semibold" : "text-soft"}`}>{["First call", "Second call", "From the third"][n]}: {r.name.toLowerCase()}</span><span className="block text-sm text-soft">{r.about}</span></span>
        </li>
      ); })}
    </ol>
  );
}
