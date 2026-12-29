import Link from "next/link";
import { readyOf } from "@/lib/case/stay";
import { claimFacts } from "@/lib/claim/check";
import { rupees } from "@/lib/claim/dates";
import type { Item } from "@/lib/server/overview";
import { Avatar, SampleTag, ScoreChip, Turn } from "./ui";
import { patientOf } from "./words";

const Papers = ({ i }: { i: Item }) => { const r = readyOf(i.events); return <span className="tabular-nums">{r.have} of {r.of} papers</span>; };
export const amountOf = (i: Item) => claimFacts(i.events).claimed?.value ?? null;

/** Every claim on one line: a table on a computer, a list on a phone. */
export function ClaimTable({ items, tag }: { items: Item[]; tag: boolean }) {
  const cell = "border-t border-line py-3 pr-4 align-middle";
  // The name and the labels keep the width they need. When there is no room the sentence goes first, then the amount.
  const roomy = "hidden @min-[38rem]:table-cell", fits = "hidden @min-[30rem]:table-cell";
  return (
    <div className="@container">
      <table className="hidden w-full table-fixed border-separate border-spacing-0 text-left sm:table">
        <thead className="text-sm text-soft"><tr>{[["Patient", ""], ["Amount", `${fits} w-24`], ["Now", `${roomy} w-[21%] @4xl:w-[34%]`], ["Status", "w-35"], ["Ready", "w-22 !pr-0"]].map(([t, w]) => <th key={t} scope="col" className={`pb-2 pr-4 font-normal ${w}`}>{t}</th>)}</tr></thead>
        <tbody>{items.map((i) => { const n = amountOf(i); return (
          <tr key={i.c.id} className="relative hover:bg-wash">
            <th scope="row" className={`${cell} font-normal`}><span className="flex items-center gap-3"><Avatar name={i.c.patientName} /><span className="min-w-0"><Link href={`/cases/${i.c.id}`} className="block truncate font-semibold after:absolute after:inset-0">{patientOf(i.c)}</Link><span className="block truncate text-sm text-soft">{i.c.insurerName || "Insurer not known yet"}</span></span>{tag && i.c.sample && <SampleTag />}</span></th>
            <td className={`${cell} ${fits} tabular-nums`}>{n ? rupees(n) : <span className="text-soft">Not known</span>}</td>
            <td className={`${cell} ${roomy} text-soft`}><span className="line-clamp-2">{i.status.headline}</span></td>
            <td className={cell}><Turn who={i.status.whoActs} closed={i.closed} /></td>
            <td className={`${cell} !pr-0`}>{i.score ? <ScoreChip score={i.score} /> : i.c.kind === "stay" ? <Papers i={i} /> : <span className="text-soft">No score</span>}</td>
          </tr>
        ); })}</tbody>
      </table>
      <ul className="sm:hidden">{items.map((i) => { const n = amountOf(i); return (
        <li key={i.c.id}><Link href={`/cases/${i.c.id}`} className="flex items-start gap-3 border-t border-line py-3.5">
          <Avatar name={i.c.patientName} size={36} />
          <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-3"><b className="truncate">{patientOf(i.c)}</b>{n && <span className="tabular-nums">{rupees(n)}</span>}</span><span className="block text-soft">{i.status.headline}</span><span className="mt-1.5 flex flex-wrap items-center gap-2"><Turn who={i.status.whoActs} closed={i.closed} />{tag && i.c.sample && <SampleTag />}</span></span>
        </Link></li>
      ); })}</ul>
    </div>
  );
}
