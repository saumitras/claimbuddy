import { useState } from "react";
import { ChevronRight, Phone } from "lucide-react";
import { DEMO_PHONES, HOURS } from "@/lib/case/hound";
import type { Desk } from "@/lib/case/events";
import { limitReached } from "@/lib/case/limits";
import { formatWhen } from "@/lib/case/time";
import { markReply } from "@/lib/case/words";
import { post } from "../post";
import { Player } from "../player";
import { Card, Empty } from "../ui";
import { CALL_OUTCOME, describe, DESK, isFragment, length } from "../words";
import type { View } from "./screen";

export function CallsTab({ v }: { v: View }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Approve v={v} />
      {!v.snap.calls.length ? <Empty>No calls yet.</Empty> : <ul className="grid grid-cols-[minmax(0,1fr)] gap-4">{[...v.snap.calls].reverse().map((k) => <li key={k.id} id={`call-${k.id}`} className="scroll-mt-36"><CallCard k={k} v={v} /></li>)}</ul>}
    </div>
  );
}

/** One call: what we learned from it, the recording, and every word with the parts we used marked. */
export function CallCard({ k, v, title }: { k: View["snap"]["calls"][number]; v: View; title?: string }) {
  const events = v.snap.events, end = events.find((e) => e.body.type === "call.ended" && e.body.callId === k.id)?.body;
  const answers = events.flatMap((e, i) => (e.body.type === "call.answer" && e.body.callId === k.id && !isFragment(e, events[i + 1]) ? [{ id: e.id, b: e.body, d: describe(e) }] : []));
  const [lines, setLines] = useState<{ who: "agent" | "desk"; text: string }[] | null | "loading" | "failed">(null);
  async function open() {
    if (Array.isArray(lines)) return;
    setLines("loading");
    const r = await fetch(`/api/calls/${k.id}/transcript`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    setLines(r?.lines ?? "failed");
  }
  return (
    <article className="card">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 pt-4 sm:px-6">
        <h3 className="flex items-center gap-2 text-xl font-bold">{k.status !== "ended" && <span aria-hidden className="on-line size-2 rounded-full bg-action" />}{title ?? `${DESK[k.desk]} call`}<span className="text-base font-normal tracking-normal text-soft">{k.status === "placing" ? "Ringing" : k.status === "active" ? "On the call now" : end?.type === "call.ended" ? CALL_OUTCOME[end.outcome] : "Ended"}</span></h3>
        <p className="text-soft">{formatWhen(k.placedAt, v.now)}{k.seconds ? `, ${length(k.seconds)}` : ""}</p>
      </header>
      {answers.length > 0 && (
        <ul className="mt-3 px-5 sm:px-6">{answers.map(({ id, b, d }) => { const [name, ...rest] = d.title.split(": "); return (
          <li key={id} className="grid gap-x-6 gap-y-0.5 border-t border-line py-2.5 sm:grid-cols-[10rem_9.5rem_minmax(0,1fr)]">
            <span className="text-soft">{name}</span><span className="font-semibold">{rest.join(": ")}</span><q className="text-soft"><Marked text={b.said} from={[b]} /></q>
          </li>
        ); })}</ul>
      )}
      {k.recorded && k.status === "ended" && <div className="border-t border-line px-5 py-3.5 sm:px-6"><Player src={`/api/calls/${k.id}/recording`} label="The recorded call" seconds={k.seconds} /></div>}
      {k.written && k.status === "ended" ? (
        <details className="group border-t border-line px-5 py-3 sm:px-6" onToggle={(e) => e.currentTarget.open && void open()}>
          <summary className="link flex min-h-8 list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden"><ChevronRight size={16} aria-hidden className="transition-transform group-open:rotate-90" />Read the whole call</summary>
          {lines === "loading" ? <p className="py-2 text-soft">Fetching it</p> : lines === "failed" ? <p className="py-2 text-soft">It is not ready yet. Try again in a minute.</p> : Array.isArray(lines) && (
            <>
              <ol className="grid gap-3 pb-2 pt-3">{lines.map((l, i) => <li key={i} className="grid gap-x-4 sm:grid-cols-[6rem_minmax(0,1fr)]"><span className={`text-sm leading-[1.6] ${l.who === "agent" ? "text-soft" : "font-semibold text-ink"}`}>{l.who === "agent" ? "ClaimBuddy" : DESK[k.desk]}</span><p className={`max-w-prose ${l.who === "agent" ? "text-soft" : ""}`}>{l.who === "agent" ? l.text : <Marked text={l.text} from={answers.map((x) => x.b)} />}</p></li>)}</ol>
              {lines.some((l) => l.who === "desk" && markReply(l.text, answers.map((x) => x.b)).some((p) => p.key)) && <p className="pb-1 text-sm text-soft">Marked words are the ones we took an answer from.</p>}
            </>
          )}
        </details>
      ) : <div className="pb-3" />}
    </article>
  );
}

const Marked = ({ text, from }: { text: string; from: Parameters<typeof markReply>[1] }) => <>{markReply(text, from).map((p, i) => (p.key ? <mark key={i} className="rounded bg-action-pale/60 px-0.5 text-ink">{p.text}</mark> : p.text))}</>;

const SAY = {
  discharge: { hospital: "Yes, we sent it at 2:10 today. The reference is 4471.", insurer: "We have not received anything for this patient." },
  rejected: { hospital: "", insurer: "It was refused for not declaring blood pressure. Write to our grievance team, they reply in 15 days." },
};
/** Real desks are not called yet, so say whose phone rings and what to do when it does. */
function Play({ desks, phone }: { desks: Desk[]; phone: string }) {
  const say = SAY[desks.length === 1 ? "rejected" : "discharge"];
  return (
    <div className="mt-4 rounded-lg bg-action-wash p-4">
      <p className="font-semibold">You play the desk</p>
      <p className="mt-0.5 max-w-prose">We do not call real hospitals or insurers yet. {phone.replace(/^Your/, "Your own")}, rings and you answer as the desk{desks.length === 2 ? ", first the hospital, then the insurer" : ""}. Speak any way you like, for example:</p>
      <ul className="mt-2 grid gap-1">{desks.map((d) => <li key={d}><span className="text-soft">As the {d}:</span> “{say[d]}”</li>)}</ul>
    </div>
  );
}

/** Nothing is dialled until someone says yes here, in the chat or on WhatsApp. */
export function Approve({ v }: { v: View }) {
  const { snap, canEdit } = v, rejected = snap.case.kind === "rejected", desks: Desk[] = rejected ? ["insurer"] : ["hospital", "insurer"];
  const busy = (d: Desk) => snap.queued.includes(d) || snap.calls.some((x) => x.desk === d && x.status !== "ended");
  /** One phone, their own: they play the desk, and two desks take turns. */
  const mine = snap.phones.length === 1 && snap.phones[0]!.own;
  const [phone, setPhone] = useState<Record<Desk, number>>({ hospital: 0, insurer: Math.min(1, Math.max(0, snap.phones.length - 1)) });
  const [pick, setPick] = useState<Record<Desk, boolean>>({ hospital: true, insurer: true });
  const [again, setAgain] = useState(true), [sending, setSending] = useState(false), [errors, setErrors] = useState<string[]>([]);
  if (!canEdit || snap.case.kind === "new" || (rejected && !v.claim.letter)) return null;
  if (!snap.phones.length) return <p className="text-soft">No phone numbers are set up for calls yet.</p>;
  if (desks.every(busy)) return snap.queued.length ? <p role="status" className="card p-5 sm:px-6">Next we call the {snap.queued[0]}, on the same phone, soon after this call ends.</p> : null;
  const left = snap.callsLeft;
  const chosen = desks.filter((d) => pick[d] && !busy(d) && phone[d] < snap.phones.length);
  async function go() {
    setSending(true); setErrors([]);
    const r = await post<{ errors?: string[] }>(`/api/cases/${snap.case.id}/calls`, { calls: chosen.map((desk) => ({ desk, phone: phone[desk] })), followUp: again && !rejected });
    setErrors(r.ok ? (r.data.errors ?? []) : [r.error]); setSending(false);
  }
  return (
    <Card title={rejected ? "Ask the insurer about the rejection" : snap.calls.length ? "Call again" : "Call the desks"}>
      <p className="max-w-prose text-soft">{rejected ? "We ask which clause and which record it relies on, what is missing, and where to send your letter." : "We say we are an AI calling for your family, ask about the claim, and show the answers here as they come."}</p>
      {mine && <Play desks={desks} phone={snap.phones[0]!.name} />}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {desks.map((d) => (
          <div key={d} className="grid gap-2">
            <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" className="size-[1.125rem] accent-[var(--color-action)]" checked={pick[d] && !busy(d)} disabled={busy(d)} onChange={(e) => setPick({ ...pick, [d]: e.target.checked })} />{snap.queued.includes(d) ? `${DESK[d]} call is next` : busy(d) ? `${DESK[d]} call in progress` : `Call the ${d}`}</label>
            {!mine && <select aria-label={`Phone for the ${d}`} className="field" value={phone[d]} disabled={busy(d)} onChange={(e) => setPhone({ ...phone, [d]: Number(e.target.value) })}>{snap.phones.map((p, i) => <option key={i} value={i}>{p.name}</option>)}</select>}
          </div>
        ))}
      </div>
      {!rejected && <label className="mt-4 flex items-start gap-3"><input type="checkbox" className="mt-0.5 size-[1.125rem] shrink-0 accent-[var(--color-action)]" checked={again} onChange={(e) => setAgain(e.target.checked)} /><span>If they miss a time they promised, call that desk again without asking me. {DEMO_PHONES ? "In this demo that can be at any hour." : `Only between ${HOURS.from} and ${HOURS.to}.`}</span></label>}
      {errors.map((e) => <p key={e} role="alert" className="mt-3 text-alert">{e}</p>)}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2"><button className="btn w-full sm:w-auto" onClick={go} disabled={sending || !chosen.length || chosen.length > left.left}><Phone aria-hidden /> {sending ? "Calling" : mine && chosen.length ? "Yes, call my phone now" : chosen.length === 2 ? "Yes, call both now" : chosen.length === 1 ? `Yes, call the ${chosen[0]} now` : "Yes, call now"}</button>
        <p className="text-soft">{!left.left ? limitReached(left) : chosen.length > left.left ? "Only 1 call is left today. Choose one desk." : `${left.left} of ${left.of} calls left today${left.per === "claim" ? " for this claim" : ""}`}</p></div>
    </Card>
  );
}
