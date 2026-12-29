import type { Metadata } from "next";
import Link from "next/link";
import { AddPaper } from "@/components/upload";
import { Empty, PageHead } from "@/components/ui";
import { patientOf } from "@/components/words";
import { overview } from "@/lib/server/overview";
import { accessTo } from "@/lib/server/who";

export const metadata: Metadata = { title: "Add" };

export default async function Add() {
  const { items, who } = await overview();
  const own = (await Promise.all(items.map(async (i) => ((await accessTo(who, i.c.id)) === "approve" ? [{ id: i.c.id, name: `${patientOf(i.c)}${i.c.insurerName ? `, ${i.c.insurerName}` : ""}` }] : [])))).flat();
  return (
    <div className="mx-auto max-w-xl">
      <PageHead title="Add a paper" about="A prescription, a test report, a bill, a letter or the policy. We read it and put it to work." />
      {own.length ? <AddPaper cases={own} /> : <Empty action={who.kind === "guest" ? <a className="btn" href="/enter#start">Sign in</a> : <Link className="btn" href="/new">New claim</Link>}>{who.kind === "guest" ? "Sample cases cannot be changed. Sign in to add your own papers." : "A paper needs a claim to go in. Start one first."}</Empty>}
      {own.length > 0 && <p className="mt-6">Is this about another patient? <Link href="/new" className="link">Start a new claim</Link></p>}
    </div>
  );
}
