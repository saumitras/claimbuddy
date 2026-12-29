import { ArrowRight, FileText, TriangleAlert } from "lucide-react";
import { compare } from "@/lib/case/compare";
import { dayOf } from "@/lib/case/day";
import { readFacts } from "@/lib/case/facts";
import { papersIn } from "@/lib/case/status";
import { formatTime, formatWhen, short } from "@/lib/case/time";
import { formatDate, parseRupees, rupees } from "@/lib/claim/dates";
import type { Place } from "@/lib/claim/score";
import { Clock } from "../clock";
import { DayChart } from "../day";
import { Bar, Card, Dial, PathStrip, Pill } from "../ui";
import { describe, DESK, factRows, isFragment, known, titleOf } from "../words";
import { Approve, CallCard } from "./calls";
import { HoundCard } from "./hound";
import { Checklist, Move, MoveBack } from "./stay";
import { Upload } from "../upload";
import type { TabId, View } from "./screen";

const PLACE: Record<Place, TabId> = { now: "calls", check: "check", papers: "papers", calls: "calls", letters: "letters" };

export function Overview({ v }: { v: View }) {
  const { snap, now, status, score, path, go } = v, c = snap.case, discharge = c.kind === "discharge";
  const facts = readFacts(snap.events), finding = compare(facts, now), clock = discharge && finding.code !== "approved" ? finding.clock : null, day = discharge ? dayOf(snap.events, now) : null;
  const next: TabId | null = status.whoActs !== "family" ? null : c.kind === "rejected" ? (!v.claim.letter || !v.claim.policy ? "papers" : v.claim.checks.some((k) => k.ask || k.verdict === "missing_paper") ? "check" : "letters") : discharge && finding.code === "nothing_yet" ? "calls" : null;
  const latest = snap.events.filter((e, i) => !isFragment(e, snap.events[i + 1])).slice(-5).reverse(), call = snap.calls.at(-1);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_17.5rem]">
      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-6">
        <section aria-label="Now" className="card lift overflow-hidden">
          <div className="grid gap-5 p-5 sm:px-6 md:grid-cols-[1fr_auto] md:items-start">
            <div aria-live="polite">
              <div className="mb-2 flex flex-wrap gap-2 empty:hidden">
                {finding.code === "sent_not_received" && discharge && <Pill tone="alert" icon={<TriangleAlert size={14} aria-hidden />}>The desks do not agree</Pill>}
                {snap.calls.filter((x) => x.status !== "ended").map((x) => <Pill key={x.id} tone={x.desk} icon={<span aria-hidden className="on-line size-2 rounded-full bg-current" />}>{x.status === "placing" ? `Ringing the ${x.desk}` : `On the phone with the ${x.desk}`}</Pill>)}
              </div>
              <h2 className="max-w-2xl text-2xl font-bold tracking-[-0.02em]">{status.headline}</h2>
              <p className="mt-1.5 max-w-prose text-soft">{status.next}</p>
              {next && <button className="btn mt-4" onClick={() => go(next)}>{next === "papers" ? "Add the paper" : next === "check" ? "Open the claim check" : next === "letters" ? "Go to the letter" : "Call the desks"} <ArrowRight aria-hidden /></button>}
            </div>
            {c.kind === "stay" && v.canEdit && status.whoActs !== null && <div className="md:max-w-72"><Upload caseId={c.id} label="Add papers" /></div>}
            {clock && <Clock startedAt={clock.startedAt.getTime()} dueAt={clock.dueAt.getTime()} estimated={clock.estimated} now={now.getTime()} />}
          </div>
          {day && <div className="px-5 pb-4 sm:px-6"><DayChart day={day} /></div>}
          <div className="border-t border-line px-5 py-4 sm:px-6"><PathStrip steps={path} /></div>
        </section>

        {c.kind === "stay" && <Checklist v={v} />}
        <Move v={v} />

        <HoundCard v={v} />

        {call && <CallCard key={call.id} k={call} v={v} title={call.status === "ended" ? `Last call, ${call.desk}` : undefined} />}

        {discharge && (
          <section aria-label="What each desk says" className="card grid sm:grid-cols-2">
            {(["hospital", "insurer"] as const).map((desk) => {
              const last = snap.calls.filter((x) => x.desk === desk).at(-1), rows = factRows(facts[desk]);
              return (
                <article key={desk} className={`border-line p-5 sm:px-6 ${desk === "insurer" ? "max-sm:border-t sm:border-l" : ""}`}>
                  <header className="flex flex-wrap items-baseline justify-between gap-x-3"><h3 className="text-xl font-bold">{DESK[desk]} says</h3><p className="text-sm text-soft">{!last ? "Not called yet" : last.status === "placing" ? "Ringing" : last.status === "active" ? "On the call now" : `Called at ${formatTime(last.placedAt)}`}</p></header>
                  {!rows.length ? <p className="mt-2 text-soft">Nothing yet.</p> : <dl className="mt-2 grid grid-cols-[minmax(0,1fr)]">{rows.map((r) => <div key={r.topic} className="flex justify-between gap-4 border-t border-line py-2"><dt className="text-soft">{r.label}</dt><dd className="text-right font-semibold" title={`They said: “${r.said}”`}>{r.value}</dd></div>)}</dl>}
                </article>
              );
            })}
            {finding.conflict && <p className="flex items-start gap-2.5 rounded-b-xl bg-alert-wash px-5 py-3 sm:col-span-2 sm:px-6"><TriangleAlert className="mt-0.5 shrink-0 text-alert" size={17} aria-hidden /><span>They do not agree. {finding.conflict}</span></p>}
          </section>
        )}
        {discharge && <Approve v={v} />}

        {score && (
          <Card title="How ready this claim is" side={<span className="text-sm text-soft">Not the chance of winning</span>}>
            <div className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-start"><div className="justify-self-center"><Dial score={score} size={150} /></div>
              <div className="grid gap-3.5">{score.parts.map((p) => <Bar key={p.label} label={p.label} got={p.got} of={p.of} note={p.note} tone={p.got === p.of ? "good" : p.got ? "fair" : "low"} />)}</div></div>
            {score.cap && <p className="mt-4 rounded-lg bg-wash p-3">{score.cap}</p>}
            {score.raise.length > 0 && <><h3 className="mt-5 font-semibold">To raise it</h3><ul className="mt-1.5">{score.raise.map((r) => <li key={r.label}><button className="flex min-h-11 w-full items-center justify-between gap-3 border-t border-line py-2 text-left hover:bg-wash" onClick={() => go(PLACE[r.go])}><span>{r.label}</span><span className="font-semibold text-good">+{r.points}</span></button></li>)}</ul></>}
          </Card>
        )}
        <MoveBack v={v} />
        <Card title="Latest" side={<button className="link" onClick={() => go("timeline")}>All activity</button>}>
          <ul>{latest.map((e) => <li key={e.id} className="grid gap-x-4 border-t border-line py-2.5 sm:grid-cols-[8.5rem_1fr]"><time dateTime={e.at.toISOString()} className="text-soft">{formatWhen(e.at, now)}</time><p>{describe(e).title}</p></li>)}</ul>
        </Card>
      </div>
      <Details v={v} />
    </div>
  );
}

