import "server-only";
import { randomBytes } from "node:crypto";
import type { CaseEvent, Desk, Door } from "@/lib/case/events";
import { limitReached } from "@/lib/case/limits";
import { callFacts } from "@/lib/case/facts";
import { firmOf, GRACE, houndOf, mayCallAt, TONE, type Over } from "@/lib/case/hound";
import type { Kind } from "@/lib/case/kind";
import { followUps } from "@/lib/case/followups";
import { checkClaim } from "@/lib/claim/check";
import { askAgain, CONFIRM, IS_IT_RIGHT, nextStep, QUESTION, topicFor, WHICH, WHICH_IS_WRONG, type Rejected, type Step } from "@/lib/desk/script";
import { personFromWords } from "@/lib/desk/verify";
import { correction, detailInWords, readAnswer, saysWrong, type About, type AnswerInput } from "@/lib/desk/answer";
import { e164 } from "@/lib/phone";
import { addEvent, getCase, getEvents, toCall, type Call, type Case } from "./cases";
import { db, ensureSchema } from "./db";
import { allowedNumbers, env } from "./env";
import { callsLeftToday, giveBack, takeCall } from "./limits";
import { getTranscript, judgeCorrection, judgePerson, judgeReply, listAttempts, placeCall } from "./sarvam";

export class CallRefused extends Error {}
/** Today's calls are used up. */
export class LimitReached extends CallRefused {}
/** The phone no longer belongs to someone who agreed. */
export class MayNotRing extends CallRefused {}
const DESK_NAME = { hospital: "Hospital desk", insurer: "Insurer desk" } as const;

/** What to ask about a rejection. Null for a case that is stuck at discharge. */
function rejection(c: Case, events: CaseEvent[]): Rejected | null {
  if (c.kind !== "rejected") return null;
  const { checks } = checkClaim(events);
  return { askProof: checks.some((k) => k.kind === "not_declared" || k.kind === "ped_waiting"), papers: checks.flatMap((k) => k.papers.filter((p) => !p.fileId).map((p) => p.name)), sentOn: callFacts(c.kind, events).letter?.on ?? null };
}
/** What to ask now. In Hound mode the insurer gets the firm version. */
function ask(c: Case, events: CaseEvent[], desk: Desk) {
  const firm = desk === "insurer" ? firmOf(c.kind, events, new Date()) : null;
  return { firm, step: nextStep(desk, callFacts(c.kind, events).facts, rejection(c, events), firm) };
}
/** One line the agent reads before it starts, so it knows what the call is about. */
const SITUATION = {
  discharge: "The patient is ready to leave hospital but is waiting for the insurance approval.",
  rejected: "The insurance company has rejected the family's claim. The family wants to understand why and to ask for a review.",
  review: "The insurance company rejected the family's claim. The family has sent a letter asking for a review, and wants to know the result.",
};

/**
 * The phones we may ring for someone. Real desks are not called yet, so a person who signed in gets their own phone and plays the desk on it.
 * The two test phones are for the team, and for the people they belong to. Nobody else can make them ring.
 */
export function phonesFor(phone: string | null): { to: string; own: boolean }[] {
  const test = allowedNumbers(), own = phone && e164(phone);
  return !own || test.includes(own) ? test.map((to) => ({ to, own: to === own })) : [{ to: own, own: true }];
}
/** Checked again for every call, whoever asked for it: a test phone, or the phone of someone who can approve on this claim. */
const mayRing = async (caseId: string, to: string) =>
  allowedNumbers().includes(to) || (await db()`select 1 from members where case_id = ${caseId} and role = 'approve' and phone = ${to.replace(/^\+/, "")}`).length > 0;

