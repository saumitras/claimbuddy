"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MessageCircle } from "lucide-react";
import { pathOf } from "@/lib/case/path";
import { statusOf } from "@/lib/case/status";
import { followUps } from "@/lib/case/followups";
import { checkClaim } from "@/lib/claim/check";
import { scoreCase } from "@/lib/claim/score";
import type { Snapshot } from "@/lib/server/live";
import { post } from "../post";
import { Avatar, Pill, SampleTag, Turn } from "../ui";
import { KIND, known, lettersIn, patientOf } from "../words";
import { CallsTab } from "./calls";
import { CheckTab } from "./check";
import { houndIn } from "./hound";
import { LettersTab } from "./letters";
import { Overview } from "./overview";
import { PapersTab } from "./papers";
import { PeopleTab } from "./people";
import { Timeline } from "./timeline";

const DATES = new Set(["createdAt", "at", "placedAt", "endedAt"]);
/** Event bodies keep their times as text, so only the outer fields become dates. */
function revive(text: string): Snapshot {
  const s = JSON.parse(text);
  const fix = (o: Record<string, unknown>) => { for (const k of DATES) if (typeof o[k] === "string") o[k] = new Date(o[k] as string); };
  fix(s.case); s.events.forEach(fix); s.calls.forEach(fix);
  return s;
}

const TABS = { overview: "Overview", check: "Claim check", papers: "Papers", calls: "Calls", letters: "Letters", people: "Family", timeline: "Activity" } as const;
export type TabId = keyof typeof TABS;
export type View = {
  snap: Snapshot; now: Date; canEdit: boolean; go: (t: TabId) => void;
  /** Does one small thing in this case. Gives back a message if it did not work. */
  act: (body: Record<string, unknown>) => Promise<string | null>;
  status: ReturnType<typeof statusOf>; claim: ReturnType<typeof checkClaim>; score: ReturnType<typeof scoreCase>;
  follow: ReturnType<typeof followUps>; path: ReturnType<typeof pathOf>;
};

export function CaseScreen({ initial, now: startNow, tab: startTab }: { initial: string; now: number; tab: string }) {
  const [snap, setSnap] = useState(() => revive(initial));
  const [now, setNow] = useState(startNow);
  const [offline, setOffline] = useState(false);
  const c = snap.case;
  const tabs = (Object.keys(TABS) as TabId[]).filter((t) => (t !== "check" || c.kind === "rejected") && (c.kind !== "stay" || (t !== "letters" && t !== "calls")) && (t !== "letters" || c.kind !== "new"));
  const [tab, setTab] = useState<TabId>(tabs.find((t) => t === startTab) ?? "overview");

  useEffect(() => {
    const source = new EventSource(`/api/cases/${c.id}/live`);
    source.onmessage = (m) => { setSnap(revive(m.data)); setOffline(false); setNow(Date.now()); };
    source.addEventListener("gone", () => window.location.assign("/cases"));
    source.onerror = () => setOffline(true);
    const tick = setInterval(() => setNow(Date.now()), 10_000);
    return () => { source.close(); clearInterval(tick); };
  }, [c.id]);
  useEffect(() => { if (window.location.hash) document.querySelector(window.location.hash)?.scrollIntoView(); }, []);

  const go = (t: TabId) => { setTab(t); window.history.replaceState(null, "", t === "overview" ? `/cases/${c.id}` : `/cases/${c.id}?tab=${t}`); window.scrollTo({ top: 0 }); };
  const view = useMemo((): View => {
    const at = new Date(now), e = snap.events;
    return {
      snap, now: at, canEdit: snap.access === "approve", go, status: statusOf(c.kind, e, at), claim: checkClaim(e), score: scoreCase(c.kind, e, at), follow: followUps(c.kind, e, at), path: pathOf(c.kind, e, at),
      act: async (body) => { const r = await post(`/api/cases/${c.id}/do`, body); return r.ok ? null : r.error; },
    };
  }, [snap, now]);
  const badge: Partial<Record<TabId, number>> = {
    check: view.claim.checks.length, papers: snap.events.filter((e) => e.body.type === "paper.read" && snap.files[e.body.fileId]).length, calls: snap.calls.length, letters: lettersIn(snap.events).length,
  };

  return (
    <>
      <header>
        <nav aria-label="You are here" className="text-sm text-soft"><Link href="/cases" className="-my-2 inline-block py-2 hover:text-action">Claims</Link> <span aria-hidden>/</span> {KIND[c.kind]}</nav>
        <div className="mt-3 flex items-center gap-3.5">
          <Avatar name={c.patientName} size={44} />
          <div className="min-w-0"><h1 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-3xl font-bold tracking-[-0.02em]">{patientOf(c)}<Turn who={view.status.whoActs} />{houndIn(view).on && <Pill tone="insurer">Hound mode</Pill>}{c.sample && <SampleTag />}</h1>
            <p className="text-soft">{known(c.insurerName)}{c.claimNumber ? `, claim ${c.claimNumber}` : ""}</p></div>
          {snap.chat && <Link href={`/chat?claim=${c.id}`} className="btn-quiet ml-auto max-sm:!px-3"><MessageCircle aria-hidden /><span className="max-sm:sr-only">Chat about this claim</span></Link>}
        </div>
      </header>
      {offline && <p role="status" className="mt-3 text-alert">Connection lost. Trying again.</p>}
      <div className="sticky top-14 z-20 -mx-4 mt-5 overflow-x-auto border-b border-line bg-paper px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        <div role="tablist" aria-label="Parts of this case" className="flex gap-6">
          {tabs.map((t) => (
            <button key={t} role="tab" id={`tab-${t}`} aria-selected={t === tab} aria-controls="panel" tabIndex={t === tab ? 0 : -1} onClick={() => go(t)}
              onKeyDown={(e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { const n = tabs[(tabs.indexOf(t) + d + tabs.length) % tabs.length]!; go(n); document.getElementById(`tab-${n}`)?.focus(); } }}
              className={`flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 font-semibold ${t === tab ? "border-action text-action" : "border-transparent text-soft hover:text-ink"}`}>
              {TABS[t]}{!!badge[t] && <span className="font-normal text-soft">{badge[t]}</span>}
            </button>
          ))}
        </div>
      </div>
      <div role="tabpanel" id="panel" aria-labelledby={`tab-${tab}`} className="pt-6">
        {tab === "overview" ? <Overview v={view} /> : tab === "check" ? <CheckTab v={view} /> : tab === "papers" ? <PapersTab v={view} /> : tab === "calls" ? <CallsTab v={view} /> : tab === "letters" ? <LettersTab v={view} /> : tab === "people" ? <PeopleTab v={view} /> : <Timeline v={view} />}
      </div>
    </>
  );
}
