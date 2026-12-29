import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaseScreen } from "@/components/case/screen";
import { patientOf } from "@/components/words";
import { getCase } from "@/lib/server/cases";
import { getSnapshot } from "@/lib/server/live";
import { accessTo, whoami } from "@/lib/server/who";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> };
const may = async (id: string) => accessTo(await whoami(), id);
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => { const { id } = await params, c = (await may(id)) && (await getCase(id)); return { title: c ? patientOf(c) : "Case" }; };

export default async function CasePage({ params, searchParams }: Props) {
  const { id } = await params, who = await whoami(), access = await accessTo(who, id), snap = who && access && (await getSnapshot(id, access, who));
  if (!snap) notFound();
  const { tab } = await searchParams;
  return <CaseScreen key={id} initial={JSON.stringify(snap)} now={Date.now()} tab={typeof tab === "string" ? tab : "overview"} />;
}
