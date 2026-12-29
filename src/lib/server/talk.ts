import "server-only";
import { randomUUID } from "node:crypto";
import type { Desk, Door, EventBody, FactKey } from "@/lib/case/events";
import { checkClaim } from "@/lib/claim/check";
import { formatDate, parseDate, todayInIndia } from "@/lib/claim/dates";
import { LETTER, lettersFor, writeLetter } from "@/lib/claim/letters";
import { savedPosts, socialOf } from "@/lib/case/social";
import { callFacts, readFacts } from "@/lib/case/facts";
import { houndOf } from "@/lib/case/hound";
import { goesOn, laterOf, type Problem } from "@/lib/case/kind";
import { readyOf, worthChecking } from "@/lib/case/stay";
import { differentPerson, hideAadhaar, sameNumber, surelyDifferent, type Paper } from "@/lib/chat/papers";
import { askedForCard, asksFor, BUTTON, compose, composeChase, composeMissed, composeRejected, composeResult, DELETED, HOUND_NOT_YET, HOUND_OFF, houndEnded, houndOffer, houndStarted, KEPT, letterNoted, NO_LETTER, NO_POST, openApp, PAID, POSTED, postLater, showLetter, showPosts, withPost, type Reply, type Trouble, type Turn, type Want } from "@/lib/chat/reply";
import { analyse } from "./analyse";
import { approveCalls, houndNeeds, phonesFor, setHound } from "./calls";
import { callsLeftToday } from "./limits";
import { addEvent, getCalls, getCase, getEvents, openCase, type Case } from "./cases";
import { db, ensureSchema } from "./db";
import { env } from "./env";
import { deletePapers } from "./files";
import { clear, keepPaper, learn, saveFile, setKind } from "./intake";
import { identify, inTheirLanguage, namesIn, readPaper, READABLE, speak, transcribe, understand, type Names } from "./reader";
import { sendText, sendVoice } from "./whatsapp";

/** One conversation with one person. What they send and what we answer are the same in the app and on WhatsApp. */
const DAY = 24 * 3_600_000;
export type Person = { phone: string; askedAt: Date | null; consentAt: Date | null; language: string | null; script: string | null; caseId: string | null; lastSaid: string; lastVoice: boolean; /** Their last WhatsApp message to us, if there ever was one. */ lastIn: Date | null };
const toPerson = (r: Record<string, any>): Person => ({ phone: r.phone, askedAt: r.asked_at, consentAt: r.consent_at, language: r.language, script: r.script, caseId: r.case_id, lastSaid: r.last_said, lastVoice: r.last_voice, lastIn: r.last_in });
export const person = async (phone: string) => toPerson((await db()`select * from people where phone = ${phone}`)[0]!);

/** One thing they sent, already in our hands. */
export type Item = { text: string } | { tap: string } | { voice: { data: Buffer; mime: string } } | { file: { data: Buffer; mime: string }; caption?: string } | { trouble: Trouble };
type Talk = Extract<Door, "app" | "whatsapp">;
/** fresh: they chose to talk about a new claim. taken: called once their message is understood, just before anything is written. */
type How = { door: Talk; fresh?: boolean; /** What happened to the claim while we read this. */ opened?: boolean; moved?: boolean; taken?: () => Promise<unknown> };

// Shared by every part of the server, so a person's app and WhatsApp messages are answered one after the other.
const busy = ((globalThis as unknown as { __talking?: Set<string> }).__talking ??= new Set());
export const isBusy = (phone: string) => busy.has(phone);
export class StillBusy extends Error {}
export async function alone<T>(phone: string, fn: () => Promise<T>, waitMs = 0): Promise<T> {
  for (const end = Date.now() + waitMs; busy.has(phone); await new Promise((ok) => setTimeout(ok, 200))) if (Date.now() >= end) throw new StillBusy();
  busy.add(phone);
  try { return await fn(); } finally { busy.delete(phone); }
}

export const empty: Omit<Turn, "now"> = { case: null, facts: readFacts([]), want: null, papers: [], trouble: [], hasLetter: false, hasCard: false, cardAsked: false, calling: false, heard: {} };
export const mayAct = async (phone: string, caseId: string) => (await db()`select 1 from members where phone = ${phone} and case_id = ${caseId} and role = 'approve'`).length > 0;