/** `by` is the person who said yes. Null for the team and for follow-ups. */
export async function startCall(caseId: string, desk: Desk, phone: string, by: string | null): Promise<Call> {
  const c = await getCase(caseId);
  if (!c) throw new CallRefused("This case does not exist.");
  if (c.kind === "new" || c.kind === "stay") throw new CallRefused("Tell us first if the discharge is stuck or the claim was rejected.");
  if (c.kind === "rejected" && desk === "hospital") throw new CallRefused("For a rejected claim we phone the insurer.");
  if (!(await mayRing(caseId, phone))) throw new MayNotRing("We may not call this number.");
  const [busy] = await db()`select 1 from calls where phone = ${phone} and status <> 'ended'`;
  if (busy) throw new CallRefused("We are already on a call with this number.");

  const used = await takeCall(caseId, by);
  if (used) throw new LimitReached(limitReached(used));

  const token = randomBytes(24).toString("base64url");
  const [row] = await db()`
    insert into calls (case_id, desk, phone, token) values (${caseId}, ${desk}, ${phone}, ${token})
    on conflict do nothing returning *`;
  if (!row) { await giveBack(caseId, by); throw new CallRefused("We are already calling this desk."); }

  const events = await getEvents(caseId);
  // This call has begun, so what they said on the last one may be out of date.
  const { firm, step: first } = ask(c, [...events, { id: (events.at(-1)?.id ?? 0) + 0.5, caseId, at: new Date(), actor: "ClaimBuddy", door: "call", body: { type: "call.placed", callId: row.id, desk } }], desk);
  const about = c.kind === "rejected" ? (callFacts(c.kind, events).letter ? "review" : "rejected") : "discharge";
  try {
    const attempt = await placeCall(phone, {
      call_token: token, patient_name: c.patientName, first_question: first.ask, first_topic: topicFor(first),
      desk_name: desk === "hospital" ? `${c.hospitalName} insurance desk` : `${c.insurerName} claims desk`,
      claim_number: c.claimNumber ?? "not known", situation: SITUATION[about] + (firm ? TONE(firm) : ""),
    }, `${env("APP_BASE_URL")}/api/sarvam/call-ended?t=${token}`);
    await db()`update calls set attempt_id = ${attempt} where id = ${row.id}`;
  } catch (e) {
    await giveBack(caseId, by);
    await db()`update calls set status = 'ended', ended_at = now() where id = ${row.id}`;
    await addEvent(caseId, "ClaimBuddy", "system", { type: "call.ended", callId: row.id, desk, outcome: "failed", seconds: null });
    throw e;
  }
  await addEvent(caseId, "ClaimBuddy", "call", { type: "call.placed", callId: row.id, desk });
  return toCall(row);
}

const WAIT = "Say in a few words that you will wait. Then stay silent until they speak again. Do not repeat the question.";
/** Saves what the desk just said and tells the agent what to ask next. */
export async function recordAnswer(a: AnswerInput, about: About = null): Promise<{ topic: string; ask: string } | null> {
  await ensureSchema();
  const [row] = await db()`update calls set status = 'active' where token = ${a.call_token} and status <> 'ended' returning *`;
  if (!row) return null;
  const call = toCall(row);
  const now = new Date();
  const c = (await getCase(call.caseId))!;
  const next = async () => { return ask(c, await getEvents(call.caseId), call.desk).step; };
  const send = (step: Step) => ({ topic: topicFor(step), ask: step.ask });
  if (!a.topic) {
    const step = await next();
    if (step.topic || !step.bye) return send(step);
    if (!about) return { topic: "none", ask: `If they agreed with the details: ${step.bye} If not, ask what to correct.` };
    const [judged, detail] = await Promise.all([judgeReply(call.desk, IS_IT_RIGHT, a.said, c.kind === "rejected"), step.read ? judgeCorrection(call.desk, step.read.text, about === WHICH ? WHICH_IS_WRONG : IS_IT_RIGHT, a.said, step.read.details) : null]);
    const wrong = detail ?? (about === WHICH && step.read ? detailInWords(a.said, step.read.details.map((d) => d.topic)) : null);
    if (wrong) {
      const right = correction(a, wrong, now);
      if (!right) return askAgain(wrong);
      await addEvent(call.caseId, DESK_NAME[call.desk], "call", { ...right, callId: call.id, desk: call.desk });
      return send(await next());
    }
    if (judged?.kind === "checking") return { topic: about, ask: WAIT };
    if (about === WHICH) return send(step);
    return saysWrong(a, judged) ? { topic: WHICH, ask: `Ask only: ${WHICH_IS_WRONG}` } : { topic: "none", ask: step.bye };
  }
  const { firm } = ask(c, await getEvents(call.caseId), call.desk);
  const [judged, heard] = await Promise.all([judgeReply(call.desk, QUESTION[a.topic], a.said, c.kind === "rejected"), firm ? judgePerson(call.desk, QUESTION[a.topic], a.said) : null]);
  const answers = readAnswer(a, judged, now, firm ? (heard ?? personFromWords(a.said, a.detail)) : null);
  for (const x of answers) await addEvent(call.caseId, DESK_NAME[call.desk], "call", { ...x, callId: call.id, desk: call.desk });
  if (answers.length === 1 && answers[0]!.kind === "checking") return { topic: a.topic, ask: WAIT };
  return send(await next());
}

