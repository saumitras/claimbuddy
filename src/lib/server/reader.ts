import "server-only";
import type { Problem } from "@/lib/case/kind";
import { z } from "zod";
import { splitWav } from "@/lib/chat/wav";
import { splitOgg } from "@/lib/chat/ogg";
import { hideAadhaar, PAPER_SCHEMA, readExtracted, tidyName, type Paper } from "@/lib/chat/papers";
import type { Want } from "@/lib/chat/reply";
import type { Say } from "@/lib/chat/say";
import { candidates, canBe, type Clause, type PolicyRule, type ReasonKind, type Rule } from "@/lib/claim/policy";
import VOICES from "@/lib/voices.json";
import { env } from "./env";

const API = "https://api.sarvam.ai";
const key = () => ({ "api-subscription-key": env("SARVAM_API_KEY") });

async function call(path: string, body: FormData | object, ms = 20_000): Promise<unknown> {
  const form = body instanceof FormData;
  const r = await fetch(`${API}${path}`, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(ms),
    headers: { ...key(), ...(form ? {} : { "Content-Type": "application/json" }) },
    body: form ? body : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Sarvam ${path} answered ${r.status}`);
  return r.json();
}

/** Voice to text, in the language spoken, with English words left in English letters. */
export async function transcribe(audio: Uint8Array, mime: string): Promise<{ text: string; language: string | null }> {
  const pieces = mime === "audio/ogg" ? splitOgg(audio) : (splitWav(audio) ?? [audio]);
  const out = await Promise.all(pieces.slice(0, 12).map(async (p) => {
    const f = new FormData();
    f.set("model", "saaras:v4"); f.set("mode", "codemix"); f.set("language_code", "unknown");
    f.set("file", new Blob([new Uint8Array(p)], { type: mime }), mime === "audio/ogg" ? "note.ogg" : "note");
    return z.object({ transcript: z.string(), language_code: z.string().nullish() }).parse(await call("/speech-to-text", f, 40_000));
  }));
  return { text: hideAadhaar(out.map((x) => x.transcript.trim()).filter(Boolean).join(" ")), language: out.find((x) => x.language_code)?.language_code ?? null };
}

export const READABLE: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };

/** Reads a photo or PDF with Sarvam Document AI. Usually takes about five seconds. */
export async function readPaper(data: Uint8Array, mime: string): Promise<Paper> {
  const f = new FormData();
  f.set("schema", JSON.stringify(PAPER_SCHEMA)); f.set("language", "en-IN"); f.set("output_format", "json");
  f.set("file", new Blob([new Uint8Array(data)], { type: mime }), `paper.${READABLE[mime]}`);
  const out = await docJob("extract", f);
  return out ? readExtracted(out) : { kind: "unreadable", fields: {}, unsure: [], reasons: [] };
}

/** Starts a Document AI job and waits for its result. Null means it could not read the file. */
async function docJob(kind: "extract" | "parse", f: FormData): Promise<unknown | null> {
  const { job_id } = z.object({ job_id: z.string() }).parse(await call(`/doc-ai/v1/job/${kind}`, f, 60_000));
  const get = async (what: string) => {
    const r = await fetch(`${API}/doc-ai/v1/job/${job_id}/${what}`, { headers: key(), cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`Sarvam Document AI answered ${r.status}`);
    return r.json();
  };
  for (const end = Date.now() + 90_000; Date.now() < end; await new Promise((ok) => setTimeout(ok, 800))) {
    const { status } = z.object({ status: z.string() }).parse(await get("status"));
    if (status === "completed" || status === "partially_completed") return get("results");
    if (status === "failed" || status === "rejected") return null;
  }
  throw new Error("Sarvam Document AI took too long");
}

const Parsed = z.object({ documents: z.array(z.object({ pages: z.array(z.object({ page_num: z.number(), blocks: z.array(z.object({ text: z.string().nullish(), layout_tag: z.string().nullish(), reading_order: z.number().nullish() }).loose()).nullish() }).loose()).nullish() }).loose()) }).loose();
const PAGES_PER_JOB = 20;
export const MAX_POLICY_PAGES = 80;

/** The full text of a policy, page by page. Sarvam takes 20 pages at a time, so longer files are sent in parts. */
export async function readPages(data: Uint8Array, mime: string): Promise<{ page: number; text: string }[]> {
  let parts: { from: number; data: Uint8Array }[] = [{ from: 0, data }];
  if (mime === "application/pdf") {
    const { PDFDocument } = await import("pdf-lib");
    // Some insurers lock their PDFs. Then we send it whole and take what comes back.
    const pdf = await PDFDocument.load(data).catch(() => null);
    const n = Math.min(pdf?.getPageCount() ?? 0, MAX_POLICY_PAGES);
    if (pdf && n > PAGES_PER_JOB)
      parts = await Promise.all(Array.from({ length: Math.ceil(n / PAGES_PER_JOB) }, async (_, i) => {
        const from = i * PAGES_PER_JOB, part = await PDFDocument.create();
        for (const p of await part.copyPages(pdf, Array.from({ length: Math.min(PAGES_PER_JOB, n - from) }, (_, k) => from + k))) part.addPage(p);
        return { from, data: await part.save() };
      }));
  }
  const read = await Promise.all(parts.map(async ({ from, data }) => {
    const f = new FormData();
    f.set("language", "en-IN"); f.set("output_format", "json");
    if (mime === "application/pdf") f.set("digital_text", "true");
    f.set("file", new Blob([new Uint8Array(data)], { type: mime }), `policy.${READABLE[mime]}`);
    const out = await docJob("parse", f);
    return !out ? [] : Parsed.parse(out).documents.flatMap((d) => d.pages ?? []).map((p) => ({
      page: from + p.page_num,
      text: (p.blocks ?? []).filter((b) => b.text && !/^(header|footer|page)/.test(b.layout_tag ?? "")).sort((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0))
        .map((b) => (/<t[dr]/i.test(b.text!) ? b.text! : b.text!.replace(/\s*\n\s*/g, " "))).join("\n"),
    }));
  }));
  return read.flat().sort((a, b) => a.page - b.page);
}

const REASON: Record<ReasonKind, string> = {
  not_declared: "The illness was hidden, not disclosed or not declared, or wrong information was given when the policy was bought.",
  ped_waiting: "The illness existed before the policy, or is a pre-existing disease, and its waiting period is not over. Nothing is said about hiding it.",
  specific_waiting: "This named illness or operation has its own waiting period, such as one or two years, or is claimed in the first or second policy year.",
  papers_missing: "Papers, reports, records or a query reply were not submitted.",
  room_rent: "The room rent, room category or room limit was exceeded.",
  other: "Anything else, such as treatment not covered, stay not needed, late notice or suspected fraud.",
};
const ABOUT: Record<Rule | "other", string> = {
  ped_waiting: "Sets how long the insured must be covered before pre-existing diseases are paid for.",
  specific_waiting: "Sets a waiting period, such as one or two years, for a list of named illnesses or operations.",
  moratorium: "Says that after some years of cover the insurer can no longer question or contest the policy or a claim, except for fraud.",
  room_rent: "Sets the most the policy pays for hospital room rent for a day.",
  claim_papers: "Lists the documents that must be sent with a claim.",
  other: "None of these. This includes definitions of a term, and the waiting period for the first 30 days.",
};
async function prism<T extends string>(state: string, instructions: string, criteria: Record<T, string>): Promise<{ choice: T; confidence: number }> {
  const r = await call("/v2/systemone", { model: "sarvam-prism", state, questions: { q: { type: "choice", instructions, criteria } } }, 8_000);
  return z.object({ answers: z.object({ q: Choice(z.enum(Object.keys(criteria) as [T, ...T[]])) }) }).parse(r).answers.q as { choice: T; confidence: number };
}

/** What a rejection reason is about. Below 0.6 it counts as something we cannot check. */
export async function reasonKind(words: string): Promise<ReasonKind> {
  const { choice, confidence } = await prism(`A health insurer refused a claim. One of its reasons: ${words}`, "What is this reason about?", REASON);
  return confidence >= 0.6 ? choice : "other";
}

const PAPER_LIST = `A health insurer says some documents are missing. List the documents it names. Copy each name exactly as it is written in the sentence. Example: "The X-ray report and doctor's certificate have not been received." gives {"papers": ["X-ray report", "doctor's certificate"]}. Never add a document that is not named. Reply with one JSON object on a single line.`;
/** The papers a reason says are missing. A name that is not in the letter is dropped. */
export async function papersNamed(words: string): Promise<string[]> {
  const raw = await chat(PAPER_LIST, words, true).then((x) => z.object({ papers: z.array(z.string()) }).parse(JSON.parse(x)).papers).catch(() => []);
  const flat = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return [...new Set(raw.map((x) => x.trim()).filter((x) => x.length > 2 && flat(words).includes(flat(x))))].slice(0, 8);
}

/** Sorts a policy's clauses. For each rule we keep the clause the model is surest about. */
export async function sortClauses(clauses: Clause[]): Promise<PolicyRule[]> {
  const best = new Map<Rule, { sure: number; clause: Clause }>();
  await Promise.all(candidates(clauses).map(async (clause) => {
    const { choice, confidence } = await prism(`A clause from a health insurance policy.\n${clause.title}\n${clause.text.slice(0, 1500)}`, "What does this clause do?", ABOUT).catch(() => ({ choice: "other" as const, confidence: 0 }));
    if (choice === "other" || confidence < 0.6 || !canBe(choice, clause)) return;
    if (confidence > (best.get(choice)?.sure ?? 0)) best.set(choice, { sure: confidence, clause });
  }));
  return [...best].map(([rule, { clause }]) => ({ rule, clause }));
}

/** Which points a spoken answer made. A point counts only when the model is clearly sure. */
export const pointsMade = (question: string, said: string, tests: string[]): Promise<boolean[]> =>
  Promise.all(tests.map(async (t) => {
    const { choice, confidence } = await prism(`Question from the insurer: ${question}\nThe family's answer: ${said}`, `Is this true of the family's answer? ${t}`, { yes: "Yes, the answer says this in some words, in any language.", no: "No, the answer does not say this." });
    return choice === "yes" && confidence >= 0.6;
  }));

/** Is this illness in the clause's own list? */
export async function isListed(illness: string, clause: string): Promise<"yes" | "no" | null> {
  const { choice, confidence } = await prism(`Clause: ${clause.slice(0, 3000)}\n\nThe patient was treated for: ${illness}`, "Is the patient's illness or operation one of those the clause lists?", { yes: "It is in the list, under this or another name for the same thing.", no: "It is not in the list." });
  return confidence >= 0.7 ? choice : null;
}

const WANT: Record<Want, string> = {
  tell: "They describe a problem, give a detail such as a name or number, or ask what to do about their problem.",
  status: "They ask for news about their claim, the approval or our calls.",
  approve_calls: "They clearly tell us to go ahead and phone the hospital or the insurer.",
  decline: "They tell us not to phone, or to wait.",
  delete_papers: "They ask us to delete or remove their papers, photos, messages or data.",
  small_talk: "Only a greeting, thanks or an acknowledgement, with nothing to act on.",
};
const PROBLEM = {
  in_hospital: "The patient is going to be admitted, or is in hospital for treatment, and nothing is wrong with the insurance. Or they want to keep the papers of a hospital stay ready.",
  stuck_at_discharge: "The patient is still in hospital or ready to leave, and is waiting for the insurance approval.",
  claim_rejected: "The insurer has refused, rejected or cut the claim.",
  not_said: "The message does not say what the problem is.",
};
const Choice = <T extends z.ZodType>(choice: T) => z.object({ choice, confidence: z.number() });
const context = (lastSaid: string, text: string) => `We are ClaimBuddy, a helper for health insurance claims.\n${lastSaid ? `Our last message: ${lastSaid}\n` : ""}Their message: ${text}`;

/** What they want. Below 0.6 it is treated as plain information, so a guess never starts a call or deletes anything. */
export async function understand(lastSaid: string, text: string): Promise<{ want: Want; problem: Problem | null; sure: number }> {
  try {
    const { want, problem } = z.object({ answers: z.object({ want: Choice(z.enum(["tell", "status", "approve_calls", "decline", "delete_papers", "small_talk"])), problem: Choice(z.enum(["in_hospital", "stuck_at_discharge", "claim_rejected", "not_said"])) }) })
      .parse(await call("/v2/systemone", {
        model: "sarvam-prism", state: context(lastSaid, text),
        questions: { want: { type: "choice", instructions: "What does their message do?", criteria: WANT }, problem: { type: "choice", instructions: "Which problem does their message describe?", criteria: PROBLEM } },
      }, 6_000)).answers;
    const w = want.confidence >= 0.6 ? want.choice : "tell";
    return { want: w, sure: want.confidence, problem: w !== "tell" || problem.confidence < 0.8 || problem.choice === "not_said" ? null : { in_hospital: "stay", stuck_at_discharge: "discharge", claim_rejected: "rejected" }[problem.choice] as Problem };
  } catch (e) {
    console.error("understand failed:", (e as Error).message);
    return { want: "tell", problem: null, sure: 0 };
  }
}

async function chat(system: string, user: string, json = false): Promise<string> {
  const r = await call("/v2/chat/completions", {
    model: "sarvam-105b", reasoning_effort: "none", temperature: 0, max_tokens: json ? 300 : 2000,
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    ...(json ? { response_format: { type: "json_object" } } : {}),
  }, 25_000);
  return z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) }).parse(r).choices[0]!.message.content.trim();
}

export type Names = Partial<Record<"patientName" | "hospitalName" | "insurerName" | "claimNumber", string>>;
const KEYS = { patient_name: "patientName", hospital_name: "hospitalName", insurer_name: "insurerName", claim_number: "claimNumber" } as const;
const COPY = `You copy names out of a WhatsApp message from a family in India about a health insurance claim. Use null for anything the message does not name. "Papa", "mummy", "wife" are not names. Never guess. An insurer is an insurance company, not a hospital. Use our last message only to know what a short reply refers to. Reply with one JSON object on a single line with the keys ${Object.keys(KEYS).join(", ")}.`;

/** Names they said, in English letters. */
export async function namesIn(lastSaid: string, text: string): Promise<Names> {
  for (let i = 0; i < 2; i++) {
    let raw: Record<string, unknown>;
    try { raw = JSON.parse(await chat(COPY, context(lastSaid, text), true)); } catch { continue; }
    const out: Names = {};
    for (const [k, name] of Object.entries(KEYS)) {
      let v = raw?.[k];
      if (typeof v !== "string" || v.trim().length < 2 || /^(null|none|unknown|not)\b/i.test(v.trim())) continue;
      v = v.trim().slice(0, 120);
      // A number must be in their own message, digit for digit.
      if (name === "claimNumber" && !text.replace(/\W/g, "").toLowerCase().includes((v as string).replace(/\W/g, "").toLowerCase())) continue;
      // Our own last message is only context. A name found there and not in theirs is not news.
      const has = (s: string) => s.toLowerCase().includes((v as string).toLowerCase());
      if (has(lastSaid) && !has(text) && !/[^\u0000-\u024f]/.test(text)) continue;
      if (/[^\u0000-\u024f]/.test(v as string)) v = await chat("Write this Indian name in English letters, the way it is usually spelled in India. Translate nothing. Reply with the name only.", v as string).catch(() => "");
      if (v && !/[^\u0000-\u024f]/.test(v as string)) out[name] = name === "claimNumber" ? (v as string) : tidyName(v as string);
    }
    return out;
  }
  return {};
}

export async function identify(text: string): Promise<{ language: string; script: string } | null> {
  try {
    const r = z.object({ language_code: z.string().nullish(), script_code: z.string().nullish() }).parse(await call("/text-lid", { input: text.slice(0, 900) }, 6_000));
    return r.language_code ? { language: r.language_code, script: r.script_code ?? "" } : null;
  } catch { return null; }
}

const NAMES: Record<string, string> = { "bn-IN": "Bengali", "gu-IN": "Gujarati", "kn-IN": "Kannada", "ml-IN": "Malayalam", "mr-IN": "Marathi", "od-IN": "Odia", "pa-IN": "Punjabi", "ta-IN": "Tamil", "te-IN": "Telugu" };
const digits = (s: string) => (s.match(/\d+/g) ?? []).sort().join(" ");

const HINGLISH = `You convert Hindi written in Devanagari into Hinglish: the same Hindi words in English letters (a-z), as typed on WhatsApp. Example: "आप कैसे हैं? Papers भेज दीजिए." becomes "Aap kaise hain? Papers bhej dijiye." Convert every Devanagari word, also when most of the text is already in English letters. Do not translate. Keep names, numbers, times and line breaks. Reply with the converted text only.`;
/** Our own sentence in their language. Falls back to our own Hindi or English if a check fails. */
export async function inTheirLanguage(s: Say, language: string | null, script: string | null): Promise<string> {
  if (!language) return `${s.hi}\n\n${s.en}`;
  if (language === "en-IN") return s.en;
  if (language === "hi-IN") {
    if (script !== "Latn") return s.hi;
    const roman = await chat(HINGLISH, s.hi.replaceAll("।", ".")).then((x) => x.replaceAll("।", ".")).catch(() => "");
    return roman && digits(roman) === digits(s.hi) && !/[\u0900-\u097f]/.test(roman) ? roman : s.hi;
  }
  const name = NAMES[language];
  if (!name) return s.en;
  try {
    const text = await chat(`Translate this WhatsApp message for a worried family into natural ${name}, with ${name} verbs and grammar, the way a helpful relative would write it. Never spell out an English sentence in ${name} letters. Write names, numbers, times and these words in English letters: insurance, hospital, claim, photo, bill, discharge. Keep line breaks. Keep exactly who does what. Add nothing. Reply with the message only.`, s.en);
    if (digits(text) !== digits(s.en)) return s.en;
    const { answers } = z.object({ answers: z.object({ same: Choice(z.enum(["same", "different"])) }) }).parse(await call("/v2/systemone", {
      model: "sarvam-prism", state: `English: ${s.en}\n\n${name}: ${text}`,
      questions: { same: { type: "choice", instructions: `Does the ${name} message say the same as the English one, with the same people doing the same things?`, criteria: { same: "Both say the same thing.", different: "Something is missing, added, or a different person is asked to act." } } },
    }, 6_000));
    return answers.same.choice === "same" ? text : s.en;
  } catch { return s.en; }
}

/** Text to a WhatsApp voice note. Hindi and English use the voice that makes the phone calls, the others a native one. */
export async function speak(text: string, language: string | null): Promise<Uint8Array | null> {
  const lang = (language && language in VOICES.speakers ? language : "hi-IN") as keyof typeof VOICES.speakers;
  if (text.length > 2400) return null;
  const r = z.object({ audios: z.array(z.string()).min(1) }).parse(await call("/text-to-speech", {
    text, language_code: lang, model: VOICES.model, speaker: VOICES.speakers[lang], output_audio_codec: "opus", speech_sample_rate: 24000, enable_preprocessing: true,
  }, 40_000));
  return Buffer.from(r.audios[0]!, "base64");
}
