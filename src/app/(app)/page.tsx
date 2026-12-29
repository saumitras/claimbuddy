import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Mail, MessageCircle, Phone, Plus } from "lucide-react";
import { amountOf, ClaimTable } from "@/components/claim-table";
import { DayChart } from "@/components/day";
import { Dial, PathStrip, Pill, SampleTag, Stat, Turn } from "@/components/ui";
import { describe, DESK, isFragment, patientOf } from "@/components/words";
import { compare } from "@/lib/case/compare";
import { dayOf } from "@/lib/case/day";
import { readFacts } from "@/lib/case/facts";
import { formatWhen, short } from "@/lib/case/time";
import { formatDate, rupees } from "@/lib/claim/dates";
import { overview, type Item } from "@/lib/server/overview";

export const metadata: Metadata = { title: "Overview" };
const first = (i: Item) => patientOf(i.c).split(" ")[0];
const SHADE = ["var(--color-action)", "var(--color-action-mid)", "var(--color-action-pale)"];

export default async function Home() {
  const { items, counted, now, who } = await overview();
  if (!items.length) return (
    <section className="mx-auto max-w-xl py-10">
      <h1 className="text-3xl font-bold">Start with one claim</h1>
      <p className="mt-2 text-soft">Going to hospital? Keep every paper here from the first day. Already stuck? We phone the hospital and the insurer, compare what they say, and check a rejection against the policy.</p>
      <div className="mt-5 flex flex-wrap gap-3">{who.kind === "person" ? <><Link href="/chat" className="btn"><MessageCircle aria-hidden /> Tell us what happened</Link><Link href="/new" className="btn-quiet"><Plus aria-hidden /> Fill in a form</Link></> : <Link href="/new" className="btn"><Plus aria-hidden /> New claim</Link>}</div>
    </section>
  );
  const top = items.find((i) => !i.closed), open = counted.filter((i) => !i.closed), calls = counted.flatMap((i) => i.calls), minutes = Math.round(calls.reduce((s, c) => s + (c.seconds ?? 0), 0) / 60);
  const priced = open.flatMap((i) => { const n = amountOf(i); return n ? [{ i, n }] : []; }).sort((a, b) => b.n - a.n), total = priced.reduce((s, x) => s + x.n, 0);
  const shares = priced.length > 3 ? [...priced.slice(0, 2).map((x) => ({ name: first(x.i), n: x.n })), { name: `${priced.length - 2} others`, n: priced.slice(2).reduce((s, x) => s + x.n, 0) }] : priced.map((x) => ({ name: first(x.i), n: x.n }));
  const late = open.flatMap((i) => i.follow).filter((f) => f.state === "late").length, yours = open.filter((i) => i.status.whoActs === "family").length;
  const due = items.flatMap((i) => i.follow.filter((f) => f.state === "late" || f.state === "open").map((f) => ({ f, i }))).sort((a, b) => a.f.dueAt.getTime() - b.f.dueAt.getTime()).slice(0, 4);
  const latest = items.flatMap((i) => i.events.filter((e, k) => !isFragment(e, i.events[k + 1])).map((e) => ({ e, i }))).sort((a, b) => b.e.at.getTime() - a.e.at.getTime()).slice(0, 5);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <section aria-label="Totals">
        <h1 className="text-3xl font-bold tracking-[-0.02em]">Overview</h1>
        <div className="mt-5 grid gap-x-12 gap-y-7 lg:grid-cols-[1.25fr_1fr] lg:items-end">
          <div>
            <p className="text-soft">Being claimed</p>
            <p className="text-5xl font-semibold tracking-[-0.035em] tabular-nums">{total ? rupees(total) : "Not known yet"}</p>
            {total > 0 ? <ul className="mt-4 flex gap-[3px]">{shares.map((s, k) => <li key={k} className="min-w-[4.75rem]" style={{ flex: `${s.n} 1 0` }}><span aria-hidden className="block h-2.5 rounded-[3px]" style={{ background: SHADE[k] }} /><span className="mt-2 block truncate text-sm text-soft">{s.name}</span><span className="font-semibold tabular-nums">{rupees(s.n)}</span></li>)}</ul> : <p className="mt-1 text-sm text-soft">Add a bill or a rejection letter and the amount shows here.</p>}
          </div>
          <div className="grid grid-cols-3">
            <Stat href="/followups" label="Late promises" value={late} note={late ? "Need a push" : "None late"} alert={late > 0} />
            <Stat href="/calls" label="Calls made" value={calls.length} note={minutes ? `${minutes} ${minutes === 1 ? "minute" : "minutes"} in all` : calls.length ? undefined : "None yet"} />
            <Stat href="/cases?show=yours" label="Need you" value={yours} note={`of ${open.length} open`} />
          </div>
        </div>
      </section>

      {top ? <Top i={top} now={now} guest={who.kind === "guest"} /> : <section className="card p-6"><h2 className="text-2xl font-bold">Nothing is waiting</h2><p className="mt-1 text-soft">Every claim is finished.</p></section>}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_17.5rem]">
        <section aria-labelledby="claims">
          <Head id="claims" title="Claims" href="/cases" link="All claims" />
          <ClaimTable items={items.slice(0, 6)} tag={who.kind !== "guest"} />
        </section>
        <section aria-labelledby="soon">
          <Head id="soon" title="Coming up" href="/followups" link="All" />
          {due.length ? <ul>{due.map(({ f, i }) => (
            <li key={i.c.id + f.key}><Link href={`/cases/${i.c.id}`} className="block border-t border-line py-3 hover:bg-wash">
              <span className="block font-semibold">{f.what}</span>
              <span className="block text-sm text-soft">{f.who === "family" ? "You" : DESK[f.who]}, for {patientOf(i.c)}</span>
              <span className={`block text-sm ${f.state === "late" ? "text-alert" : "text-action"}`}>{f.state === "late" ? `${short(now.getTime() - f.dueAt.getTime())} late` : Math.abs(f.dueAt.getTime() - now.getTime()) > 2 * 86_400_000 ? `By ${formatDate(f.dueAt)}` : `By ${formatWhen(f.dueAt, now)}`}</span>
            </Link></li>
          ))}</ul> : <p className="border-t border-line pt-3 text-soft">Nobody has promised a time yet. When a desk gives one on a call, it is listed here and we check it.</p>}
        </section>
      </div>

      <section aria-labelledby="latest">
        <h2 id="latest" className="mb-3 text-xl font-bold">Latest</h2>
        <ul>{latest.map(({ e, i }) => (
          <li key={e.id}><Link href={`/cases/${i.c.id}?tab=timeline`} className="grid gap-x-4 border-t border-line py-2.5 hover:bg-wash sm:grid-cols-[8.5rem_9rem_1fr]"><time dateTime={e.at.toISOString()} className="text-soft">{formatWhen(e.at, now)}</time><span className="truncate font-semibold">{patientOf(i.c)}</span><span>{describe(e).title}</span></Link></li>
        ))}</ul>
      </section>
    </div>
  );
}

