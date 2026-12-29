import { useState } from "react";
import { Check, Circle, TriangleAlert } from "lucide-react";
import type { Problem } from "@/lib/case/kind";
import { readyOf, STAGE, worthChecking, type Stage } from "@/lib/case/stay";
import { titleOf } from "@/lib/chat/papers";
import { Card } from "../ui";
import type { View } from "./screen";

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** What the claim will need, what is here, and what is still to come. */
export function Checklist({ v }: { v: View }) {
  const r = readyOf(v.snap.events), worry = worthChecking(v.snap.events, v.now);
  return (
    <>
      {worry.map((w) => <p key={w.en} className="flex items-start gap-2.5 rounded-xl bg-turn-wash px-5 py-4 text-turn-ink"><TriangleAlert className="mt-0.5 shrink-0" size={17} aria-hidden /><span className="max-w-prose">{w.en}</span></p>)}
      <Card title="What the claim will need" side={<span className="text-soft">{r.have} of {r.of} main papers</span>}>
        <div className="grid gap-5">{(Object.keys(STAGE) as Stage[]).map((s) => (
          <section key={s}><h3 className="text-sm text-soft">{STAGE[s]}</h3>
            <ul className="mt-1">{r.list.filter((k) => k.need.stage === s).map(({ need, papers }) => (
              <li key={need.kind} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 border-t border-line py-2.5">
                {papers.length ? <Check size={18} aria-label="Here" className="mt-0.5 text-good" /> : <Circle size={18} strokeWidth={1.5} aria-label="Not here yet" className="mt-0.5 text-soft/60" />}
                <div><p className={papers.length ? "font-semibold" : ""}>{cap(need.name.en)}{need.ifAny && !papers.length && <span className="text-soft">, if there is one</span>}</p>
                  {papers.length ? <p className="flex flex-wrap gap-x-4">{papers.map((p) => (v.snap.files[p.fileId] ? <a key={p.fileId} href={`/api/files/${p.fileId}`} target="_blank" rel="noreferrer" className="link py-0.5">{titleOf(p.paper)}</a> : null))}</p> : <p className="text-soft">{need.why}</p>}</div>
              </li>
            ))}</ul>
          </section>
        ))}</div>
      </Card>
    </>
  );
}

const MOVE: Record<Problem, { name: string; about: string }> = {
  stay: { name: "Going to hospital, or admitted", about: "We keep every paper ready for the claim." },
  discharge: { name: "Discharge is stuck", about: "The patient can leave, but the approval has not come." },
  rejected: { name: "The claim was rejected", about: "The insurer refused to pay, or cut the amount." },
};
/** One tap turns a stay into the claim it has become. The papers stay where they are. */
export function Move({ v }: { v: View }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), kind = v.snap.case.kind;
  if (!v.canEdit || (kind !== "new" && kind !== "stay") || v.status.whoActs === null) return null;
  const run = async (body: Record<string, unknown>) => { setBusy(true); const e = await v.act(body); setError(e); setBusy(false); if (!e) v.go("overview"); };
  return (
    <Card title={kind === "new" ? "What is happening?" : "If something goes wrong"}>
      <p className="mb-4 max-w-prose text-soft">{kind === "new" ? "Pick one, so we know what to do first." : "Tell us here or in the chat. We start at once, with the papers you already added."}</p>
      <div className="grid gap-3 sm:grid-cols-2">{(kind === "new" ? (["stay", "discharge", "rejected"] as const) : (["discharge", "rejected"] as const)).map((k) => (
        <button key={k} disabled={busy} className="rounded-xl border border-line p-4 text-left transition-colors hover:border-action-mid hover:bg-wash" onClick={() => run({ do: "kind", kind: k })}><b className="block">{MOVE[k].name}</b><span className="text-soft">{MOVE[k].about}</span></button>
      ))}</div>
      {kind === "stay" && <p className="mt-4 border-t border-line pt-3 text-soft">Did the insurer pay? <button className="link" disabled={busy} onClick={() => run({ do: "outcome", result: "paid" })}>Mark it as paid</button></p>}
      {error && <p role="alert" className="mt-3 text-alert">{error}</p>}
    </Card>
  );
}
/** For a tap that was a mistake, as long as nothing has been done about it. */
export function MoveBack({ v }: { v: View }) {
  const [error, setError] = useState<string | null>(null), { kind, sample } = v.snap.case;
  if (!v.canEdit || sample || (kind !== "discharge" && kind !== "rejected") || v.snap.calls.length || v.claim.letter) return null;
  return <p className="text-soft">Nothing is wrong yet? <button className="link" onClick={async () => setError(await v.act({ do: "kind", kind: "stay" }))}>Only keep the papers for now</button>{error && <span role="alert" className="block text-alert">{error}</span>}</p>;
}