export type Placed = { desk: Desk; error: string | null; limited: boolean; /** It waits for the other call on the same phone. */ queued: boolean };
/** The family has said yes. Rings every desk at once, or one after the other when both are on one phone. Says which calls went out. */
export async function approveCalls(caseId: string, calls: { desk: Desk; to: string }[], door: Door, { followUp = false, by = null }: { followUp?: boolean; by?: string | null } = {}): Promise<Placed[]> {
  const left = await callsLeftToday(caseId, by);
  if (!left.left) return calls.map((c) => ({ desk: c.desk, error: limitReached(left), limited: true, queued: false }));
  await addEvent(caseId, "Family", door, { type: "calls.approved", desks: calls.map((c) => c.desk), ...(followUp ? { followUp } : {}) });
  const first = calls.filter((c, i) => calls.findIndex((x) => x.to === c.to) === i), later = calls.filter((c) => !first.includes(c));
  const settled = await Promise.allSettled(first.map((c) => startCall(caseId, c.desk, c.to, by)));
  const out = settled.map((r, i): Placed => {
    if (r.status === "fulfilled") return { desk: first[i]!.desk, error: null, limited: false, queued: false };
    if (!(r.reason instanceof CallRefused)) console.error("call failed:", r.reason?.message);
    return { desk: first[i]!.desk, error: r.reason instanceof CallRefused ? r.reason.message : "the call could not be placed. Try again.", limited: r.reason instanceof LimitReached, queued: false };
  });
  for (const c of later) {
    const before = out[first.findIndex((x) => x.to === c.to)]!;
    if (before.error) { out.push({ ...before, desk: c.desk }); continue; }
    await db()`insert into call_queue (case_id, desk, phone, by_phone) values (${caseId}, ${c.desk}, ${c.to}, ${by}) on conflict (case_id, desk) do update set created_at = now()`;
    await changed(caseId);
    out.push({ desk: c.desk, error: null, limited: false, queued: true });
  }
  return out;
}
const changed = (caseId: string) => db()`select pg_notify('case_events', ${caseId})`;

/** Time to put the phone down before it rings again. */
const PAUSE = "12 seconds";
/** Places the second call once the first is over. If nobody picked up the first, the phone is left alone. */
export async function nextCalls() {
  await ensureSchema();
  const ready = await db()`
    delete from call_queue q where created_at < now() - interval '30 minutes' or not exists (select 1 from calls where phone = q.phone and (status <> 'ended' or ended_at > now() - ${PAUSE}::interval))
    returning case_id, desk, phone, by_phone, created_at < now() - interval '30 minutes' as old`;
  for (const q of ready) {
    const last = (await getEvents(q.case_id)).findLast((e) => e.body.type === "call.ended")?.body;
    if (q.old || last?.type !== "call.ended" || last.outcome !== "talked") { await changed(q.case_id); continue; }
    await startCall(q.case_id, q.desk, q.phone, q.by_phone).catch(async (e) => { console.error("second call failed:", e.message); await changed(q.case_id); });
  }
}

