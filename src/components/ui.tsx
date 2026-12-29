import Link from "next/link";
import { Check, CircleAlert, CircleCheck, CircleHelp, TriangleAlert } from "lucide-react";
import type { Step } from "@/lib/case/path";
import type { Verdict } from "@/lib/claim/check";
import type { Score, Tone } from "@/lib/claim/score";

/** Small pieces every screen is built from. Colour never carries meaning alone: each has words or an icon too. */
export const PageHead = ({ title, about, children }: { title: string; about?: string; children?: React.ReactNode }) => (
  <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div className="max-w-2xl"><h1 className="text-3xl font-bold tracking-[-0.02em]">{title}</h1>{about && <p className="mt-1 text-soft">{about}</p>}</div>
    {children}
  </header>
);
export const Card = ({ title, side, children, className = "" }: { title?: string; side?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <section className={`card p-5 sm:px-6 ${className}`}>
    {title && <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4"><h2 className="text-xl font-bold">{title}</h2>{side}</div>}
    {children}
  </section>
);
export const Empty = ({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) => (
  <div className="rounded-xl border border-dashed border-[#d5dce7] p-6 text-soft"><p className="max-w-prose">{children}</p>{action && <div className="mt-4">{action}</div>}</div>
);

const PILL = { good: "bg-good-wash text-good", turn: "bg-turn-wash text-turn-ink", alert: "bg-alert-wash text-alert", hospital: "bg-hospital-wash text-hospital", insurer: "bg-insurer-wash text-insurer", plain: "bg-[#eff2f7] text-soft" };
export type PillTone = keyof typeof PILL;
export const Pill = ({ tone = "plain", icon, children }: { tone?: PillTone; icon?: React.ReactNode; children: React.ReactNode }) => (
  <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-sm font-semibold ${PILL[tone]}`}>{icon}{children}</span>
);
export const SampleTag = () => <Pill>Sample</Pill>;

export const WHO = { family: "Your turn", hospital: "With the hospital", insurer: "With the insurer", claimbuddy: "With ClaimBuddy" } as const;
export const Turn = ({ who, closed }: { who: keyof typeof WHO | null; closed?: boolean }) =>
  !who || closed ? <Pill tone="good" icon={<Check size={14} aria-hidden />}>Done</Pill> : <Pill tone={who === "family" ? "turn" : who === "claimbuddy" ? "plain" : who}>{WHO[who]}</Pill>;

export const VERDICT_TONE: Record<Verdict, PillTone> = { strong: "good", arguable: "turn", missing_paper: "turn", need_answer: "turn", need_policy: "turn", cannot_check: "plain", insurer_right: "alert" };
export const VerdictIcon = ({ v, size = 15 }: { v: Verdict; size?: number }) =>
  v === "strong" ? <CircleCheck size={size} aria-hidden /> : v === "insurer_right" ? <CircleAlert size={size} aria-hidden /> : v === "arguable" || v === "missing_paper" ? <TriangleAlert size={size} aria-hidden /> : <CircleHelp size={size} aria-hidden />;

export const TONE_COLOR: Record<Tone, string> = { good: "var(--color-good)", fair: "var(--color-action)", low: "var(--color-turn)", bad: "var(--color-alert)" };

/** A half circle that fills with the score. */
export function Dial({ score, size = 190 }: { score: Score; size?: number }) {
  const full = Math.PI * 80;
  return (
    <figure className="grid justify-items-center" style={{ width: size }}>
      <svg viewBox="0 0 200 112" width={size} role="img" aria-label={`${score.total} out of 100, ${score.band}`}>
        <path d="M20 100a80 80 0 0 1 160 0" fill="none" stroke="var(--color-line)" strokeWidth="9" strokeLinecap="round" />
        {score.total > 0 && <path className="dial" d="M20 100a80 80 0 0 1 160 0" fill="none" stroke={TONE_COLOR[score.tone]} strokeWidth="9" strokeLinecap="round" strokeDasharray={full} strokeDashoffset={full * (1 - score.total / 100)} style={{ "--full": full } as React.CSSProperties} />}
        <text x="100" y="92" textAnchor="middle" fontSize="46" fontWeight="500" letterSpacing="-1.5" fill="var(--color-ink)">{score.total}</text>
      </svg>
      <figcaption className="-mt-1 font-semibold">{score.band}</figcaption>
    </figure>
  );
}
export const ScoreChip = ({ score }: { score: Score | null }) => score && (
  <span className="inline-flex items-center gap-2 whitespace-nowrap" title="How ready this claim is, out of 100">
    <span aria-hidden className="h-[5px] w-14 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full" style={{ width: `${score.total}%`, background: TONE_COLOR[score.tone] }} /></span>
    <span className="min-w-[2ch] tabular-nums"><span className="sr-only">Ready: </span>{score.total}</span>
  </span>
);
export const Bar = ({ label, got, of, note, tone = "good" }: { label: string; got: number; of: number; note?: string; tone?: Tone }) => (
  <div>
    <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{label}</span><span className="tabular-nums text-soft">{got} of {of}</span></div>
    <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full" style={{ width: `${of ? (got / of) * 100 : 0}%`, background: TONE_COLOR[tone] }} /></div>
    {note && <p className="mt-1 text-sm text-soft">{note}</p>}
  </div>
);

const HOLDER: Record<Step["holder"], string> = { family: "You", hospital: "Hospital", insurer: "Insurer", claimbuddy: "ClaimBuddy" };
const STEP_COLOR: Record<Step["state"], string> = { done: "var(--color-action)", now: "var(--color-action-mid)", stuck: "var(--color-alert)", next: "var(--color-line)" };
/** Whose hands the claim is in. The claim moves along the line, and stops at whoever is holding it. */
export function PathStrip({ steps }: { steps: Step[] }) {
  return (
    <ol className="grid gap-2 sm:auto-cols-fr sm:grid-flow-col" aria-label="Where the claim is">
      {steps.map((s, i) => {
        const here = s.state === "now" || s.state === "stuck", name = HOLDER[s.holder];
        return (
          <li key={i} aria-current={here ? "step" : undefined} className="grid grid-cols-[0.25rem_1fr] gap-x-3 sm:block">
            <span aria-hidden className="rounded-full sm:block sm:h-1" style={{ background: STEP_COLOR[s.state] }} />
            <span className="block py-0.5 sm:pt-2.5">
              <span className={`flex items-start gap-1.5 leading-snug ${s.state === "next" ? "text-soft" : "font-semibold"}`}>{s.state === "done" && <Check size={15} aria-hidden className="mt-0.5 shrink-0 text-action" />}{s.name}</span>
              <span className={`block text-sm ${s.state === "stuck" ? "text-alert" : "text-soft"}`}>{s.state === "stuck" ? (s.holder === "family" ? "Waiting for you" : `Stuck with the ${name.toLowerCase()}`) : here ? `Now: ${name}` : s.state === "done" ? "Done" : name}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
export const Stat = ({ label, value, note, href, alert }: { label: string; value: string | number; note?: string; href: string; alert?: boolean }) => (
  <Link href={href} className="group block border-l border-line py-1 pl-4 first:border-l-0 first:pl-0 sm:pl-5 lg:first:border-l lg:first:pl-5">
    <span className="block text-soft group-hover:text-action">{label}</span>
    <span className="mt-1 block text-2xl font-semibold tabular-nums">{value}</span>
    {note && <span className={`block text-sm ${alert ? "text-alert" : "text-soft"}`}>{note}</span>}
  </Link>
);
export const Avatar = ({ name, size = 32 }: { name: string; size?: number }) => (
  <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-action-wash text-xs font-semibold text-action" style={{ width: size, height: size }}>{name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => [...w][0]!.toUpperCase()).join("") || "?"}</span>
);
