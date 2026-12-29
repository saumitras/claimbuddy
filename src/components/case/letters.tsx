import { useState } from "react";
import { Copy, Printer } from "lucide-react";
import type { LetterKind } from "@/lib/case/events";
import { formatDate, rupees, todayInIndia } from "@/lib/claim/dates";
import { LETTER, lettersFor } from "@/lib/claim/letters";
import { Card, Pill } from "../ui";
import { lettersIn, type LetterNow } from "../words";
import type { View } from "./screen";

export function LettersTab({ v }: { v: View }) {
  const { snap, now, canEdit, act } = v, made = lettersIn(snap.events);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const run = async (body: Record<string, unknown>) => { setBusy(true); const e = await act(body); setError(e); setBusy(false); return !e; };
  const outcome = snap.events.findLast((e) => e.body.type === "outcome.told")?.body;
  const late = lettersFor(snap.case.kind, snap.events, now);
  const extra = snap.events.findLast((e) => e.body.type === "fact.told" && e.body.key === "extra_charges")?.body;
  return (
    <div className="grid gap-6">
      {error && <p role="alert" className="text-alert">{error}</p>}
      {late.map(({ kind, ready, why }) => {
        const l = made.find((x) => x.kind === kind);
        return (
          <Card key={kind} title={LETTER[kind].name} side={l?.sentOn ? <Pill tone="good">Sent on {formatDate(new Date(l.sentOn))}</Pill> : l ? <Pill tone="turn">Not sent yet</Pill> : undefined}>
            <p className="max-w-prose text-soft">{LETTER[kind].about} It goes to: {LETTER[kind].to}.</p>
            {kind === "delay" && ready && canEdit && (
              <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run({ do: "fact", key: "extra_charges", value: String(new FormData(e.currentTarget).get("value")) }); }}>
                <label className="grid gap-1 font-semibold">Extra charges because of the wait, in rupees<input name="value" inputMode="numeric" className="field max-w-56 font-normal" defaultValue={extra?.type === "fact.told" ? extra.value : ""} required /></label><button className="btn-quiet" disabled={busy}>Save</button>
                {extra?.type === "fact.told" && l && <p className="w-full text-soft">{rupees(Number(extra.value))} saved. Write the letter again to include it.</p>}
              </form>
            )}
            {!l && !ready && <p className="mt-3 max-w-prose rounded-lg bg-wash p-3">{why}</p>}
            {l && <Editor key={l.letterId} l={l} canEdit={canEdit} busy={busy} run={run} />}
            {ready && canEdit && !l?.sentOn && <Write again={!!l} edited={!!l?.edited} busy={busy} write={() => run({ do: "letter", kind })} kind={kind} />}
          </Card>
        );
      })}
      {canEdit && made.some((l) => l.sentOn) && (!outcome || (outcome.type === "outcome.told" && outcome.result !== "paid")) && (
        <Card title="Has the insurer answered?">
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void run({ do: "outcome", result: String(f.get("result")), amount: String(f.get("amount") ?? "") }); }}>
            <label className="grid gap-1 font-semibold">What did it say?<select name="result" className="field max-w-sm font-normal"><option value="paid">It paid the claim</option><option value="part_paid">It paid a part</option><option value="refused">It refused again</option></select></label>
            <label className="grid gap-1 font-semibold">Amount paid, if any<input name="amount" inputMode="numeric" className="field max-w-56 font-normal" placeholder="Rupees" /></label>
            <button className="btn justify-self-start" disabled={busy}>Save</button>
          </form>
        </Card>
      )}
    </div>
  );
}

function Write({ again, edited, busy, write, kind }: { again: boolean; edited: boolean; busy: boolean; write: () => void; kind: LetterKind }) {
  const [sure, setSure] = useState(false);
  if (again && edited && sure) return <p className="mt-4 rounded-lg bg-alert-wash p-3"><b>Your changes will be lost.</b> <button className="link mx-3" onClick={() => { setSure(false); write(); }}>Write it again</button><button className="link" onClick={() => setSure(false)}>Keep mine</button></p>;
  return <button className={`${again ? "btn-quiet" : "btn"} mt-4`} disabled={busy} onClick={() => (edited ? setSure(true) : write())}>{again ? "Write it again from the case" : `Write the ${LETTER[kind].name.toLowerCase()}`}</button>;
}

function Editor({ l, canEdit, busy, run }: { l: LetterNow; canEdit: boolean; busy: boolean; run: (b: Record<string, unknown>) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null), [copied, setCopied] = useState(false);
  const text = draft ?? l.text, blanks = text.match(/\[[^\]]+\]/g) ?? [], open = canEdit && !l.sentOn;
  return (
    <div className="mt-4 grid gap-3">
      <textarea aria-label={LETTER[l.kind].name} className="field min-h-[28rem] whitespace-pre-wrap p-4 text-[0.9375rem] leading-relaxed sm:p-7" value={text} readOnly={!open} onChange={(e) => setDraft(e.target.value)} />
      <div aria-hidden className="print-this hidden">{text}</div>
      {blanks.length > 0 && !l.sentOn && <p className="text-turn-ink">Fill in before sending: {[...new Set(blanks)].map((b) => b.slice(1, -1)).join(", ")}.</p>}
      <div className="flex flex-wrap gap-2">
        {draft !== null && draft !== l.text && <button className="btn" disabled={busy} onClick={async () => { if (await run({ do: "letter.edit", letterId: l.letterId, text: draft })) setDraft(null); }}>Save changes</button>}
        <button className="btn-quiet" onClick={async () => { await navigator.clipboard.writeText(text).catch(() => null); setCopied(true); setTimeout(() => setCopied(false), 2000); }}><Copy size={18} aria-hidden /> {copied ? "Copied" : "Copy"}</button>
        <button className="btn-quiet" onClick={() => window.print()}><Printer size={18} aria-hidden /> Print or save as PDF</button>
      </div>
      {open && (
        <form className="flex flex-wrap items-end gap-2 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); void run({ do: "letter.sent", letterId: l.letterId, on: String(new FormData(e.currentTarget).get("on")) }); }}>
          <label className="grid gap-1 font-semibold">Sent it? On what date?<input type="date" name="on" required defaultValue={todayInIndia()} max={todayInIndia()} className="field max-w-56 font-normal" /></label><button className="btn" disabled={busy || (draft !== null && draft !== l.text)}>I have sent it</button>
          {l.kind === "review" && <p className="w-full text-soft">We then count one month for the insurer to answer.</p>}
        </form>
      )}
    </div>
  );
}
