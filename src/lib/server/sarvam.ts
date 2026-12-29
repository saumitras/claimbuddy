import "server-only";
import { z } from "zod";
import { ReplyKind, type Desk, type Topic } from "@/lib/case/events";
import { WHICH_IS_WRONG } from "@/lib/desk/script";
import type { Judgement, Person } from "@/lib/desk/verify";
import { env } from "./env";

/** Tests put a stand-in here, so no phone rings. */
const APPS = process.env.SARVAM_APPS_BASE || "https://apps.sarvam.ai/api";

async function voice(method: "GET" | "POST", url: string, body?: unknown) {
  const r = await fetch(url, {
    method, cache: "no-store", signal: AbortSignal.timeout(20_000),
    headers: { "X-API-Key": env("SARVAM_VOICE_API_KEY"), "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`Sarvam Voice Agents answered ${r.status}`);
  return r.json();
}

/** Rings one number now and returns Sarvam's id for the attempt. */
export async function placeCall(to: string, variables: Record<string, string>, webhookUrl: string): Promise<string> {
  const url = `${APPS}/outbounds/v1/orgs/${env("SARVAM_ORG_ID")}/workspaces/${env("SARVAM_WORKSPACE_ID")}/outbounds`;
  const out = await voice("POST", url, {
    app_config: {
      app_id: env("SARVAM_DESK_APP_ID"), app_version: Number(env("SARVAM_DESK_APP_VERSION")),
      connection_config: { connection_id: env("SARVAM_CONNECTION_ID"), agent_phone_number: env("SARVAM_FROM_NUMBER") },
      agent_variables: variables,
    },
    user_config: { user_phone_number: to },
    webhook_config: { url: webhookUrl },
  });
  return z.object({ attempt_id: z.string() }).parse(out).attempt_id;
}

const Attempt = z.object({
  attempt_id: z.string().nullish(), interaction_id: z.string().nullish(),
  connectivity_status: z.string().nullish(), duration_in_seconds: z.number().nullish(), ended_by: z.string().nullish(),
});
export type Attempt = z.infer<typeof Attempt>;

export async function listAttempts(since: Date): Promise<Attempt[]> {
  const iso = (d: Date) => d.toISOString().replace(/\.\d+Z$/, "Z");
  const base = `${APPS}/analytics/v1/${env("SARVAM_ORG_ID")}/${env("SARVAM_WORKSPACE_ID")}/${env("SARVAM_DESK_APP_ID")}`;
  const range = { start_datetime: iso(since), end_datetime: iso(new Date(Date.now() + 3_600_000)) }, all: Attempt[] = [];
  // Newest first, 100 at a time. With many people on calls, one page is not enough.
  for (let offset = 0; offset < 3_000; offset += 100) {
    const { items } = z.object({ items: z.array(Attempt) }).parse(await voice("GET", `${base}/attempts?${new URLSearchParams({ ...range, limit: "100", offset: String(offset) })}`));
    all.push(...items);
    if (items.length < 100) break;
  }
  return all;
}

const analytics = () => `${APPS}/analytics/v1/${env("SARVAM_ORG_ID")}/${env("SARVAM_WORKSPACE_ID")}/${env("SARVAM_DESK_APP_ID")}`;
/** What was said on a call, line by line. Null if Sarvam does not have it yet. */
export async function getTranscript(interactionId: string): Promise<{ who: "agent" | "desk"; text: string }[] | null> {
  const out = await voice("GET", `${analytics()}/transcripts/${encodeURIComponent(interactionId)}`).catch(() => null);
  const t = z.object({ messages: z.array(z.object({ role: z.string(), content: z.string().nullish() })) }).safeParse(out);
  return t.success ? t.data.messages.filter((m) => m.content?.trim() && (m.role === "user" || m.role === "assistant")).map((m) => ({ who: m.role === "user" ? "desk" : "agent", text: m.content!.trim() })) : null;
}
/** The recording stays with Sarvam. We only pass it through to people who may see the case. */
export const getRecording = (interactionId: string) =>
  fetch(`${analytics()}/recordings/${encodeURIComponent(interactionId)}`, { headers: { "X-API-Key": env("SARVAM_VOICE_API_KEY") }, cache: "no-store", signal: AbortSignal.timeout(60_000) });

const CRITERIA: Record<ReplyKind, string> = {
  answered: "The desk stated the fact that was asked for, such as sent, received, a time, a reference number, a policy clause, why the claim was rejected, a medical record, or where to write.",
  gave_time: "The desk promised to do something by a specific time or date.",
  asked_for_paper: "The desk said a document or piece of information is still needed.",
  blamed_other: "The desk said the delay is the fault or job of the other side.",
  checking: "The desk asked the caller to wait on the line, or said they are looking it up right now.",
  dodged: "The desk gave no fact, no time and no request, only a vague or evasive reply, or asked to call later.",
  refused: "The desk said it will not or cannot give this information on the phone or to the caller, for example because of privacy or company rules. Explaining why a claim was rejected is not this.",
};

const YES_NO = {
  yes: "The reply says the answer to the question is yes.",
  no: "The reply says the answer to the question is no, or not yet.",
  not_said: "The reply does not answer the question. The person is busy, asks to call later, asks something back, asks to hold, cannot check, or refuses.",
};
const SENDER = {
  family: "The patient, the family or the caller has to give or send it. The caller speaks for the family, so 'you have to send it' means the family.",
  hospital: "The hospital, its doctors or its billing team has to prepare or send it.",
  insurer: "The insurance company or TPA has to do it.",
  not_said: "The reply does not say who has to send or do it.",
};
/** Who the reply points to, for Hound mode. "Talk to our manager" is a lead, and "I am handling it" is not yet a name. */
const POINTS_TO = {
  senior: "The reply tells the caller to talk to someone else at the company, or says someone else decides, such as a manager, a senior, a supervisor, a doctor or another department.",
  self: "The speaker says that they themselves are handling it, deciding it or responsible for it.",
  nobody: "The reply does not say who is handling it, who decides or whom to talk to.",
};
const NAME = {
  given: "The reply contains the personal name of a human being, such as Kavita, Mr Rao or Deshpande ji.",
  not_given: "The reply contains no personal name. Words such as manager, senior, sir, madam, I, he, our team or a department are not a personal name.",
};
/** At 0.7 and above every answer was right on our 20 test replies (scripts/who_sends_test.py). */
const SURE_OF_SENDER = 0.7;
const SURE_OF_PERSON = 0.5, SURE_OF_DETAIL = 0.5;
const Choice = <T extends z.ZodType>(choice: T) => z.object({ choice, confidence: z.number() });

const prism = (state: string, questions: Record<string, { type: "choice"; instructions: string; criteria: Record<string, string> }>) =>
  fetch("https://api.sarvam.ai/v2/systemone", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(1_500),
    headers: { "api-subscription-key": env("SARVAM_API_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({ model: "sarvam-prism", state, questions }),
  });
const asking = (desk: Desk, question: string, said: string, rejected: boolean) =>
  `A caller for the patient's family is talking to ${desk === "hospital" ? "the hospital insurance desk" : "the insurance company claims desk"}${rejected ? " about a claim that the company has already rejected. The caller asks why" : ""}.\nQuestion: ${question}\nReply: ${said}`;

/**
 * A second opinion on each reply, separate from the voice model that took the call.
 * Prism says what kind of reply it was and whether it really was a yes or a no.
 * Returns null if Prism cannot be reached.
 */
export async function judgeReply(desk: Desk, question: string, said: string, rejected = false): Promise<Judgement | null> {
  try {
    const r = await prism(asking(desk, question, said, rejected), {
      kind: { type: "choice", instructions: "What did the desk's reply do?", criteria: CRITERIA },
      answer: { type: "choice", instructions: "What is the answer to the question, going only by the reply?", criteria: YES_NO },
      from: { type: "choice", instructions: "Going only by the reply, who has to send or do what is missing?", criteria: SENDER },
    });
    if (!r.ok) { console.error(`Prism refused a check: ${r.status}`); return null; }
    const { kind, answer, from } = z.object({ answers: z.object({ kind: Choice(ReplyKind), answer: Choice(z.enum(["yes", "no", "not_said"])), from: Choice(z.enum(["family", "hospital", "insurer", "not_said"])) }) }).parse(await r.json()).answers;
    return { kind: kind.confidence >= 0.5 ? kind.choice : null, answer: answer.choice, confidence: answer.confidence, from: from.choice !== "not_said" && from.confidence >= SURE_OF_SENDER ? from.choice : null };
  } catch (e) {
    console.error(`Prism did not answer: ${(e as Error).name}`);
    return null;
  }
}

/** Which of the details we read back does the reply correct? Null if none, or if Prism is not sure. */
export async function judgeCorrection(desk: Desk, readBack: string, question: string, said: string, details: { topic: Topic; detail: string }[]): Promise<Topic | null> {
  if (!details.length) return null;
  // Asked which one, a single word like "naam" is a full answer.
  const which = question === WHICH_IS_WRONG;
  try {
    const r = await prism(asking(desk, `${readBack} ${question}`, said, false), {
      wrong: { type: "choice", instructions: which ? "The caller asked which detail is wrong. Which detail does the reply name or talk about?" : "Which detail does the reply say is wrong, or give a different version of?", criteria: { ...Object.fromEntries(details.map((d) => [d.topic, `The ${d.detail}.`])), none: which ? "None. The reply says that everything is right after all, or names no detail." : "None. The reply agrees, says goodbye, or does not say which detail is wrong." } },
    });
    if (!r.ok) { console.error(`Prism refused a check: ${r.status}`); return null; }
    const { wrong } = z.object({ answers: z.object({ wrong: Choice(z.string()) }) }).parse(await r.json()).answers;
    return wrong.confidence >= SURE_OF_DETAIL ? (details.find((d) => d.topic === wrong.choice)?.topic ?? null) : null;
  } catch (e) {
    console.error(`Prism did not answer: ${(e as Error).name}`);
    return null;
  }
}

/**
 * Hound mode also needs to know who has the claim. This is a request of its own,
 * so that ordinary calls are checked exactly as before.
 */
export async function judgePerson(desk: Desk, question: string, said: string): Promise<Person | null> {
  try {
    const r = await prism(asking(desk, question, said, false), {
      points: { type: "choice", instructions: "Going only by the reply, who is handling or deciding this, or whom should the caller talk to?", criteria: POINTS_TO },
      name: { type: "choice", instructions: "Does the reply give a person's name?", criteria: NAME },
    });
    if (!r.ok) { console.error(`Prism refused a check: ${r.status}`); return null; }
    const { points, name } = z.object({ answers: z.object({ points: Choice(z.enum(["senior", "self", "nobody"])), name: Choice(z.enum(["given", "not_given"])) }) }).parse(await r.json()).answers;
    return { points: points.choice !== "nobody" && points.confidence >= SURE_OF_PERSON ? points.choice : null, named: name.choice === "given" };
  } catch (e) {
    console.error(`Prism did not answer: ${(e as Error).name}`);
    return null;
  }
}