type Heard = { text: string; voice?: { data: Buffer; mime: string }; language?: string | null };
type Got = { heard?: Heard; paper?: { paper: Paper; data: Buffer; mime: string }; trouble?: Trouble };
async function understandItem(x: Item): Promise<Got> {
  if ("text" in x) return { heard: { text: hideAadhaar(x.text.trim()).slice(0, 4000) } };
  if ("trouble" in x) return { trouble: x.trouble };
  if ("tap" in x) return {};
  if ("voice" in x) {
    const { text, language } = await transcribe(x.voice.data, x.voice.mime);
    return text ? { heard: { text, voice: x.voice, language } } : { trouble: "voice_unclear" };
  }
  if (!READABLE[x.file.mime]) return { trouble: "unsupported" };
  const heard = x.caption?.trim() ? { text: hideAadhaar(x.caption.trim()) } : undefined;
  return { paper: { paper: await readPaper(x.file.data, x.file.mime), ...x.file }, heard };
}

type Line = { kind: "text" | "voice" | "paper"; text: string; fileId?: string };
async function keepLines(phone: string, caseId: string | null, lines: Line[]) {
  for (const l of lines) await db()`insert into chats (phone, case_id, mine, kind, text, file_id, from_files) values (${phone}, ${caseId}, true, ${l.kind}, ${l.text}, ${l.fileId ?? null}, ${l.kind !== "text"})`;
}
/** The words on the button they pressed. */
async function tapped(phone: string, id: string): Promise<string> {
  const [r] = await db()`select b->>'title' as title from chats, jsonb_array_elements(buttons) b where phone = ${phone} and not mine and b->>'id' = ${id} order by chats.id desc limit 1`;
  return r?.title ?? Object.values(BUTTON).find((b) => b.id === id)?.en ?? "Yes";
}

