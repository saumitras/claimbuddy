import type { Metadata } from "next";
import { Bar, Empty, PageHead, Pill } from "@/components/ui";
import { DESK } from "@/components/words";
import { compare } from "@/lib/case/compare";
import type { Desk } from "@/lib/case/events";
import { hasContent, readFacts } from "@/lib/case/facts";
import { overview } from "@/lib/server/overview";

export const metadata: Metadata = { title: "Hospitals and insurers" };
type Row = { name: string; desk: Desk; cases: number; calls: number; picked: number; asked: number; clear: number; promised: number; kept: number; denied: number };

export default async function Desks() {
  const { counted, now, who } = await overview();
  const rows = new Map<string, Row>();
  for (const i of counted) for (const desk of ["hospital", "insurer"] as const) {
    const name = desk === "hospital" ? i.c.hospitalName : i.c.insurerName;
    if (!name || !i.calls.some((k) => k.desk === desk)) continue;
    const key = `${desk}:${name.toLowerCase()}`, r = rows.get(key) ?? { name, desk, cases: 0, calls: 0, picked: 0, asked: 0, clear: 0, promised: 0, kept: 0, denied: 0 };
    r.cases++;
    for (const e of i.events) {
      const b = e.body;
      if (b.type === "call.placed" && b.desk === desk) r.calls++;
      if (b.type === "call.ended" && b.desk === desk && b.outcome === "talked") r.picked++;
      if (b.type === "call.answer" && b.desk === desk && b.kind !== "checking") { r.asked++; if (hasContent(b)) r.clear++; }
    }
    for (const f of i.follow) if (f.who === desk && f.said && f.state !== "open") { r.promised++; if (f.state === "done") r.kept++; }
    if (desk === "insurer" && i.c.kind === "discharge" && compare(readFacts(i.events), now).code === "late") r.denied++;
    rows.set(key, r);
  }
  const list = [...rows.values()].sort((a, b) => b.calls - a.calls);
  return (
    <>
      <PageHead title="Hospitals and insurers" about={`How each desk behaves on our calls: does it pick up, answer clearly and keep its word? ${who.kind === "guest" ? "These rows come from the sample cases, so the companies are invented." : "Counted from your own cases. Sample cases are left out."}`} />
      {!list.length ? <Empty>No desk has been called for a real case yet. This page fills up from calls, so there is nothing to show before the first one.</Empty> : (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.map((r) => (
            <li key={r.desk + r.name} className="card p-5">
              <div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="text-xl font-bold">{r.name}</h2><Pill tone={r.desk}>{DESK[r.desk]}</Pill></div>
              <div className="grid gap-3">
                <Bar label="Picked up" got={r.picked} of={r.calls} tone="fair" />
                <Bar label="Gave a clear answer" got={r.clear} of={r.asked} tone="fair" />
                {r.promised > 0 ? <Bar label="Kept its promised time" got={r.kept} of={r.promised} tone={r.kept === r.promised ? "good" : "bad"} /> : <p className="text-soft">No promised time has passed yet.</p>}
              </div>
              {r.denied > 0 && <p className="mt-3 text-alert">{r.denied} {r.denied === 1 ? "approval is" : "approvals are"} past the three hours right now</p>}
              <p className="mt-3 text-soft">From {r.cases} {r.cases === 1 ? "case" : "cases"}{r.calls < 5 ? ". Too few calls to judge this desk." : ""}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
