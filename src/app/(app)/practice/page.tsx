import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Empty, PageHead, SampleTag } from "@/components/ui";
import { patientOf } from "@/components/words";
import { checkClaim } from "@/lib/claim/check";
import { drills } from "@/lib/claim/practice";
import { overview } from "@/lib/server/overview";

export const metadata: Metadata = { title: "Hearing practice" };

export default async function Practice() {
  const { items } = await overview();
  const rows = items.map((i) => ({ i, list: i.c.kind === "rejected" ? drills(checkClaim(i.events).checks, i.c.patientName) : [], done: i.events.filter((e) => e.body.type === "practice.done").length })).filter((r) => r.list.length);
  return (
    <>
      <PageHead title="Hearing practice" about="The Insurance Ombudsman may call the family to a hearing. Here the insurer asks you its hard questions out loud, and we tell you which true points you made and which you left out." />
      {!rows.length ? <Empty>Practice needs a rejected claim whose reasons we have checked. Add the rejection letter and the policy to a case, and the questions appear here.</Empty> : (
        <ul className="grid gap-4 md:grid-cols-2">
          {rows.map(({ i, list, done }) => (
            <li key={i.c.id} className="card flex flex-col p-5">
              <h2 className="text-xl font-bold">{patientOf(i.c)} {i.c.sample && <SampleTag />}</h2>
              <p className="text-soft">{list.length} {list.length === 1 ? "question" : "questions"}{done ? `, practised ${done} ${done === 1 ? "time" : "times"}` : ""}</p>
              <ul className="my-4 grid gap-2">{list.map((d) => <li key={d.id} className="border-l-2 border-action-mid pl-3">“{d.ask}”</li>)}</ul>
              <Link href={`/practice/${i.c.id}`} className="btn mt-auto self-start">Start practising <ArrowRight size={20} aria-hidden /></Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
