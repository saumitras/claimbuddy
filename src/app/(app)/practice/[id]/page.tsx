import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PracticeRoom } from "@/components/practice";
import { PageHead } from "@/components/ui";
import { patientOf } from "@/components/words";
import { checkClaim } from "@/lib/claim/check";
import { drills } from "@/lib/claim/practice";
import { getCase, getEvents } from "@/lib/server/cases";
import { accessTo, whoami } from "@/lib/server/who";

export const metadata: Metadata = { title: "Hearing practice" };

export default async function Room({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, c = (await accessTo(await whoami(), id)) && (await getCase(id));
  if (!c) notFound();
  const list = drills(checkClaim(await getEvents(id)).checks, c.patientName);
  if (!list.length) notFound();
  return (
    <>
      <PageHead title={`Practice for ${patientOf(c)}`} about="Say only what is true. If you do not know something, say so."><Link href={`/cases/${id}?tab=check`} className="link">See the claim check</Link></PageHead>
      <PracticeRoom caseId={id} drills={list.map(({ id, ask, askHi, points }) => ({ id, ask, askHi, count: points.length }))} />
    </>
  );
}
