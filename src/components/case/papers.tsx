import { useState } from "react";
import { Download, FileText, Trash2 } from "lucide-react";
import type { Kind } from "@/lib/case/kind";
import { readyOf } from "@/lib/case/stay";
import type { PaperKind } from "@/lib/chat/papers";
import { papersIn } from "@/lib/case/status";
import { othersPapers } from "@/lib/claim/check";
import { formatWhen } from "@/lib/case/time";
import { post } from "../post";
import { Card, Empty } from "../ui";
import { Upload } from "../upload";
import { fieldRows, PAPER_NAME, titleOf } from "../words";
import { Checklist } from "./stay";
import type { View } from "./screen";

const USEFUL: Record<Exclude<Kind, "stay">, PaperKind[]> = { new: ["health_card"], discharge: ["health_card", "final_bill"], rejected: ["rejection_letter", "health_card", "policy", "discharge_summary", "final_bill"] };

export function PapersTab({ v }: { v: View }) {
  const { snap, now, canEdit } = v, papers = papersIn(snap.events).filter((p) => snap.files[p.fileId]), count = Object.keys(snap.files).length;
  const others = othersPapers(snap.events), stay = snap.case.kind === "stay", missing = (snap.case.kind === "stay" ? readyOf(snap.events).list.filter((k) => !k.need.ifAny).map((k) => k.need.kind) : USEFUL[snap.case.kind]).filter((k) => !papers.some((p) => p.paper.kind === k && !others[p.fileId]));
  const [asking, setAsking] = useState(false), [error, setError] = useState("");
  async function remove() { const r = await post(`/api/cases/${snap.case.id}/papers`, {}, "DELETE"); setError(r.ok ? "" : r.error); setAsking(false); }
  return (
    <div className="grid gap-6">
      {canEdit && <Card title="Add a paper"><p className="mb-4 max-w-prose text-soft">{missing.length ? `Still useful for this claim: ${missing.map((k) => PAPER_NAME[k].toLowerCase()).join(", ")}.` : "You have added the main papers. Anything else about this claim can go here too."}</p><Upload caseId={snap.case.id} /></Card>}
      {stay && <Checklist v={v} />}
      {papers.length > 0 && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"><h2 className="text-xl font-bold">{papers.length === 1 ? "1 paper" : `${papers.length} papers`}</h2><a className="btn-quiet" href={`/api/cases/${snap.case.id}/papers/pdf`} download><Download aria-hidden /> Download all as one PDF</a></div>}
      {!papers.length ? <Empty>{count ? "No papers yet, only voice notes." : "No papers in this case yet."}</Empty> : (
        <ul className="grid gap-4 md:grid-cols-2 md:items-start">
          {papers.map(({ fileId, at, paper }) => (
            <li key={fileId} className="card grid grid-cols-[6rem_1fr] content-start gap-4 p-4">
              <a href={`/api/files/${fileId}`} target="_blank" rel="noreferrer" aria-label={`Open the ${PAPER_NAME[paper.kind].toLowerCase()}`} className="grid h-28 place-items-center overflow-hidden rounded-lg border border-line bg-wash">
                {snap.files[fileId]!.startsWith("image/")
                  // eslint-disable-next-line @next/next/no-img-element -- private file, never optimised or cached
                  ? <img src={`/api/files/${fileId}`} alt="" loading="lazy" className="h-full w-full object-cover object-top" /> : <FileText size={26} strokeWidth={1.4} aria-hidden className="text-soft" />}
              </a>
              <div className="min-w-0"><h3 className="break-words text-lg font-bold">{titleOf(paper)}</h3><p className="text-soft">{titleOf(paper) !== PAPER_NAME[paper.kind] && `${PAPER_NAME[paper.kind]}. `}Added {formatWhen(at, now)}</p>{others[fileId] && <p className="mt-1 text-alert">This names {others[fileId]}, not the patient in the letter. We do not use it for this claim.</p>}</div>
              <dl className="col-span-2 grid gap-2">{fieldRows(paper).map((f) => <div key={f.key} className="flex flex-wrap justify-between gap-x-4"><dt className="text-soft">{f.label}</dt><dd className="min-w-0 break-words text-right">{f.value}{f.unsure && <span className="ml-2 font-normal text-alert">Please check</span>}</dd></div>)}</dl>
              {paper.reasons.length > 0 && <ol className="col-span-2 grid list-decimal gap-2 border-t border-line pl-5 pt-3">{paper.reasons.map((r, i) => <li key={i}>“{r.words}”{r.clause && <span className="text-soft"> Clause {r.clause}</span>}</li>)}</ol>}
            </li>
          ))}
        </ul>
      )}
      {canEdit && count > 0 && (asking ? (
        <div role="alertdialog" aria-label="Delete papers" className="rounded-xl border border-alert bg-alert-wash p-4">
          <p className="font-semibold">Delete {count === 1 ? "this file" : `these ${count} files`}, what we read from them, and any letter made from them? This cannot be undone.</p>
          <div className="mt-3 flex flex-wrap gap-3"><button className="btn" onClick={remove}>Yes, delete</button><button className="btn-quiet" onClick={() => setAsking(false)}>Keep them</button></div>
        </div>
      ) : <button className="flex min-h-11 items-center gap-2 justify-self-start text-soft hover:text-alert" onClick={() => setAsking(true)}><Trash2 size={16} strokeWidth={1.7} aria-hidden /> Delete all papers and voice notes</button>)}
      {error && <p role="alert" className="text-alert">{error}</p>}
    </div>
  );
}
