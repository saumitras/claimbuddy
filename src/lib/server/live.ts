import "server-only";
import { EventEmitter } from "node:events";
import { getCalls, getCase, getEvents } from "./cases";
import { db } from "./db";
import { phonesFor } from "./calls";
import { fileInfo } from "./files";
import { callsLeftToday } from "./limits";
import type { Desk } from "@/lib/case/events";
import type { Who } from "@/lib/gate";
import type { Access } from "./who";

const g = globalThis as unknown as { __live?: EventEmitter; __listening?: Promise<unknown> };

/** Runs `fn` whenever the case gets a new event. Returns a function that stops it. */
export async function onCaseChange(caseId: string, fn: () => void) {
  const bus = (g.__live ??= new EventEmitter().setMaxListeners(0));
  g.__listening ??= db().listen("case_events", (id) => void bus.emit(id)).catch((e) => { g.__listening = undefined; throw e; });
  await g.__listening;
  bus.on(caseId, fn);
  return () => void bus.off(caseId, fn);
}

const mask = (phone: string) => (/\d{4}$/.test(phone) ? `number ending ${phone.slice(-4)}` : "sample call");

/** Everything the case screen needs. Full phone numbers and call tokens never leave the server. */
export async function getSnapshot(caseId: string, access: Access, who: Who) {
  const c = await getCase(caseId);
  if (!c) return null;
  const [events, calls, written, files, people, left, claimLeft, queue] = await Promise.all([getEvents(caseId), getCalls(caseId), db()`select id from calls where case_id = ${caseId} and transcript is not null`, fileInfo(caseId), db()`select id, name, role, phone from members where case_id = ${caseId} order by name, phone`, callsLeftToday(caseId, who.kind === "person" ? who.phone : null), callsLeftToday(caseId, null), db()`select desk from call_queue where case_id = ${caseId}`]);
  return {
    case: c, events, files,
    access,
    calls: calls.map(({ id, desk, status, placedAt, endedAt, phone, seconds, interactionId }) => ({ id, desk, status, placedAt, endedAt, seconds, recorded: !!interactionId, written: !!interactionId || written.some((w) => w.id === id), phone: mask(phone) })),
    people: people.map((p) => ({ id: p.id as string, name: p.name as string, role: p.role as Access, phone: mask(p.phone) })),
    callsLeft: left,
    /** For Hound mode, which counts only the claim's own limit. */
    claimLeft: claimLeft.left,
    /** Desks we ring as soon as the call before them is over. */
    queued: queue.map((q) => q.desk as Desk),
    chat: access === "approve" && who.kind === "person",
    phones: access === "approve" ? phonesFor(who.kind === "person" ? who.phone : null).map((p) => ({ name: `${p.own ? "Your phone" : "Test phone"}, ${mask(p.to)}`, own: p.own })) : [],
  };
}
export type Snapshot = NonNullable<Awaited<ReturnType<typeof getSnapshot>>>;
