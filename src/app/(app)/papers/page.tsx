import type { Metadata } from "next";
import Link from "next/link";
import { FilePlus2, FileText } from "lucide-react";
import { Empty, PageHead, Pill, SampleTag } from "@/components/ui";
import { fieldRows, patientOf, titleOf } from "@/components/words";
import { papersIn } from "@/lib/case/status";
import { formatWhen } from "@/lib/case/time";
import { db } from "@/lib/server/db";
import { overview } from "@/lib/server/overview";

export const metadata: Metadata = { title: "Papers" };

export default async function Papers() {
  const { items, now, who } = await overview(), ids = items.map((i) => i.c.id);
  const mime = new Map((ids.length ? await db()`select id, mime from files where case_id in ${db()(ids)}` : []).map((r) => [r.id as string, r.mime as string]));
  const all = items.flatMap((i) => papersIn(i.events).filter((p) => mime.has(p.fileId)).map((p) => ({ ...p, c: i.c }))).sort((a, b) => b.at.getTime() - a.at.getTime());
  return (
    <>
      <PageHead title="Papers" about="Photos and PDFs from WhatsApp and the app, with what we read from each. Identity cards are never kept.">{who.kind !== "guest" && <Link href="/add" className="btn lg:!hidden"><FilePlus2 size={20} aria-hidden /> Add a paper</Link>}</PageHead>
      {!all.length ? <Empty>No papers yet. A photo of the health card is a good first one.</Empty> : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {all.map((p) => { const check = fieldRows(p.paper).filter((f) => f.unsure).length; return (
            <li key={p.fileId}><Link href={`/cases/${p.c.id}?tab=papers`} className="card block overflow-hidden transition-shadow hover:shadow-lift">
              <span className="grid h-40 place-items-center overflow-hidden border-b border-line bg-wash">
                {mime.get(p.fileId)!.startsWith("image/")
                  // eslint-disable-next-line @next/next/no-img-element -- private file, never optimised or cached
                  ? <img src={`/api/files/${p.fileId}`} alt="" loading="lazy" className="h-full w-full object-cover object-top" /> : <FileText size={32} strokeWidth={1.3} aria-hidden className="text-soft" />}
              </span>
              <span className="block p-4"><span className="flex flex-wrap items-center gap-2"><b className="min-w-0 truncate">{titleOf(p.paper)}</b>{p.c.sample && <SampleTag />}{check > 0 && <Pill tone="turn">{check} to check</Pill>}</span><span className="block text-soft">{patientOf(p.c)}, {formatWhen(p.at, now)}</span></span>
            </Link></li>
          ); })}
        </ul>
      )}
    </>
  );
}
