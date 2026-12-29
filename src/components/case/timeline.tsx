import { useState } from "react";
import type { CaseEvent } from "@/lib/case/events";
import { formatWhen } from "@/lib/case/time";
import { Player } from "../player";
import { describe, isFragment } from "../words";
import type { View } from "./screen";

const SHOW = { all: "All", calls: "Calls", messages: "Messages", papers: "Papers and letters" } as const;
const kindOf = (e: CaseEvent): keyof typeof SHOW => (/^calls?\.|^promise/.test(e.body.type) ? "calls" : e.body.type.startsWith("message") ? "messages" : /^(paper|letter|policy)/.test(e.body.type) ? "papers" : "all");

export function Timeline({ v }: { v: View }) {
  const { snap, now } = v, [show, setShow] = useState<keyof typeof SHOW>("all");
  const list = snap.events.filter((e, i) => !isFragment(e, snap.events[i + 1]) && (show === "all" || kindOf(e) === show)).reverse();
  return (
    <>
      <div role="group" aria-label="Show" className="-ml-3 mb-4 flex flex-wrap gap-1">{(Object.keys(SHOW) as (keyof typeof SHOW)[]).map((s) => <button key={s} aria-pressed={s === show} onClick={() => setShow(s)} className={`inline-flex min-h-11 items-center rounded-lg px-3 font-semibold transition-colors lg:min-h-9 ${s === show ? "bg-action-wash text-action" : "text-soft hover:bg-wash hover:text-ink"}`}>{SHOW[s]}</button>)}</div>
      {!list.length && <p className="text-soft">Nothing here yet.</p>}
      <ol>
        {list.map((e) => { const d = describe(e); return (
          <li key={e.id} className="grid gap-x-4 border-t border-line py-3 sm:grid-cols-[9rem_1fr]">
            <time dateTime={e.at.toISOString()} className="text-soft">{formatWhen(e.at, now)}</time>
            <div className="min-w-0">
              <p className="font-semibold">{d.title}</p>{d.quote && <p className="max-w-prose whitespace-pre-line text-soft">“{d.quote}”</p>}
              {d.fileId && snap.files[d.fileId] && <div className="mt-2 max-w-sm"><Player src={`/api/files/${d.fileId}`} label="Voice note" /></div>}
            </div>
          </li>
        ); })}
      </ol>
    </>
  );
}
