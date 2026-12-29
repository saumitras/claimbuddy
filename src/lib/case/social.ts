import { formatDate } from "@/lib/claim/dates";
import { say, type Say } from "@/lib/chat/say";
import { checkClaim, RULEBOOK } from "@/lib/claim/check";
import { compare, delayOf } from "./compare";
import type { CaseEvent, Network } from "./events";
import { callFacts } from "./facts";
import { followUps } from "./followups";
import type { Kind } from "./kind";
import { formatTime, formatWhen } from "./time";

/** The last step when nothing else works: a public post. Code writes it from what is on the timeline, and the family posts it. */
const HOUR = 3_600_000, DAY = 24 * HOUR;
export const NETWORKS: Network[] = ["x", "linkedin"];
export const NETWORK_NAME: Record<Network, string> = { x: "X", linkedin: "LinkedIn" };
export const MOST: Record<Network, number> = { x: 280, linkedin: 3000 };
/** How long the insurer gets, in hours. The first one is what we start with. */
export const LIMITS: Record<"discharge" | "rejected", number[]> = { discharge: [3, 1, 6, 24], rejected: [7 * 24, 3 * 24, 15 * 24, 30 * 24] };
export const limitName = (h: number) => (h < 24 ? `${h} ${h === 1 ? "hour" : "hours"}` : `${h / 24} ${h === 24 ? "day" : "days"}`);

export type Social =
  | { state: "none" }
  | { state: "over" }
  /** Writing about the insurer now would not be fair, or would not help. */
  | { state: "held"; why: Say }
  | { state: "counting" | "ready"; from: Date; due: Date; hours: number; drafts: Record<Network, string> };
type Names = { insurerName: string; patientName: string };

export function socialOf(kind: Kind, c: Names, events: CaseEvent[], now: Date): Social {
  if (kind !== "discharge" && kind !== "rejected") return { state: "none" };
  const { facts, letter } = callFacts(kind, events), i = facts.insurer, outcome = events.findLast((e) => e.body.type === "outcome.told")?.body;
  if (outcome?.type === "outcome.told") return outcome.result === "refused" ? { state: "held", why: say("The insurer has given its answer. The next step is the Insurance Ombudsman.", "Insurer अपना जवाब दे चुका है। अगला कदम Insurance Ombudsman है।") } : { state: "over" };
  if (i.decision?.yes === true && (kind === "discharge" || letter)) return { state: "over" };
  if (!c.insurerName.trim()) return { state: "held", why: say("We do not know which insurer it is yet.", "अभी हमें नहीं पता कि insurer कौन है।") };
  let from: Date;
  if (kind === "rejected") {
    if (checkClaim(events).checks.some((x) => x.verdict === "insurer_right")) return { state: "held", why: say("The insurer looks right about this claim, so we do not write against it.", "इस claim में insurer सही लगता है, इसलिए हम उसके ख़िलाफ़ नहीं लिखते।") };
    if (!letter) return { state: "held", why: say("Send the review letter first. The time starts on the day you send it.", "पहले review letter भेजिए। समय उसी दिन से गिना जाएगा।") };
    from = new Date(letter.on);
  } else {
    const f = compare(facts, now);
    if (f.code === "waiting_for_paper") return { state: "held", why: say(`${f.headline} We do not write about a delay while a paper is missing.`, "Insurer किसी paper का इंतज़ार कर रहा है। जब तक कोई paper बाकी है, हम देरी के बारे में नहीं लिखते।") };
    if (f.code !== "late" && f.code !== "clock_running" && f.code !== "clock_unknown") return { state: "held", why: say("The insurer has not said that it has the discharge request. The time starts when it does.", "Insurer ने अभी नहीं बताया कि discharge request उसे मिल गई है। समय उसके मिलने से गिना जाएगा।") };
    from = delayOf(facts, now)?.startedAt ?? i.received!.saidAt;
  }
  const set = events.findLast((e) => e.body.type === "social.limit")?.body;
  const hours = set?.type === "social.limit" && LIMITS[kind].includes(set.hours) ? set.hours : LIMITS[kind][0]!, due = new Date(from.getTime() + hours * HOUR);
  return { state: now >= due ? "ready" : "counting", from, due, hours, drafts: write(kind, c, events, from, now) };
}

/** What the family saved, and what it has already posted. */
export function savedPosts(events: CaseEvent[]) {
  const out: Record<Network, { text: string | null; posted: { at: Date; text: string } | null }> = { x: { text: null, posted: null }, linkedin: { text: null, posted: null } };
  for (const { at, body: b } of events) {
    if (b.type === "social.saved") out[b.network].text = b.text;
    if (b.type === "social.posted") out[b.network].posted = { at, text: b.text };
  }
  return out;
}

/** Rounded down, so that the post never says more than what happened. */
const waited = (ms: number) => { const n = ms >= 2 * DAY ? Math.floor(ms / DAY) : ms >= HOUR ? Math.floor(ms / HOUR) : Math.floor(ms / 60_000), u = ms >= 2 * DAY ? "day" : ms >= HOUR ? "hour" : "minute"; return `${n} ${u}${n === 1 ? "" : "s"}`; };