/** Sarvam's agent tells us the moment a call ends. Its records take a minute longer. */
export async function callEnded(token: string) {
  await ensureSchema();
  const [row] = await db()`
    update calls set status = 'ended', ended_at = now() where token = ${token} and status = 'active' returning *`;
  if (!row) return; // Nobody answered a question: wait for the record, which knows about voicemail.
  const call = toCall(row);
  await addEvent(call.caseId, "ClaimBuddy", "call", {
    type: "call.ended", callId: call.id, desk: call.desk, outcome: "talked", seconds: null,
  });
}

/** Asks Sarvam how open calls ended. Its records arrive a minute or more after a call. */
export async function settleCalls() {
  await ensureSchema();
  // A call the agent reported as ended still needs its record, for the recording and the transcript.
  const open = (await db()`select * from calls where attempt_id is not null and (status <> 'ended' or (interaction_id is null and ended_at > now() - interval '15 minutes')) order by placed_at`).map(toCall);
  if (!open.length) return;
  const attempts = await listAttempts(new Date(open[0]!.placedAt.getTime() - 3_600_000));
  for (const call of open) {
    const a = attempts.find((x) => x.attempt_id === call.attemptId);
    const old = Date.now() - call.placedAt.getTime() > 65 * 60_000; // calls stop at 60 minutes
    if (!a && !old) continue;
    if (a?.interaction_id) await db()`update calls set interaction_id = ${a.interaction_id}, seconds = ${Math.round(a.duration_in_seconds ?? 0)} where id = ${call.id}`.then(() => db()`select pg_notify('case_events', ${call.caseId})`);
    const connected = a?.connectivity_status === "connected";
    const voicemail = connected && a?.ended_by === "VOICEMAIL";
    const talked = connected && !voicemail;
    const [won] = await db()`
      update calls set status = 'ended', ended_at = now()
      where id = ${call.id} and status <> 'ended' returning id`;
    if (won)
      await addEvent(call.caseId, "ClaimBuddy", "call", {
        type: "call.ended", callId: call.id, desk: call.desk, seconds: talked ? Math.round(a?.duration_in_seconds ?? 0) : null,
        outcome: talked ? "talked" : voicemail ? "voicemail" : a?.connectivity_status === "no_answer" ? "no_answer" : "failed",
      });
  }
}

export type Line = { who: "agent" | "desk"; text: string };
/** Fetched from Sarvam the first time someone opens it, then kept. Null while Sarvam is still preparing it. */
export async function transcriptOf(callId: string): Promise<Line[] | null> {
  const [r] = await db()`select transcript, interaction_id from calls where id = ${callId}`;
  if (r?.transcript) return r.transcript;
  if (!r?.interaction_id) return null;
  const lines = await getTranscript(r.interaction_id);
  if (lines?.length) await db()`update calls set transcript = ${JSON.stringify(lines)}::text::jsonb where id = ${callId}`;
  return lines;
}

const MAX_CHASES = 3;

/**
 * Looks for promises whose time has passed. If the family agreed in advance, we phone that desk again.
 * If not, the family is told and gets a button. Each missed promise is handled once.
 */
