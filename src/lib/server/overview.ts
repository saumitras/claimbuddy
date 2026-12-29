import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { followUps, type FollowUp } from "@/lib/case/followups";
import type { CaseEvent } from "@/lib/case/events";
import { readFacts } from "@/lib/case/facts";
import { pathOf, type Step } from "@/lib/case/path";
import { statusOf, type Status } from "@/lib/case/status";
import { scoreCase, type Score } from "@/lib/claim/score";
import type { Who } from "@/lib/gate";
import { eventsOf, listCases, toCall, type Call, type Case } from "./cases";
import { db } from "./db";
import { freshSamples } from "./samples";
import { whoami } from "./who";

export type Item = { c: Case; events: CaseEvent[]; calls: Call[]; status: Status; score: Score | null; follow: FollowUp[]; path: Step[]; closed: boolean };

const isClosed = (i: Pick<Item, "events" | "c">) =>
  i.events.some((e) => e.body.type === "outcome.told" && e.body.result === "paid") || (i.c.kind === "discharge" && readFacts(i.events).insurer.decision?.yes === true);
/** Lower comes first: a promise that ran out, then what the family has to do, then the rest. */
const urgency = (i: Item) => (i.closed ? 9 : i.c.kind === "stay" ? 3 : i.follow.some((f) => f.state === "late") ? 0 : i.status.whoActs === "family" ? 1 : 2) + (i.c.sample ? 0.5 : 0);

/** Every case this person may see, worked out once per page. */
export const overview = cache(async (): Promise<{ who: Who; now: Date; items: Item[]; /** Cases that count in totals. Invented ones count only for guests, who see nothing else. */ counted: Item[] }> => {
  const who = await whoami();
  if (!who) redirect("/enter");
  if (who.kind !== "person") await freshSamples();
  const cases = await listCases(who), ids = cases.map((c) => c.id), now = new Date();
  const [events, calls] = await Promise.all([eventsOf(ids), ids.length ? db()`select * from calls where case_id in ${db()(ids)} order by placed_at` : []]);
  const items = cases.map((c) => {
    const e = events.get(c.id)!, score = scoreCase(c.kind, e, now);
    return { c, events: e, calls: calls.filter((x) => x.case_id === c.id).map(toCall), status: statusOf(c.kind, e, now), score, follow: followUps(c.kind, e, now), path: pathOf(c.kind, e, now), closed: isClosed({ c, events: e }) };
  }).sort((a, b) => urgency(a) - urgency(b) || b.c.createdAt.getTime() - a.c.createdAt.getTime());
  return { who, now, items, counted: who.kind === "guest" ? items : items.filter((i) => !i.c.sample) };
});
