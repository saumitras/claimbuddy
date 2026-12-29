import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ClaimTable } from "@/components/claim-table";
import { Empty, PageHead } from "@/components/ui";
import { overview } from "@/lib/server/overview";

export const metadata: Metadata = { title: "Claims" };
const FILTERS = { all: "All", yours: "Your turn", stay: "Hospital stay", discharge: "Stuck at discharge", rejected: "Rejected", done: "Finished" } as const;
type Filter = keyof typeof FILTERS;

export default async function Cases({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  const { items, who } = await overview(), p = await searchParams;
  const q = typeof p.q === "string" ? p.q.trim() : "", show: Filter = p.show && p.show in FILTERS ? (p.show as Filter) : "all";
  const pass = (f: Filter) => items.filter((i) => f === "all" || (f === "yours" ? !i.closed && i.status.whoActs === "family" : f === "done" ? i.closed : i.c.kind === f));
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = pass(show).filter((i) => { const t = [i.c.patientName, i.c.hospitalName, i.c.insurerName, i.c.claimNumber].join(" ").toLowerCase(); return words.every((w) => t.includes(w)); });
  return (
    <>
      <PageHead title={q ? `Claims matching “${q}”` : "Claims"} about="The one that needs something first is at the top.">{who.kind !== "guest" && <Link href="/new" className="btn sm:!hidden"><Plus size={20} aria-hidden /> New claim</Link>}</PageHead>
      <nav aria-label="Show" className="-ml-3 mb-4 flex flex-wrap gap-1">
        {(Object.keys(FILTERS) as Filter[]).map((f) => <Link key={f} href={{ pathname: "/cases", query: { ...(f !== "all" && { show: f }), ...(q && { q }) } }} aria-current={f === show ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-lg px-3 font-semibold transition-colors lg:min-h-9 ${f === show ? "bg-action-wash text-action" : "text-soft hover:bg-wash hover:text-ink"}`}>{FILTERS[f]} <span className="ml-1.5 font-normal tabular-nums opacity-80">{pass(f).length}</span></Link>)}
      </nav>
      {!list.length ? <Empty>{q ? "No claim matches this. Try only the patient's first name, or part of the claim number." : show === "all" ? "No claims yet. Tell ClaimBuddy what happened in the chat, or start one with New claim." : "None right now."}</Empty> : (
        <ClaimTable items={list} tag={who.kind !== "guest"} />
      )}
    </>
  );
}