/** Reads what they sent, does what they asked, and answers once. */
export async function respond(p: Person, items: Item[], o: How) {
  const got = await Promise.all(items.map(understandItem));
  // Someone who can only look at a claim cannot act on it by writing to us.
  if (p.caseId && !(await mayAct(p.phone, p.caseId))) p.caseId = null;
  const heard = got.flatMap((g) => g.heard ?? []);
  const papers = got.flatMap((g) => g.paper ?? []);
  const words = heard.map((h) => h.text).join("\n");

  // What language are they using? Short replies like "ok" do not change it.
  // "Hound mode chalu karo" is a command, and too short to tell one language from another.
  const command = words.length <= 80 && /\bhound\b|हाउंड|हाउण्ड/i.test(words);
  const spoken = heard.findLast((h) => h.language)?.language;
  if (spoken) { p.language = spoken; p.script = "native"; }
  else if (words && !(command && p.language) && (words.split(/\s+/).length >= 3 || /[^\u0000-\u024f]/.test(words))) {
    const l = await identify(words);
    if (l) { p.language = l.language; p.script = l.script; }
  }

  if (o.door === "whatsapp" && /^\s*(open|open (the )?app|app|link|login|log ?in|sign ?in|kholo|khol do|खोलो|खोल दो|लिंक)[\s.!।]*$/i.test(words)) {
    await o.taken?.();
    return send(p, openApp(`${env("APP_BASE_URL")}/cases`), null, o.door);
  }

  const button = items.flatMap((x) => ("tap" in x ? [x.tap] : [])).at(-1);
  const u = words ? await understand(p.lastSaid, words) : null;
  const names: Names = u?.want === "tell" ? await namesIn(p.lastSaid, words) : {};
  let want: Want | null = u?.want ?? null;
  let problem = u?.problem ?? null;
  // A typed yes starts calls only when we are sure of it. Otherwise they get the button.
  if (want === "approve_calls" && u!.sure < 0.8) want = "status";
  if (button === "kind:stay" || button === "kind:discharge" || button === "kind:rejected") problem = button.slice(5) as Problem;

  // From here on we write, so a crash above never leaves half a message behind.
  await o.taken?.();
  await db()`update people set language = ${p.language}, script = ${p.script}, last_voice = ${heard.some((h) => h.voice) || (p.lastVoice && !heard.length)} where phone = ${p.phone}`;
  p.lastVoice = heard.some((h) => h.voice) || (p.lastVoice && !heard.length);

  const mine: Line[] = button ? [{ kind: "text", text: await tapped(p.phone, button) }] : [];
  const reply = async (r: Reply, caseId: string | null, fromFiles = false) => { await keepLines(p.phone, caseId, mine); await send(p, r, caseId, o.door, fromFiles); };
  if (button === "delete:yes" && p.caseId) { await deletePapers(p.caseId, o.door); return reply(DELETED, p.caseId); }
  if (button === "delete:no") return reply(KEPT, p.caseId);
  if (want === "delete_papers" && p.caseId) { mine.push(...heard.map((h): Line => ({ kind: h.voice ? "voice" : "text", text: h.text }))); return reply(compose({ ...empty, now: new Date(), want }), p.caseId); }

  // "Hound mode", in any of the ways people write it.
  const hound = button === "hound:on" ? "on" : button === "hound:off" ? "off" : !command ? null : /\b(stop|off|end|band|bandh|roko|rok do|mat)\b|बंद|रोक|मत/i.test(words) ? "off" : "offer";
  if (hound) {
    mine.push(...heard.map((h): Line => ({ kind: h.voice ? "voice" : "text", text: h.text })));
    const c = p.caseId ? await getCase(p.caseId) : null;
    if (hound === "off") { if (c) await setHound(c.id, null, o.door); return reply(HOUND_OFF, c?.id ?? null); }
    const events = c ? await getEvents(c.id) : [], need = c ? houndNeeds(c, events) : "problem", ring = phonesFor(p.phone), own = ring.length === 1 && ring[0]!.own;
    if (!c || need) return reply({ say: HOUND_NOT_YET[need!], buttons: [] }, c?.id ?? null);
    const show = async () => houndStarted(houndOf(c.kind, await getEvents(c.id), new Date(), (await callsLeftToday(c.id, null)).left), new Date(), own);
    // Typing it is not yet a yes to a day of phone calls. The button is.
    if (hound === "offer") return reply(houndOf(c.kind, events, new Date()).on ? await show() : houndOffer(own), c.id);
    await setHound(c.id, { to: (ring[1] ?? ring[0])!.to }, o.door);
    return reply(await show(), c.id);
  }

  const asks = button?.startsWith("letter:") || button?.startsWith("posted:") || button === "post:show" || button === "outcome:paid" ? button : !button ? asksFor(words) : null;
  if (asks) {
    mine.push(...heard.map((h): Line => ({ kind: h.voice ? "voice" : "text", text: h.text })));
    const c = p.caseId ? await getCase(p.caseId) : null;
    return reply(await lettersAndPosts(c, asks, o.door), c?.id ?? null, asks.startsWith("letter:"));
  }

  // Which case is this about?
  const before = p.caseId;
  const useful = papers.filter((x) => x.paper.kind !== "id_proof" && x.paper.kind !== "unreadable");
  let c = p.caseId ? await getCase(p.caseId) : null;
  if (problem || Object.keys(names).length || (want === "tell" && words.length > 25)) c = await caseFor(p, c, { problem, chose: !!button?.startsWith("kind:") }, o);
  let changed: Names = {};
  if (c && (heard.length || problem)) {
    for (const h of heard) {
      const fileId = h.voice ? await saveFile(c.id, h.voice) : undefined;
      await addEvent(c.id, "Family", o.door, { type: "message.received", text: h.text, language: h.language ?? p.language ?? undefined, voice: !!h.voice, fileId });
      mine.push({ kind: h.voice ? "voice" : "text", text: h.text, fileId });
    }
    changed = await learn(c, names, false, o.door);
  } else mine.push(...heard.map((h): Line => ({ kind: h.voice ? "voice" : "text", text: h.text })));
  mine.push(...papers.filter((x) => !useful.includes(x)).map((): Line => ({ kind: "paper", text: "" })));
  for (const x of useful) {
    const letter = x.paper.kind === "rejection_letter";
    c = await caseFor(p, c, { problem: letter ? "rejected" : null, patient: clear(x.paper, "patient_name"), maybePatient: x.paper.fields.patient_name, claim: clear(x.paper, "claim_number") }, o);
    const kept = await keepPaper(c.id, x, o.door);
    c = kept.case; mine.push({ kind: "paper", text: "", fileId: kept.fileId });
  }
  // "Did a doctor find it before the policy?" and "when did it start?" are answered by a button or a date.
  if (c?.kind === "rejected") {
    const told = /^fact:(had_before|accident):(yes|no|not_sure)$/.exec(button ?? "");
    const asked = checkClaim(await getEvents(c.id)).checks.find((x) => x.ask)?.ask;
    const date = asked?.type === "date" && words.length < 60 ? parseDate(words) : null;
    if (told) await addEvent(c.id, "Family", o.door, { type: "fact.told", key: told[1] as FactKey, value: told[2]! });
    else if (asked && date) await addEvent(c.id, "Family", o.door, { type: "fact.told", key: asked.key, value: date.toISOString().slice(0, 10) });
    if (told || date) want = "status";
  }
  // "Is this the paper the insurer says is missing?"
  if (c?.kind === "rejected" && (button === "have:yes" || button === "have:no")) {
    const lost = checkClaim(await getEvents(c.id)).checks.flatMap((x) => x.papers).find((x) => !x.fileId && x.maybe);
    if (lost) await addEvent(c.id, "Family", o.door, { type: button === "have:yes" ? "paper.have" : "paper.not", name: lost.name, fileId: lost.maybe!.fileId });
    want = "status";
  }
  if (c && useful.length) await analyse(c.id);
  if (c) c = await getCase(c.id);

  const ring = phonesFor(p.phone), ownPhone = ring.length === 1 && ring[0]!.own;
  const turn: Turn = {
    ...empty, ownPhone, now: new Date(), case: c, want: want ?? (papers.length || problem ? "tell" : null), papers: papers.map((x) => x.paper), trouble: got.flatMap((g) => g.trouble ?? []),
    heard: changed, otherCase: !!before && !!o.opened, foundCase: before && c && c.id !== before && !o.opened ? c.patientName || undefined : undefined,
  };
  if (c) await fill(turn, c.id);
  if (c && c.kind !== "new" && o.moved) turn.moved = { to: c.kind, papers: Math.max(0, turn.kept!.count - useful.length) };
  // They answered our first message with something other than the card.
  if (c && !before && askedForCard(p.lastSaid)) turn.cardAsked = true;

  if (button === "call:no") turn.want = "decline";
  const asked: Desk[] = button === "call:both" || (!button && want === "approve_calls") ? (c?.kind === "rejected" ? ["insurer"] : ["hospital", "insurer"]) : button === "call:hospital" ? ["hospital"] : button === "call:insurer" ? ["insurer"] : [];
  if (asked.length && c && c.insurerName && !turn.calling && (c.kind === "discharge" ? !!c.hospitalName : c.kind === "rejected" && turn.hasLetter && asked.every((d) => d === "insurer"))) {
    const phones: Record<Desk, string | undefined> = { hospital: ring[0]?.to, insurer: (ring[1] ?? ring[0])?.to };
    const calls = asked.flatMap((desk) => (phones[desk] ? [{ desk, to: phones[desk]! }] : []));
    const placed = calls.length ? await approveCalls(c.id, calls, o.door, { by: p.phone }) : [];
    turn.placed = { ok: placed.filter((x) => !x.error).map((x) => x.desk), failed: asked.filter((d) => !placed.some((x) => x.desk === d && (!x.error || x.limited))), limited: placed.some((x) => x.limited) };
    // They hear about a failed call in this reply, so do not tell them again when it is marked as ended.
    if (turn.placed.failed.length) await db()`update cases set told_event = (select max(id) from events where case_id = ${c.id}) where id = ${c.id}`;
  } else if (asked.length) turn.want = "status";

  const answer = compose(turn);
  if (c && (answer.card || turn.cardAsked)) await db()`update cases set card_asked = true where id = ${c.id} and not card_asked`;
  await reply(answer, c?.id ?? null, papers.length > 0 || heard.some((h) => h.voice));
}

