import type { Metadata } from "next";
import Link from "next/link";
import { Bar, Card, Dial, Empty, PageHead, SampleTag, TONE_COLOR } from "@/components/ui";
import { patientOf } from "@/components/words";
import { BANDS } from "@/lib/claim/score";
import { overview } from "@/lib/server/overview";

export const metadata: Metadata = { title: "Claim scores" };
const PARTS = {
  rejected: [["Answers to the insurer's reasons", 60, "How well each reason in the letter can be answered from the policy and the papers."], ["Papers in the case", 25, "The letter, the policy, the discharge summary and the bill."], ["Steps taken", 15, "The review letter is written and sent."]],
  discharge: [["The hospital sent the request", 20, "In the hospital desk's own words."], ["The insurer has it", 20, "In the insurer desk's own words."], ["Nothing is missing", 15, "The insurer is not waiting for a paper."], ["There is proof of sending", 10, "The time it was sent and a reference number."], ["Both desks agree", 10, "They do not contradict each other."], ["Papers in the case", 5, "The health card and the bill."], ["The insurer has approved", 20, "Without this, a stuck discharge stops at 80."]],
} as const;

export default async function Scores() {
  const { items } = await overview(), scored = items.filter((i) => i.score).sort((a, b) => a.score!.total - b.score!.total);
  return (
    <>
      <PageHead title="Claim scores" about="How ready each claim is, out of 100. It is not the chance of winning. The points are added up by fixed rules, so the same case always gets the same score." />
      {!scored.length ? <Empty>No case has a score yet.</Empty> : (
        <Card title="Lowest first">
          <ul className="divide-y divide-line">
            {scored.map((i) => (
              <li key={i.c.id} className="grid gap-x-6 gap-y-3 py-5 first:pt-0 last:pb-0 md:grid-cols-[130px_1fr] md:items-center">
                <Dial score={i.score!} size={120} />
                <div>
                  <Link href={`/cases/${i.c.id}`} className="link">{patientOf(i.c)}</Link> {i.c.sample && <SampleTag />}
                  {i.score!.cap && <p className="mt-1 max-w-prose">{i.score!.cap}</p>}
                  {i.score!.raise[0] ? <p className="mt-1"><span className="text-soft">To raise it:</span> {i.score!.raise[0].label} <b className="text-good">+{i.score!.raise[0].points}</b></p> : <p className="mt-1 text-soft">{i.c.kind === "rejected" && !i.closed ? "The insurer looks right, so more papers will not change much. An older health policy could, if there was one." : "Nothing in the case can raise it right now."}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-2 lg:items-start">
        {(["rejected", "discharge"] as const).map((k) => (
          <Card key={k} title={k === "rejected" ? "What counts for a rejected claim" : "What counts for a stuck discharge"}>
            <ul className="grid gap-3">{PARTS[k].map(([name, of, about]) => <li key={name}><p className="flex justify-between gap-3 font-semibold"><span>{name}</span><span className="tabular-nums">{of}</span></p><p className="text-soft">{about}</p></li>)}</ul>
            {k === "rejected" && <p className="mt-4 border-t border-line pt-3">The insurer needs only one valid reason to refuse. So the weakest reason limits the whole score: a claim where the insurer looks right cannot go above 20.</p>}
          </Card>
        ))}
        <Card title="What the bands mean" className="lg:col-span-2">
          <ul className="flex flex-wrap gap-x-8 gap-y-2">{BANDS.map((b, i) => <li key={b.name} className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full" style={{ background: TONE_COLOR[b.tone] }} /><b>{b.name}</b><span className="text-soft">{b.from} to {i ? BANDS[i - 1]!.from - 1 : 100}</span></li>)}</ul>
        </Card>
      </div>
    </>
  );
}
