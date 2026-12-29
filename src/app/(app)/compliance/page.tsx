import type { Metadata } from "next";
import Link from "next/link";
import { Check, Clock } from "lucide-react";
import { Card, Empty, PageHead, Pill, type PillTone } from "@/components/ui";
import { describe, isFragment, known } from "@/components/words";
import { auditOf, type Verdict } from "@/lib/case/audit";
import { callingHours, DEMO_PHONES, HOURS } from "@/lib/case/hound";
import { CALLS_A_DAY } from "@/lib/case/limits";
import { formatWhen } from "@/lib/case/time";
import { FIELD } from "@/lib/chat/papers";
import { RULEBOOK } from "@/lib/claim/check";
import { overview } from "@/lib/server/overview";

export const metadata: Metadata = { title: "Compliance" };

/** `agent`: the voice agent is told this. Everything else is checked by code, so it cannot be talked out of it. */
const RULES: { name: string; value: string; agent?: true }[] = [
  { name: "Ask first", value: "No call goes out without the family's yes." },
  { name: "Calling hours", value: `Repeat calls to a hospital or insurer desk go out only between ${HOURS.from} and ${HOURS.to}.${DEMO_PHONES ? " Demo calls ring your own phone or a test phone, at any hour." : ""}` },
  { name: "Calls a day", value: `At most ${CALLS_A_DAY.claim} for one claim, and ${CALLS_A_DAY.person} for one person.` },
  { name: "Stop means stop", value: "One tap ends Hound mode and cancels a waiting call." },
  { name: "Says it is an AI", value: "In the first sentence of every call.", agent: true },
  { name: "Firm, never rude", value: "No shouting, insults or threats.", agent: true },
  { name: "Nothing made up", value: "A time, date or number is kept only if the desk said it." },
  { name: "Policy word for word", value: "A clause is shown only if its exact text is in the policy." },
  { name: "Unclear papers", value: "If a name, date or amount is hard to read, we ask." },
  { name: "Fair to the insurer", value: "When the policy and the dates favour the insurer, we say so." },
  { name: "Identity cards", value: "Aadhaar and PAN photos are not kept. Aadhaar numbers are hidden." },
  { name: "Letters and posts", value: "The family reads, changes and sends them. Nothing goes out from here." },
  { name: "Public posts", value: "Only after the insurer's time is up, and without the patient, the illness or the claim number." },
  { name: "Your papers", value: "Delete them at any time, with everything we read from them." },
];
const TONE: Record<Verdict, PillTone> = { Allowed: "good", Stopped: "alert", "Not counted": "turn", "To check": "turn", "Waits for you": "insurer", Deleted: "plain" };
const STAGES = [
  ["Before a call", "Code checks for the family's yes, the day's limit and the number. Repeat calls to a real desk also wait for desk hours. If a check fails, the phone does not ring."],
  ["During a call", "Code picks each question. The voice agent asks it and gives only facts from the claim."],
  ["After a call", "A reply counts only if it holds a clear answer. A yes or no counts only when two models agree."],
] as const;

export default async function Compliance() {
  const { items, now } = await overview();
  const log = items.flatMap(({ c, events }) => events.flatMap((e, k) => {
    const a = isFragment(e, events[k + 1]) ? null : auditOf(e, (key) => (FIELD[key as keyof typeof FIELD] ?? key).toLowerCase());
    return a ? [{ ...a, ...describe(e), e, c }] : [];
  })).sort((a, b) => b.e.at.getTime() - a.e.at.getTime());
  const n = (f: (l: (typeof log)[number]) => boolean) => log.filter(f).length, open = callingHours(now);
  const figures = [
    ["Yeses from the family", n((l) => l.e.body.type === "calls.approved" || l.e.body.type === "hound.on"), "To calls and Hound mode"],
    ["Calls placed", n((l) => l.e.body.type === "call.placed"), "Each one covered by a yes"],
    ["Replies not counted", n((l) => l.verdict === "Not counted"), "Too vague to write down"],
    ["Papers to check", n((l) => l.verdict === "To check"), "Not read clearly, so we asked"],
  ] as const;
  return (
    <>
      <PageHead title="Compliance" about="The rules every call, letter and post has to pass, and what they decided.">
        <Pill tone={open ? "good" : "turn"} icon={<Clock size={14} aria-hidden />}>{open ? `Desk hours: open until ${HOURS.to}` : `Desk hours: closed until ${HOURS.from}`}</Pill>
      </PageHead>
      <dl className="mb-6 grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4">
        {figures.map(([label, value, note]) => <div key={label} className="flex flex-col border-l border-line pl-4"><dt className="text-soft">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd><dd className="text-sm text-soft">{note}</dd></div>)}
      </dl>
      <div className="grid items-start gap-4 lg:grid-cols-[5fr_7fr]">
        <Card title="Rules it follows" side={<span className="text-sm text-soft">All {RULES.length} on</span>}>
          <ul className="divide-y divide-line">
            {RULES.map((r) => (
              <li key={r.name} className="grid grid-cols-[auto_1fr] gap-x-3 py-3 first:pt-1 last:pb-0">
                <span aria-hidden className="mt-0.5 grid size-5 place-items-center rounded-full bg-good-wash text-good"><Check size={13} strokeWidth={2.5} /></span>
                <div><div className="flex flex-wrap items-center justify-between gap-x-3"><h3 className="font-semibold">{r.name}</h3><span className="text-sm text-soft">{r.agent ? "Told to the agent" : "Checked by code"}</span></div><p className="text-soft">{r.value}</p></div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Audit trail" side={<span className="text-sm text-soft">{log.length > 14 ? `Latest 14 of ${log.length}` : "Every decision, with its reason"}</span>}>
          {log.length ? (
            <ul className="divide-y divide-line">
              {log.slice(0, 14).map((l) => (
                <li key={`${l.c.id}:${l.e.id}`} className="py-3 first:pt-1 last:pb-0">
                  <div className="flex items-start justify-between gap-3"><h3 className="font-semibold">{l.title}</h3><Pill tone={TONE[l.verdict]}>{l.verdict}</Pill></div>
                  {l.verdict === "Not counted" && l.quote && <p className="line-clamp-2">“{l.quote}”</p>}
                  <p className="text-soft">{l.reason}</p>
                  <p className="mt-0.5 text-sm text-soft"><time dateTime={l.e.at.toISOString()}>{formatWhen(l.e.at, now)}</time> · <Link href={`/cases/${l.c.id}`} className="hover:text-action hover:underline">{known(l.c.patientName)}</Link></p>
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing yet. The first call, paper or letter will show up here with the rule that let it through or stopped it.</Empty>}
        </Card>
      </div>
      <Card title="How the checks work" className="mt-4">
        <div className="grid gap-5 sm:grid-cols-3">{STAGES.map(([name, text]) => <div key={name}><h3 className="font-semibold">{name}</h3><p className="mt-1 text-soft">{text}</p></div>)}</div>
      </Card>
      <Card title="The insurance rules we rely on" className="mt-4">
        <p className="text-soft">In our words. Check the source before you quote one.</p>
        <dl className="mt-4 grid gap-4">{Object.values(RULEBOOK).map((r) => <div key={r.text}><dt>{r.text}</dt><dd className="text-sm text-soft">{r.from}</dd></div>)}</dl>
        <p className="mt-4 border-t border-line pt-4">ClaimBuddy is not a lawyer or an insurance agent. For a large claim, show the case to someone who is.</p>
      </Card>
    </>
  );
}
