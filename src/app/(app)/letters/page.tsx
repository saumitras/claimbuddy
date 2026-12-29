import type { Metadata } from "next";
import Link from "next/link";
import { Card, Empty, PageHead, Pill, SampleTag } from "@/components/ui";
import { lettersIn, patientOf } from "@/components/words";
import { LETTER, lettersFor } from "@/lib/claim/letters";
import { overview } from "@/lib/server/overview";

export const metadata: Metadata = { title: "Letters" };

export default async function Letters() {
  const { items, now } = await overview(), rows = items.filter((i) => i.c.kind !== "new" && i.c.kind !== "stay");
  return (
    <>
      <PageHead title="Letters" about="Each letter is filled in from the case: dates, clauses and the insurer's own words. You read it, change it, and send it yourself." />
      {!rows.length && <Empty>Letters are written from a claim. Start one first.</Empty>}
      <div className="grid gap-5">
        {rows.map((i) => { const made = lettersIn(i.events); return (
          <Card key={i.c.id} title={patientOf(i.c)} side={i.c.sample && <SampleTag />}>
            <ul className="divide-y divide-line">
              {lettersFor(i.c.kind, i.events, now).map(({ kind, ready, why }) => { const l = made.find((x) => x.kind === kind); return (
                <li key={kind}><Link href={`/cases/${i.c.id}?tab=letters`} className="grid gap-x-4 gap-y-1 py-3 hover:bg-wash sm:grid-cols-[1fr_auto] sm:items-center">
                  <span><b>{LETTER[kind].name}</b><span className="block text-soft">{ready || l ? LETTER[kind].about : why}</span></span>
                  <span>{l?.sentOn ? <Pill tone="good">Sent</Pill> : l ? <Pill tone="turn">Written, not sent</Pill> : ready ? <Pill>Ready to write</Pill> : <Pill>Not needed yet</Pill>}</span>
                </Link></li>
              ); })}
            </ul>
          </Card>
        ); })}
      </div>
    </>
  );
}