const Head = ({ id, title, href, link }: { id: string; title: string; href: string; link: string }) => <div className="mb-3 flex items-baseline justify-between"><h2 id={id} className="text-xl font-bold">{title}</h2><Link href={href} className="link">{link}</Link></div>;

/** The claim that needs something first, with its day drawn out. */
function Top({ i, now, guest }: { i: Item; now: Date; guest: boolean }) {
  const discharge = i.c.kind === "discharge", find = discharge ? compare(readFacts(i.events), now) : null, day = discharge ? dayOf(i.events, now) : null, url = `/cases/${i.c.id}`;
  const left = find?.clock ? find.clock.dueAt.getTime() - now.getTime() : null;
  return (
    <section aria-labelledby="first" className="card lift overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 p-5 sm:px-6">
        <div className="min-w-0 flex-[1_1_22rem]">
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-soft">{left !== null ? <Pill tone={left < 0 ? "alert" : "insurer"}>{short(left)} {left < 0 ? "late" : "left"}</Pill> : <Turn who={i.status.whoActs} />}<span>{patientOf(i.c)}{i.c.hospitalName && `, ${discharge ? "discharge from" : "treated at"} ${i.c.hospitalName}`}</span>{i.c.sample && !guest && <SampleTag />}</p>
          <h2 id="first" className="mt-2 max-w-2xl text-2xl font-bold tracking-[-0.02em]">{i.status.headline}</h2>
          <p className="mt-1 max-w-prose text-soft">{i.status.next}</p>
        </div>
        <div className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:*:flex-1">
          {!guest && find?.code === "late" && <Link href={`${url}?tab=letters`} className="btn-quiet"><Mail aria-hidden /> Write a letter</Link>}
          {!guest && discharge && (i.status.whoActs !== "family" || !i.calls.length) ? <Link href={`${url}?tab=calls`} className="btn"><Phone aria-hidden /> {i.calls.length ? "Call again" : "Call the desks"}</Link> : <Link href={url} className="btn">Open the claim <ArrowRight aria-hidden /></Link>}
        </div>
      </div>
      <div className="px-5 pb-5 sm:px-6">{day ? <DayChart day={day} /> : <div className="grid gap-5 sm:grid-cols-[1fr_auto] sm:items-center"><PathStrip steps={i.path} />{i.score && <Dial score={i.score} size={120} />}</div>}</div>
    </section>
  );
}