/** The letter, the public post and "it was paid", without opening the app. */
async function lettersAndPosts(c: Case | null, asks: string, door: Talk): Promise<Reply> {
  const now = new Date(), events = c ? await getEvents(c.id) : [], just = (say: Reply["say"], buttons: Reply["buttons"] = []): Reply => ({ say, buttons });
  if (!c || (c.kind !== "discharge" && c.kind !== "rejected")) return just(asks.startsWith("letter:") || asks === "outcome:paid" ? NO_LETTER.problem : NO_POST.none);
  const made = (kind?: string) => { const b = events.findLast((e) => e.body.type === "letter.made" && (!kind || e.body.kind === kind))?.body; return b?.type === "letter.made" ? b : null; };
  const sentOn = (id: string) => { const b = events.find((e) => e.body.type === "letter.sent" && e.body.letterId === id)?.body; return b?.type === "letter.sent" ? b.on : null; };
  if (asks === "outcome:paid") {
    if (!events.some((e) => e.body.type === "outcome.told" && e.body.result === "paid")) await addEvent(c.id, "Family", door, { type: "outcome.told", result: "paid", amount: null });
    return PAID;
  }
  if (asks === "letter:show") {
    const next = lettersFor(c.kind, events, now).findLast((l) => l.ready);
    if (!next) return just(NO_LETTER[c.kind]);
    let l = made(next.kind);
    // Words the family changed, or already sent, stay as they are. Otherwise it is written afresh from the claim.
    if (!l || (!l.edited && !sentOn(l.letterId))) { l = { type: "letter.made", letterId: randomUUID(), kind: next.kind, text: writeLetter(next.kind, c, events, now), edited: false, fromFiles: true }; await addEvent(c.id, "ClaimBuddy", door, l); }
    const on = sentOn(l.letterId);
    return { ...showLetter(LETTER[l.kind].name, LETTER[l.kind].to, /\[[^\]]+\]/.test(l.text), on && formatDate(new Date(on))), copy: [l.text] };
  }
  if (asks === "letter:sent") {
    const l = made();
    if (!l) return just(NO_LETTER.unwritten, [BUTTON.letter]);
    if (!sentOn(l.letterId)) await addEvent(c.id, "Family", door, { type: "letter.sent", letterId: l.letterId, kind: l.kind, on: todayInIndia(now) });
    return letterNoted(l.kind === "review" && !!c.insurerName, houndOf(c.kind, await getEvents(c.id), now, (await callsLeftToday(c.id, null)).left), now);
  }
  const s = socialOf(c.kind, c, events, now), kept = savedPosts(events);
  if (s.state === "none" || s.state === "over") return just(NO_POST[s.state]);
  if (s.state === "held") return just(s.why);
  if (s.state === "counting") return just(postLater(s.due, now, c.kind === "rejected"));
  const text = (n: "x" | "linkedin") => kept[n].text ?? s.drafts[n];
  if (asks === "post:show") return showPosts([text("x"), text("linkedin")]);
  const n = asks === "posted:x" ? "x" : "linkedin";
  if (!kept[n].posted) await addEvent(c.id, "Family", door, { type: "social.posted", network: n, text: text(n) });
  return POSTED;
}

