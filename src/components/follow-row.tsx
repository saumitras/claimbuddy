import Link from "next/link";
import type { FollowUp } from "@/lib/case/followups";
import { formatWhen, span } from "@/lib/case/time";
import { formatDate } from "@/lib/claim/dates";
import { Pill, SampleTag } from "./ui";
import { DESK, patientOf } from "./words";

const STATE = { late: ["alert", "Late"], open: ["plain", "Due"], done: ["good", "Kept"], missed: ["alert", "Not kept"] } as const;
/** One promise or deadline. Without a case it is a row inside that case. */
export function FollowRow({ f, c, now, full }: { f: FollowUp; c?: { id: string; patientName: string; sample: boolean }; now: Date; full?: boolean }) {
  const gap = f.dueAt.getTime() - now.getTime(), far = Math.abs(gap) > 2 * 86_400_000, [tone, word] = STATE[f.state];
  const inside = (
    <>
      <span className="min-w-0">
        <span className="block font-semibold leading-snug">{f.who === "family" ? "You" : DESK[f.who]}: {f.what}</span>
        <span className="block text-sm text-soft">{c && <>{patientOf(c)}, </>}{far ? formatDate(f.dueAt) : formatWhen(f.dueAt, now)} {c?.sample && full && <SampleTag />}</span>
        {full && f.said && <span className="block text-sm text-soft">They said: “{f.said}”</span>}
      </span>
      <span className="text-right"><Pill tone={tone}>{word}{f.state === "late" ? ` by ${span(gap)}` : f.state === "open" ? ` in ${span(gap)}` : ""}</Pill></span>
    </>
  );
  const cls = "grid grid-cols-[1fr_auto] items-start gap-3 py-3";
  return <li>{c ? <Link href={`/cases/${c.id}`} className={`${cls} hover:bg-wash`}>{inside}</Link> : <div className={cls}>{inside}</div>}</li>;
}
