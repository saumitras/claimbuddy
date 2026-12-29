import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHead, Pill, SampleTag } from "@/components/ui";
import { CALL_OUTCOME, DESK, length, patientOf } from "@/components/words";
import { formatWhen } from "@/lib/case/time";
import { overview } from "@/lib/server/overview";

export const metadata: Metadata = { title: "Calls" };

export default async function Calls() {
  const { items, now } = await overview();
  const calls = items.flatMap((i) => i.calls.map((k) => {
    const end = i.events.find((e) => e.body.type === "call.ended" && e.body.callId === k.id)?.body;
    return { k, c: i.c, answers: i.events.filter((e) => e.body.type === "call.answer" && e.body.callId === k.id).length, outcome: end?.type === "call.ended" ? end.outcome : null };
  })).sort((a, b) => b.k.placedAt.getTime() - a.k.placedAt.getTime());
  return (
    <>
      <PageHead title="Calls" about="Each call to a hospital or insurer desk, with what was said. We call only after you approve it." />
      {!calls.length ? <Empty action={<Link className="btn" href="/cases">Open a claim to call from</Link>}>No calls yet.</Empty> : (
        <ul className="border-b border-line">
          {calls.map(({ k, c, answers, outcome }) => (
            <li key={k.id} className="border-t border-line"><Link href={`/cases/${c.id}?tab=calls#call-${k.id}`} className="grid gap-x-5 gap-y-1 py-3.5 hover:bg-wash sm:grid-cols-[6rem_1fr_auto] sm:items-center">
              <span><Pill tone={k.desk}>{DESK[k.desk]}</Pill></span>
              <span><b>{k.desk === "hospital" ? c.hospitalName : c.insurerName}</b><span className="block text-soft">For {patientOf(c)} {c.sample && <SampleTag />}</span></span>
              <span className="sm:text-right"><span className="block font-semibold">{k.status !== "ended" ? "On now" : outcome ? CALL_OUTCOME[outcome] : "Ended"}{k.seconds ? `, ${length(k.seconds)}` : ""}</span><span className="block text-soft">{formatWhen(k.placedAt, now)}{answers ? `, ${answers} ${answers === 1 ? "answer" : "answers"}` : ""}</span></span>
            </Link></li>
          ))}
        </ul>
      )}
    </>
  );
}
