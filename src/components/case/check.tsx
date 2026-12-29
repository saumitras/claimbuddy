import Link from "next/link";
import { useState } from "react";
import { FileCheck2, Mic, Scale } from "lucide-react";
import { type Ask, type Check, REASON_NAME, RULEBOOK, VERDICT } from "@/lib/claim/check";
import { drills } from "@/lib/claim/practice";
import { Empty, Pill, VERDICT_TONE, VerdictIcon } from "../ui";
import { Upload } from "../upload";
import type { View } from "./screen";

export function CheckTab({ v }: { v: View }) {
  const { claim, canEdit, snap, go } = v, id = snap.case.id;
  if (!claim.letter) return <Empty action={canEdit && <Upload caseId={id} label="Add the rejection letter" />}>Add the rejection letter. We take each reason in it and check it against the policy, the dates and the insurance rules.</Empty>;
  if (claim.reading) return <p role="status" className="card p-6">Reading the reasons in the letter. This takes a few seconds.</p>;
  return (
    <div className="grid gap-6">
      {!claim.policy && <div className="rounded-xl bg-action-wash p-5"><p className="max-w-prose font-semibold">Add the full policy, so we can compare each reason with its exact words.</p>{canEdit && <div className="mt-3"><Upload caseId={id} label="Add the policy" /></div>}</div>}
      {!claim.checks.length && <Empty>We found no reasons in this letter. Try a clearer photo of every page.</Empty>}
      <ol className="grid gap-6">{claim.checks.map((k, i) => <li key={i}><Reason k={k} n={i + 1} of={claim.checks.length} v={v} /></li>)}</ol>
      {claim.checks.length > 0 && <div className="flex flex-wrap gap-3">
        <button className="btn" onClick={() => go("letters")}>Write the review letter</button>
        {drills(claim.checks, snap.case.patientName).length > 0 && <Link className="btn-quiet" href={`/practice/${id}`}><Mic size={20} aria-hidden /> Practise the hearing</Link>}
      </div>}
    </div>
  );
}

/** A paper kept during the stay may be the one the insurer says it never got. */
function Maybe({ name, m, v }: { name: string; m: { fileId: string; title: string }; v: View }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const tell = async (what: "paper.have" | "paper.not") => { setBusy(true); setError(await v.act({ do: what, name, fileId: m.fileId })); setBusy(false); };
  return <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-action-wash px-4 py-3"><span>You already have <a className="link" target="_blank" rel="noreferrer" href={`/api/files/${m.fileId}`}>{m.title}</a> here. Is it this paper?</span>{v.canEdit && <span className="flex gap-2"><button className="btn-quiet" disabled={busy} onClick={() => tell("paper.have")}>Yes, use it</button><button className="btn-quiet" disabled={busy} onClick={() => tell("paper.not")}>No</button></span>}{error && <span role="alert" className="text-alert">{error}</span>}</span>;
}

/** Marks the sentence that matters inside the clause. */
function Quoted({ text, k }: { text: string; k: string }) {
  const at = k ? text.indexOf(k) : -1;
  return at < 0 || k.length === text.length ? <>{text}</> : <>{text.slice(0, at)}<mark className="rounded bg-action-pale/60 px-0.5 text-ink">{k}</mark>{text.slice(at + k.length)}</>;
}