async function fill(turn: Turn, caseId: string) {
  const [events, calls, [row]] = await Promise.all([getEvents(caseId), getCalls(caseId), db()`select card_asked from cases where id = ${caseId}`]);
  turn.cardAsked = !!row?.card_asked;
  turn.hasCard = events.some((e) => e.body.type === "paper.read" && e.body.paper.kind === "health_card");
  turn.facts = readFacts(events);
  turn.calling = calls.some((x) => x.status !== "ended");
  turn.hasLetter = events.some((e) => e.body.type === "paper.read" && e.body.paper.kind === "rejection_letter");
  turn.check = checkClaim(events);
  turn.called = calls.length > 0;
  turn.kept = readyOf(events);
  turn.worry = worthChecking(events, turn.now);
}

/** The case a message or paper belongs to: same claim number, same patient, same kind of problem. Opens a new one if none fits. */
async function caseFor(p: Person, current: Case | null, about: { problem: Problem | null; /** They pressed a button that says so. */ chose?: boolean; patient?: string; maybePatient?: string; claim?: string }, o: How): Promise<Case> {
  const fits = (c: Case) => {
    if (about.claim && c.claimNumber) return sameNumber(about.claim, c.claimNumber);
    if (about.patient && differentPerson(about.patient, c.patientName)) return false;
    if (!about.patient && about.maybePatient && surelyDifferent(about.maybePatient, c.patientName)) return false;
    // "Going to hospital", pressed while we talk about a stuck discharge, is another stay.
    if (about.chose && about.problem === "stay" && c.kind === "discharge") return false;
    return goesOn(c.kind, about.problem, !!about.patient && !!c.patientName);
  };
  let c = current && fits(current) ? current : null;
  if (!c && !o.fresh) {
    const mine = await db()`select case_id from members join cases on cases.id = case_id where phone = ${p.phone} and role = 'approve' order by cases.created_at desc limit 20`;
    for (const r of mine) { const x = await getCase(r.case_id); if (x && fits(x)) { c = x; break; } }
  }
  if (!c) {
    const id = await openCase({ title: o.door === "app" ? "Chat" : "WhatsApp", kind: about.problem ?? "new", patientName: "", hospitalName: "", insurerName: "", claimNumber: null, language: p.language ?? "hi-IN" }, o.door === "app" ? "Started in the chat." : "Started on WhatsApp.", o.door);
    await db()`insert into members (case_id, phone, name) select ${id}, phone, name from people where phone = ${p.phone} on conflict do nothing`;
    c = (await getCase(id))!;
    // A second paper in the same message belongs to the claim we just opened.
    o.fresh = false; o.opened = true; o.moved = !!about.problem;
  }
  const kind = laterOf(c.kind, about.problem);
  if (kind !== c.kind) { await setKind(c, kind, o.door); o.moved = true; }
  if (p.caseId !== c.id) { await db()`update people set case_id = ${c.id} where phone = ${p.phone}`; p.caseId = c.id; }
  return c;
}

