"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Copy, ExternalLink, RotateCcw, TriangleAlert } from "lucide-react";
import type { Network } from "@/lib/case/events";
import { limitName, LIMITS, MOST, NETWORK_NAME, NETWORKS, privateIn, type savedPosts, sizeOn } from "@/lib/case/social";
import { formatWhen, span } from "@/lib/case/time";
import { post } from "./post";
import { Card, Pill, SampleTag } from "./ui";

type Claim = { id: string; kind: "discharge" | "rejected"; patientName: string; claimNumber: string | null; insurerName: string; sample: boolean };
type Saved = ReturnType<typeof savedPosts>[Network];
/** Both open their own page with the text filled in. Nothing is public until the family presses Post there. */
const WRITE: Record<Network, (t: string) => string> = {
  x: (t) => `https://x.com/intent/post?text=${encodeURIComponent(t)}`,
  linkedin: (t) => `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(t)}`,
};

export function Socials({ c, name, canEdit, now, posts, state, from, due, hours, drafts }: { c: Claim; name: string; canEdit: boolean; now: Date; posts: Record<Network, Saved>; state: "ready" | "counting"; from: Date; due: Date; hours: number; drafts: Record<Network, string> }) {
  const router = useRouter(), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), ready = state === "ready";
  const run = async (body: Record<string, unknown>) => { setBusy(true); const r = await post(`/api/cases/${c.id}/do`, body); setError(r.ok ? null : r.error); if (r.ok) router.refresh(); setBusy(false); return r.ok; };
  return (
    <Card title={name} side={<span className="flex items-center gap-3">{c.sample && <SampleTag />}<Link className="link" href={`/cases/${c.id}`}>Open the claim</Link></span>}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><Pill tone={ready ? "alert" : "plain"}>{ready ? "Time is up" : "Still counting"}</Pill><b>{ready ? `${c.insurerName} is ${span(now.getTime() - due.getTime())} over the time you gave.` : `${c.insurerName} has ${span(due.getTime() - now.getTime())} left.`}</b></p>
          <p className="mt-1 text-soft">{c.kind === "discharge" ? "It got the discharge request" : "You sent the review letter"} {c.kind === "discharge" ? `at ${formatWhen(from, now)}` : `on ${formatWhen(from, now).split(",")[0]}`}. {ready ? "The posts are ready." : `The posts can go out from ${formatWhen(due, now)}.`}</p>
        </div>
        <label className="grid gap-1 text-sm text-soft">Post if there is no result after
          <select className="field sm:min-w-44" value={hours} disabled={!canEdit || busy} onChange={(e) => run({ do: "social.limit", hours: Number(e.target.value) })}>{[...LIMITS[c.kind]].sort((a, b) => a - b).map((h) => <option key={h} value={h}>{limitName(h)}</option>)}</select>
        </label>
      </div>
      {error && <p role="alert" className="mt-3 text-alert">{error}</p>}
      <div className="mt-5 grid items-start gap-4 lg:grid-cols-2">{NETWORKS.map((n) => <Post key={n} n={n} c={c} fresh={drafts[n]} saved={posts[n]} {...{ canEdit, ready, busy, run, now }} />)}</div>
    </Card>
  );
}

function Post({ n, c, fresh, saved, canEdit, ready, busy, run, now }: { n: Network; c: Claim; fresh: string; saved: Saved; canEdit: boolean; ready: boolean; busy: boolean; run: (b: Record<string, unknown>) => Promise<boolean>; now: Date }) {
  const [draft, setDraft] = useState<string | null>(null), [copied, setCopied] = useState(false);
  const kept = saved.text ?? fresh, text = draft ?? kept, size = sizeOn(n, text), over = size > MOST[n], shows = privateIn(text, c), may = ready && canEdit && !over && text.trim().length >= 20;
  const place = NETWORK_NAME[n];
  return (
    <section aria-label={`Post for ${place}`} className="rounded-xl border border-line">
      <header className="flex items-center gap-2.5 border-b border-line px-4 py-3"><Logo n={n} /><h3 className="font-semibold">{place}</h3><span className="ml-auto">{saved.posted ? <Pill tone="good" icon={<Check size={14} aria-hidden />}>Posted {formatWhen(saved.posted.at, now)}</Pill> : <Pill tone={ready ? "turn" : "plain"}>{ready ? "Draft, ready" : "Draft"}</Pill>}</span></header>
      <textarea aria-label={`Text for ${place}`} readOnly={!canEdit} value={text} onChange={(e) => setDraft(e.target.value)} className={`block w-full resize-none bg-transparent px-4 py-3.5 text-base leading-relaxed [field-sizing:content] lg:text-[0.9375rem] ${n === "x" ? "min-h-32" : "min-h-64"}`} />
      <div className="px-4 pb-4">
        <p className={`text-sm tabular-nums ${over ? "font-semibold text-alert" : "text-soft"}`}>{size} of {MOST[n]} letters{over ? ". Make it shorter." : ""}</p>
        {shows.length > 0 && <p className="mt-2 flex gap-2 rounded-lg bg-turn-wash p-3 text-turn-ink"><TriangleAlert size={17} aria-hidden className="mt-0.5 shrink-0" />This has {shows.join(" and ")} in it. Anyone can read a public post.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {draft !== null && draft !== kept && <button className="btn" disabled={busy || over || text.trim().length < 20} onClick={async () => { if (await run({ do: "social.saved", network: n, text })) setDraft(null); }}>Save changes</button>}
          <button className={may ? "btn" : "btn-quiet"} disabled={!may} onClick={() => window.open(WRITE[n](text), "_blank", "noopener")}><ExternalLink aria-hidden /> Open {place}</button>
          <button className="btn-quiet" onClick={async () => { await navigator.clipboard.writeText(text).then(() => setCopied(true), () => null); setTimeout(() => setCopied(false), 2000); }}><Copy aria-hidden /> {copied ? "Copied" : "Copy"}</button>
          {may && !saved.posted && <button className="btn-quiet" disabled={busy} onClick={async () => { if (await run({ do: "social.posted", network: n, text })) setDraft(null); }}><Check aria-hidden /> I posted it</button>}
          {canEdit && text !== fresh && <button className="btn-quiet" onClick={() => setDraft(fresh)}><RotateCcw aria-hidden /> Write it again</button>}
        </div>
        <p className="mt-3 text-sm text-soft">{c.sample ? "This is a sample claim, so its post cannot go out." : !canEdit ? "Someone who can approve on this claim can post it." : ready ? `Add the insurer's ${place} name, so that it sees the post.` : "You can change the text now, and post it when the time is up."}</p>
      </div>
    </section>
  );
}

const Logo = ({ n }: { n: Network }) => (
  <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden fill="currentColor" className={n === "x" ? "text-ink" : "text-[#0a66c2]"}>
    <path d={n === "x" ? "M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.65l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z" : "M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13M7.12 20.45H3.56V9h3.56z"} />
  </svg>
);