/** The facts of the claim in one place, always beside the story. On a phone it comes after it. */
function Details({ v }: { v: View }) {
  const { snap, now, follow, go } = v, c = snap.case, f = v.claim.facts, papers = papersIn(snap.events).filter((p) => snap.files[p.fileId]);
  const given = papersIn(snap.events).find((p) => p.paper.kind === "approval_letter")?.paper, approved = given && !given.unsure.includes("amount_approved") ? parseRupees(given.fields.amount_approved ?? "") : null;
  const rows: [string, string | null][] = [["Amount", f.claimed && rupees(f.claimed.value)], ["Hospital", known(c.hospitalName)], ["Insurer", known(c.insurerName)], ["Claim no.", c.claimNumber || null], ["Approved", approved ? rupees(approved) : null], ["Admitted", f.admitted && formatDate(f.admitted.value)], ["Treated for", f.diagnosis?.value ?? null], ["Covered since", f.coveredSince && formatDate(f.coveredSince.value)], ["Sum insured", f.sumInsured && rupees(f.sumInsured.value)]];
  const H = "mb-2 font-bold";
  return (
    <aside aria-label="Details" className="grid grid-cols-[minmax(0,1fr)] content-start gap-7 lg:sticky lg:top-32 lg:self-start">
      <section><h2 className={H}>Details</h2><dl>{rows.map(([k, x]) => x && <div key={k} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 border-t border-line py-2"><dt className="text-soft">{k}</dt><dd className="break-words">{x}</dd></div>)}</dl></section>
      {follow.length > 0 && <section><h2 className={H}>Promises and dates</h2><ul>{follow.map((p) => { const gap = p.dueAt.getTime() - now.getTime(), far = Math.abs(gap) > 2 * 86_400_000, when = far ? formatDate(p.dueAt) : formatWhen(p.dueAt, now); return (
        <li key={p.key} className="border-t border-line py-2.5"><p>{p.what}</p><p className="text-sm text-soft">{p.who === "family" ? "You" : DESK[p.who]}, {when}. <span className={p.state === "late" || p.state === "missed" ? "text-alert" : p.state === "done" ? "text-good" : "text-action"}>{p.state === "late" ? `${short(gap)} late` : p.state === "missed" ? "Not kept" : p.state === "done" ? "Kept" : `In ${short(gap)}`}</span></p></li>
      ); })}</ul></section>}
      <section><div className="flex items-baseline justify-between"><h2 className={H}>Papers</h2><button className="link" onClick={() => go("papers")}>{v.canEdit ? "Add or see" : "See all"}</button></div>
        {!papers.length ? <p className="border-t border-line pt-2 text-soft">None yet.</p> : <ul>{papers.slice(0, 7).map((p) => <li key={p.fileId} className="border-t border-line"><a href={`/api/files/${p.fileId}`} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2.5 hover:text-action lg:min-h-10"><FileText size={16} strokeWidth={1.6} aria-hidden className="shrink-0 text-soft" /><span className="truncate">{titleOf(p.paper)}</span><span className="ml-auto shrink-0 text-sm text-soft">{formatWhen(p.at, now).split(",")[0]}</span></a></li>)}</ul>}
      </section>
    </aside>
  );
}
