import type { Metadata } from "next";
import { Socials } from "@/components/socials";
import { Card, Empty, PageHead, Pill, SampleTag } from "@/components/ui";
import { patientOf } from "@/components/words";
import { savedPosts, socialOf } from "@/lib/case/social";
import { overview } from "@/lib/server/overview";
import { accessTo } from "@/lib/server/who";

export const metadata: Metadata = { title: "Socials" };

const RANK = { ready: 0, counting: 1, held: 2, over: 3, none: 4 };
export default async function SocialsPage() {
  const { who, items, now } = await overview();
  const rows = (await Promise.all(items.map(async (i) => ({ i, s: socialOf(i.c.kind, i.c, i.events, now), canEdit: (await accessTo(who, i.c.id)) === "approve" }))))
    .filter((r) => r.s.state !== "none").sort((a, b) => RANK[a.s.state] - RANK[b.s.state]);
  return (
    <>
      <PageHead title="Socials" about="If the insurer gives no result in time, we write a public post for X and LinkedIn from what happened on the claim. You read it, change it and post it. ClaimBuddy does not post by itself yet." />
      {!rows.length && <Empty>Posts are written for a claim that is stuck or rejected. There is none now.</Empty>}
      <div className="grid gap-5">
        {rows.map(({ i, s, canEdit }) => {
          const { id, kind, patientName, claimNumber, insurerName, sample } = i.c;
          return s.state === "ready" || s.state === "counting" ? (
            <Socials key={id} c={{ id, kind: kind as "discharge" | "rejected", patientName, claimNumber, insurerName, sample }} name={patientOf(i.c)} canEdit={canEdit} now={now} posts={savedPosts(i.events)}
              state={s.state} from={s.from} due={s.due} hours={s.hours} drafts={s.drafts} />
          ) : (
            <Card key={id} title={patientOf(i.c)} side={sample && <SampleTag />}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><Pill tone={s.state === "over" ? "good" : "plain"}>{s.state === "over" ? "Settled" : "No post"}</Pill><p>{s.state === "held" ? s.why.en : "The insurer has given a result, so there is nothing to post. If you posted before, tell people how it ended."}</p></div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