/**
 * Always kept in the conversation. Sent on WhatsApp only when that is where they are talking to us.
 * There the text goes first, because a voice note takes a few seconds longer to make, and the voice note only if they last spoke to us.
 */
export async function send(p: Person, r: Reply, caseId: string | null, door: Talk, fromFiles = false, logIt = true) {
  const text = await inTheirLanguage(r.say, p.language, p.script);
  const title = (b: Reply["buttons"][number]) => {
    if (!p.language) return `${b.hi} / ${b.en}`.length <= 20 ? `${b.hi} / ${b.en}` : b.hi;
    return p.language !== "hi-IN" ? b.en : p.script === "Latn" ? b.hl : b.hi;
  };
  const buttons = r.buttons.map((b) => ({ id: b.id, title: title(b) }));
  if (door === "whatsapp") {
    // What they copy comes between the text and the buttons, so the buttons are the last thing they see.
    if (r.copy?.length) { const cut = text.lastIndexOf("\n\n"), ask = cut > 0 ? text.slice(cut + 2) : null; await sendText(p.phone, ask ? text.slice(0, cut) : text); for (const x of r.copy) await sendText(p.phone, x); if (buttons.length) await sendText(p.phone, ask ?? title({ id: "", en: "Have you posted it?", hi: "Post कर दिया?", hl: "Post kar diya?" }), buttons); else if (ask) await sendText(p.phone, ask); }
    else await sendText(p.phone, r.link ? `${text}\n\n${r.link}` : text, buttons);
  }
  await db()`update people set last_said = ${r.say.en.slice(-600)} where phone = ${p.phone}`;
  if (p.consentAt) for (const x of r.copy ?? []) await db()`insert into chats (phone, case_id, mine, text, language, buttons, from_files) values (${p.phone}, ${caseId}, false, ${x}, ${"en-IN"}, ${"[]"}::text::jsonb, ${fromFiles})`;
  if (p.consentAt && !r.link) await db()`insert into chats (phone, case_id, mine, text, language, buttons, from_files) values (${p.phone}, ${caseId}, false, ${text}, ${p.language}, ${JSON.stringify(buttons)}::text::jsonb, ${fromFiles})`;
  if (caseId && logIt) await addEvent(caseId, "ClaimBuddy", door, { type: "message.sent", text, language: p.language ?? undefined, ...(fromFiles ? { fromFiles } : {}) } satisfies EventBody);
  if (door === "whatsapp" && p.lastVoice && p.language && !r.link) {
    const ogg = await speak(text, p.language).catch((e) => { console.error("voice reply failed:", e.message); return null; });
    if (ogg) await sendVoice(p.phone, ogg).catch((e) => console.error("voice reply failed:", e.message));
  }
}