export async function chase(now = new Date()) {
  await ensureSchema();
  const due = await db()`
    select distinct c.id, c.kind from cases c join events e on e.case_id = c.id
    where not c.sample and e.body->>'type' = 'call.answer' and e.body->>'topic' in ('send_by', 'decision_by', 'callback')
      and e.body->>'at' is not null and (e.body->>'at')::timestamptz between now() - interval '12 hours' and now()
      and not exists (select 1 from calls where case_id = c.id and status <> 'ended') and not exists (select 1 from call_queue where case_id = c.id)`;
  for (const { id, kind } of due) {
    const events = await getEvents(id);
    const handled = events.filter((e) => e.body.type === "promise.missed");
    const late = followUps(kind, events, now).find((f) => f.state === "late" && f.topic && f.who !== "family" && now.getTime() > f.dueAt.getTime() + GRACE
      && !handled.some((e) => e.body.type === "promise.missed" && e.body.topic === f.topic && e.body.dueAt === f.dueAt.toISOString()));
    if (!late || late.who === "family" || !mayCallAt(now)) continue;
    const approved = events.findLast((e) => e.body.type === "calls.approved")?.body;
    // In Hound mode the insurer is phoned anyway.
    if (late.who === "insurer" && houndOf(kind, events, now).on) { await addEvent(id, "ClaimBuddy", "system", { type: "promise.missed", desk: late.who, topic: late.topic!, dueAt: late.dueAt.toISOString() }); continue; }
    const again = approved?.type === "calls.approved" && approved.followUp && handled.length < MAX_CHASES;
    await addEvent(id, "ClaimBuddy", "system", { type: "promise.missed", desk: late.who, topic: late.topic!, dueAt: late.dueAt.toISOString() });
    const [last] = await db()`select phone from calls where case_id = ${id} and desk = ${late.who} order by placed_at desc limit 1`;
    if (again && last) await startCall(id, late.who, last.phone, null).catch((e) => console.error("follow-up call failed:", e.message));
  }
}

/** Why Hound mode cannot start on this claim yet. Null when it can. */
export function houndNeeds(c: Pick<Case, "kind" | "insurerName">, events: CaseEvent[]): "problem" | "letter" | "insurer" | null {
  if (c.kind !== "discharge" && c.kind !== "rejected") return "problem";
  if (c.kind === "rejected" && !events.some((e) => e.body.type === "paper.read" && e.body.paper.kind === "rejection_letter")) return "letter";
  return c.insurerName ? null : "insurer";
}
/** The family's yes to call after call, or their stop. A stop also takes a waiting insurer call out of the queue. */
export async function setHound(caseId: string, on: { to: string } | null, door: Door) {
  if (on) {
    if (!(await mayRing(caseId, on.to))) throw new MayNotRing("We may not call this number.");
    await db()`update cases set hound_phone = ${on.to} where id = ${caseId}`;
    await addEvent(caseId, "Family", door, { type: "hound.on" });
    void hunt(new Date(), caseId).catch((e) => console.error("hound failed:", e.message));
    return;
  }
  const [was] = await db()`update cases c set hound_phone = null from (select id, hound_phone from cases where id = ${caseId} for update) o where c.id = o.id and o.hound_phone is not null returning c.id`;
  if (was) await addEvent(caseId, "Family", door, { type: "hound.off", why: "family" });
}

/** Phones the insurer for every claim in Hound mode whose next call is due, and stops when there is a result. */
export async function hunt(now = new Date(), only: string | null = null) {
  await ensureSchema();
  const rows = await db()`
    select id, kind, hound_phone from cases c where hound_phone is not null and not sample and (${only}::uuid is null or id = ${only}::uuid)
      and not exists (select 1 from calls where case_id = c.id and desk = 'insurer' and status <> 'ended') and not exists (select 1 from call_queue where case_id = c.id and desk = 'insurer')`;
  const stop = async (id: string, why: Over | "phone") => {
    const [mine] = await db()`update cases set hound_phone = null where id = ${id} and hound_phone is not null returning id`;
    if (mine) await addEvent(id, "ClaimBuddy", "system", { type: "hound.off", why });
  };
  for (const { id, kind, hound_phone: to } of rows as unknown as { id: string; kind: Kind; hound_phone: string }[]) {
    const h = houndOf(kind, await getEvents(id), now, (await callsLeftToday(id, null)).left);
    if (h.over) { await stop(id, h.over); continue; }
    if (!h.on || !h.next || h.next > now) continue;
    // A phone that is busy or a limit just reached is tried again on the next round.
    await startCall(id, "insurer", to, null).catch((e) => (e instanceof MayNotRing ? stop(id, "phone") : e instanceof CallRefused ? undefined : console.error("hound call failed:", e.message)));
  }
}