function Reason({ k, n, of, v }: { k: Check; n: number; of: number; v: View }) {
  const tone = VERDICT_TONE[k.verdict];
  return (
    <article className="card overflow-hidden">
      <header className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-soft">Reason {n} of {of}: {REASON_NAME[k.kind].toLowerCase()}</p><Pill tone={tone} icon={<VerdictIcon v={k.verdict} />}>{VERDICT[k.verdict].en}</Pill></div>
        <h2 className="mt-2.5 text-xl font-semibold">The insurer wrote: “{k.words}”{k.clauseQuoted && <span className="font-normal text-soft"> Clause {k.clauseQuoted.replace(/^clause\s*/i, "")}</span>}</h2>
        <p className="mt-2.5 max-w-prose">{k.why.en}</p>
        <p lang="hi" className="mt-1 max-w-prose text-soft">{k.why.hi}</p>
        {k.ask && v.canEdit ? <AskForm ask={k.ask} v={v} /> : <p className="mt-4 max-w-prose rounded-lg bg-wash p-3"><b>What to do:</b> {k.todo.en}</p>}
        {k.papers.length > 0 && <ul className="mt-4 grid gap-3">{k.papers.map((p) => (
          <li key={p.name} className="flex flex-wrap items-center gap-3">{p.fileId ? <><FileCheck2 size={17} aria-hidden className="text-good" /><a className="link" target="_blank" rel="noreferrer" href={`/api/files/${p.fileId}`}>{p.name}</a><span className="text-soft">Added</span></> : <><b>{p.name}</b>{p.maybe && v.snap.files[p.maybe.fileId] && <Maybe name={p.name} m={p.maybe} v={v} />}{v.canEdit ? <Upload caseId={v.snap.case.id} answers={p.name} label="Add this paper" quiet /> : <Pill tone="turn">Not added yet</Pill>}</>}</li>
        ))}</ul>}
      </header>
      {(k.working.length > 0 || k.quotes.length > 0) && (
        <div className="grid gap-6 border-t border-line bg-wash/60 p-5 sm:p-6 lg:grid-cols-[1fr_1.4fr]">
          {k.working.length > 0 && <div><h3 className="font-bold">How we worked it out</h3><dl className="mt-2 divide-y divide-line">{k.working.map((w) => <div key={w.label} className="flex justify-between gap-4 py-2"><dt className="text-soft">{w.label}</dt><dd className="text-right font-semibold">{w.value}</dd></div>)}</dl></div>}
          {k.quotes.length > 0 && <div className="grid content-start gap-4"><h3 className="font-bold">What your policy says</h3>{k.quotes.map((q) => (
            <figure key={q.clause.number} className="border-l-2 border-action-mid pl-4"><figcaption className="text-soft">Clause {q.clause.number}, {q.clause.title}, page {q.clause.page}{q.rule === "quoted" ? ". The insurer relies on this one" : ""}</figcaption><blockquote className="mt-1"><Quoted text={q.clause.text} k={q.key} /></blockquote></figure>
          ))}{v.claim.policy && v.snap.files[v.claim.policy] && <a className="link justify-self-start" target="_blank" rel="noreferrer" href={`/api/files/${v.claim.policy}`}>Open the policy</a>}</div>}
        </div>
      )}
      <footer className="grid gap-4 border-t border-line p-5 sm:p-6">
        {k.rules.map((r) => <p key={r} className="flex max-w-prose gap-3"><Scale size={16} strokeWidth={1.6} aria-hidden className="mt-0.5 shrink-0 text-soft" /><span>{RULEBOOK[r].text}<span className="block text-sm text-soft">{RULEBOOK[r].from}</span></span></p>)}
        {k.theySay.length > 0 && <div><h3 className="font-bold">What they may say back</h3><ul className="mt-1 grid list-disc gap-1 pl-5">{k.theySay.map((t) => <li key={t}>{t}</li>)}</ul></div>}
      </footer>
    </article>
  );
}

function AskForm({ ask, v }: { ask: Ask; v: View }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const send = async (value: string) => { setBusy(true); setError(await v.act({ do: "fact", key: ask.key, value })); setBusy(false); };
  const choices = ask.type === "yes_no" ? [["yes", "Yes"], ["no", "No"]] : ask.type === "yes_no_unsure" ? [["yes", "Yes"], ["no", "No"], ["not_sure", "Not sure"]] : null;
  return (
    <div className="mt-4 rounded-xl bg-action-wash p-4">
      <p id={`ask-${ask.key}`} className="font-semibold">{ask.question.en}</p><p lang="hi" className="text-soft">{ask.question.hi}</p>
      {choices ? <div className="mt-3 flex flex-wrap gap-2" role="group" aria-labelledby={`ask-${ask.key}`}>{choices.map(([value, label]) => <button key={value} disabled={busy} className="btn-quiet min-w-20" onClick={() => send(value!)}>{label}</button>)}</div> : (
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void send(String(new FormData(e.currentTarget).get("value"))); }}>
          <input name="value" required aria-labelledby={`ask-${ask.key}`} className="field max-w-56" type={ask.type === "date" ? "date" : "text"} inputMode={ask.type === "money" ? "numeric" : undefined} placeholder={ask.type === "money" ? "Rupees" : undefined} /><button className="btn" disabled={busy}>Save</button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-alert">{error}</p>}
    </div>
  );
}