/** Finds cases whose calls have all ended since we last told the family. Reads the database, so a restart loses nothing. */
export async function tellFamilies() {
  await ensureSchema();
  const due = await db()`
    select id from cases c where exists (select 1 from members where case_id = c.id)
      and exists (select 1 from events e where e.case_id = c.id and e.id > c.told_event and e.body->>'type' in ('call.ended', 'promise.missed', 'hound.off'))
      and not exists (select 1 from calls where case_id = c.id and status <> 'ended') and not exists (select 1 from call_queue where case_id = c.id)`;
  for (const { id } of due) {
    // Finish answering their message first.
    const phones = await db()`select phone from members where case_id = ${id}`;
    if (!phones.some((r) => isBusy(r.phone))) await tellFamily(id);
  }
}

/** When the last open call of a case ends, the family hears the result in the chat, and on WhatsApp if they use it. */
async function tellFamily(caseId: string) {
  const [events, calls, people] = await Promise.all([getEvents(caseId), getCalls(caseId), db()`select people.*, members.role from members join people using (phone) where members.case_id = ${caseId}`]);
  if (!people.length || calls.some((c) => c.status !== "ended")) return;
  const last = events.at(-1)?.id ?? 0;
  const [mine] = await db()`update cases c set told_event = ${last} from (select id, told_event as before from cases where id = ${caseId} for update) o where c.id = o.id and o.before < ${last} returning o.before`;
  if (!mine) return;
  const unreached = (["hospital", "insurer"] as const).filter((d) => {
    const e = events.findLast((x) => (x.body.type === "call.ended" || x.body.type === "call.placed") && x.body.desk === d);
    return e?.body.type === "call.ended" && e.body.outcome !== "talked";
  });
  const c = (await getCase(caseId))!;
  const told = Number(mine.before), fresh = events.filter((e) => e.id > told);
  const missed = fresh.findLast((e) => e.body.type === "promise.missed")?.body;
  const now = new Date(), h = houndOf(c.kind, events, now, (await callsLeftToday(caseId, null)).left), stopped = fresh.findLast((e) => e.body.type === "hound.off")?.body;
  const { facts, letter } = callFacts(c.kind, events), ended = fresh.some((e) => e.body.type === "call.ended");
  if (!ended) {
    // They stopped it themselves, or have just heard why it ended.
    if (stopped?.type === "hound.off" && stopped.why !== "long" && stopped.why !== "phone") return;
    // The next call goes out by itself, and they hear what comes of it.
    if (missed && h.on) return;
  }
  let r = !ended && stopped?.type === "hound.off" && (stopped.why === "long" || stopped.why === "phone") ? houndEnded(stopped.why)
    : missed?.type === "promise.missed" && !ended ? composeMissed(missed)
    : letter ? composeChase(facts, unreached, now, h) : c.kind === "rejected" ? composeRejected(facts, unreached, now, h) : composeResult(facts, now, unreached, h);
  if (!r.say.en) return;
  const up = socialOf(c.kind, c, events, now), posts = savedPosts(events);
  if (up.state === "ready" && !posts.x.posted && !posts.linkedin.posted) r = withPost(r);
  let logged = false;
  for (const row of people) {
    const p = toPerson(row);
    if (!p.consentAt) continue;
    const mine: Reply = row.role === "approve" ? r : { ...r, buttons: [] };
    // We never write first on WhatsApp, and it only allows free messages within a day of their last one.
    const doors: Talk[] = p.lastIn && Date.now() - p.lastIn.getTime() < DAY ? ["whatsapp", "app"] : ["app"];
    // If WhatsApp does not take it, it is still there in the app.
    for (const door of doors) {
      try { await send(p, mine, caseId, door, false, !logged); logged = true; break; }
      catch (e) { console.error("could not tell the family:", (e as Error).message); }
    }
    // A yes to this message is about this claim, whatever they talked about before.
    if (row.role === "approve") await db()`update people set case_id = ${caseId} where phone = ${p.phone}`;
  }
}
