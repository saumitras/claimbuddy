import type { Metadata } from "next";
import { FollowRow } from "@/components/follow-row";
import { Card, Empty, PageHead } from "@/components/ui";
import type { FollowUp } from "@/lib/case/followups";
import { overview } from "@/lib/server/overview";

export const metadata: Metadata = { title: "Follow-ups" };
const GROUPS: { state: FollowUp["state"]; title: string }[] = [{ state: "late", title: "Late" }, { state: "open", title: "Coming up" }, { state: "missed", title: "Not kept" }, { state: "done", title: "Kept" }];

export default async function FollowUps() {
  const { items, now } = await overview();
  const all = items.flatMap((i) => i.follow.map((f) => ({ f, c: i.c }))), made = all.filter((x) => x.f.state !== "open" && x.f.said).length, kept = all.filter((x) => x.f.state === "done" && x.f.said).length;
  return (
    <>
      <PageHead title="Follow-ups" about={`Every time a desk promises something, we note the time and check it.${made ? ` So far ${kept} of ${made} promises were kept.` : ""}`} />
      {!all.length && <Empty>Nothing to follow up yet. Promises from calls and the dates for letters are added here on their own.</Empty>}
      <div className="grid gap-5">
        {GROUPS.map((g) => { const list = all.filter((x) => x.f.state === g.state); return list.length > 0 && (
          <Card key={g.state} title={g.title} side={<span className="text-soft">{list.length}</span>}><ul className="divide-y divide-line">{list.map(({ f, c }) => <FollowRow key={c.id + f.key} f={f} c={c} now={now} full />)}</ul></Card>
        ); })}
      </div>
    </>
  );
}