function write(kind: "discharge" | "rejected", c: Names, events: CaseEvent[], from: Date, now: Date): Record<Network, string> {
  const { facts, letter } = callFacts(kind, events), i = facts.insurer, name = c.insurerName.trim(), ms = Math.max(0, now.getTime() - from.getTime());
  const calls = events.filter((e) => (!letter || e.id > letter.id) && e.body.type === "call.ended" && e.body.desk === "insurer" && e.body.outcome === "talked").length;
  const called = calls > 1 ? `called the insurer ${calls} times` : calls === 1 ? "called the insurer" : null;
  const broken = followUps(kind, events, now).findLast((f) => f.who === "insurer" && (f.topic === "decision_by" || f.topic === "review_by") && (f.state === "late" || f.state === "missed"));
  const by = broken && (broken.topic === "review_by" ? formatDate(broken.dueAt) : formatWhen(broken.dueAt, now).replace(/^Yesterday, (.*)$/, "$1 yesterday"));
  const quote = i.decision?.yes === false ? clean(i.decision.said, [c.patientName, i.owner?.text, i.senior?.text]) : null;
  const long = (...p: (string | null | false)[]) => p.filter(Boolean).join("\n\n");
  const did = [called && `We have ${called}.`, by && `We were told to expect an answer by ${by}. It did not come.`].filter(Boolean).join("\n");

  if (kind === "discharge") {
    const clock = delayOf(facts, now), late = !!clock?.late, about = clock?.estimated ? "about " : "";
    return {
      x: fit([
        `Our family member is ready to leave hospital, but ${name} has had the discharge request for ${about}${waited(ms)} and has not decided.`,
        late && "The rule is 3 hours.", by && `They said ${by}. That passed.`, called && `We have ${called}.`, "Please give us a yes or no.", "#HealthInsurance",
      ]),
      linkedin: long(
        "Our family member is ready to go home, and we are still waiting in the hospital.",
        `${name} received the discharge request at ${about}${formatTime(from)}. ${about ? "About" : "More than"} ${waited(ms)} later, there is no decision.${late ? ` An insurer has three hours to decide (${RULEBOOK.threeHours.from}).` : ""}`,
        did, quote && `The last answer we got: “${quote}”`,
        `${name}, please give us a clear yes or no. We can share the claim number in a private message.`, "#HealthInsurance #PatientRights",
      ),
    };
  }
  const on = formatDate(new Date(letter!.on));
  return {
    x: fit([`${name} refused our family's health claim. We sent our answer in writing on ${on}. ${waited(ms)} later, there is no decision.`, by && `They said ${by}. That passed.`, called && `Since then we have ${called}.`, "Please review the claim and reply in writing.", "#HealthInsurance"]),
    linkedin: long(
      `${name} refused our family's health claim. We do not agree, and we wrote back with our reasons and papers on ${on}.`, `${waited(ms)} later, there is no decision.`,
      did, quote && `The last answer we got: “${quote}”`,
      `${name}, please review the claim and reply in writing. We can share the claim number in a private message.`, "#HealthInsurance #PatientRights",
    ),
  };
}

/** Leaves out the least needed lines until the post fits on X. The first and the last two always stay. */
function fit(parts: (string | null | undefined | false)[]): string {
  const p = parts.filter((x): x is string => !!x);
  while (p.length > 3 && sizeOn("x", p.join(" ")) > MOST.x) p.splice(p.length - 3, 1);
  return p.join(" ");
}

/** X counts most letters as one, and Chinese letters and emoji as two. */
export const sizeOn = (n: Network, text: string) =>
  n === "linkedin" ? text.length : [...text].reduce((s, ch) => { const p = ch.codePointAt(0)!; return s + (p <= 4351 || (p >= 8192 && p <= 8205) || (p >= 8208 && p <= 8223) || (p >= 8242 && p <= 8247) ? 1 : 2); }, 0);

const words = (s?: string | null) => (s ?? "").toLowerCase().match(/[\p{L}\p{M}]{3,}/gu) ?? [];
/** Their own words, but only if they name no person and hold no long number. */
function clean(said: string, names: (string | null | undefined)[]): string | null {
  const t = said.trim(), has = new Set(words(t));
  return t.length > 160 || /\d{4,}/.test(t) || names.some((n) => words(n).some((w) => has.has(w))) ? null : t;
}

/** Private things that should not be in a public post. */
export function privateIn(text: string, c: { patientName: string; claimNumber: string | null }): string[] {
  const has = new Set(words(text)), flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return [
    words(c.patientName).some((w) => has.has(w)) && "the patient's name",
    !!c.claimNumber && flat(c.claimNumber).length > 4 && flat(text).includes(flat(c.claimNumber)) && "the claim number",
    /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/.test(text) && "a phone number",
  ].filter((x): x is string => !!x);
}
