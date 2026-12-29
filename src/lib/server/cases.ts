import "server-only";
import { EventBody, type CaseEvent, type Desk, type Door } from "@/lib/case/events";
import type { Who } from "@/lib/gate";
import type { Kind } from "@/lib/case/kind";
import { db, ensureSchema } from "./db";

export type Case = {
  id: string; title: string; kind: Kind; patientName: string; hospitalName: string;
  insurerName: string; claimNumber: string | null; language: string; createdAt: Date; sample: boolean;
};
export type Call = {
  id: string; caseId: string; desk: Desk; phone: string; status: "placing" | "active" | "ended";
  attemptId: string | null; interactionId: string | null; placedAt: Date; endedAt: Date | null; seconds: number | null;
};

type Row = Record<string, any>;
const toCase = (r: Row): Case => ({
  id: r.id, title: r.title, kind: r.kind, patientName: r.patient_name, hospitalName: r.hospital_name,
  insurerName: r.insurer_name, claimNumber: r.claim_number, language: r.language, createdAt: r.created_at, sample: r.sample,
});
export const toCall = (r: Row): Call => ({
  id: r.id, caseId: r.case_id, desk: r.desk, phone: r.phone, status: r.status, attemptId: r.attempt_id,
  interactionId: r.interaction_id, placedAt: r.placed_at, endedAt: r.ended_at, seconds: r.seconds,
});

const toEvent = (r: Row): CaseEvent => ({ id: Number(r.id), caseId: r.case_id, at: r.at, actor: r.actor, door: r.door, body: EventBody.parse(r.body) });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The cases this person may see, newest first. */
export async function listCases(who: Who): Promise<Case[]> {
  await ensureSchema();
  const sql = db();
  const rows = who.kind === "team" ? await sql`select * from cases order by sample, created_at desc limit 200`
    : who.kind === "guest" ? await sql`select * from cases where sample order by created_at desc`
    : await sql`select c.* from cases c join members m on m.case_id = c.id where m.phone = ${who.phone} order by c.created_at desc limit 200`;
  return rows.map(toCase);
}

/** The timelines of several cases in one read. */
export async function eventsOf(ids: string[]): Promise<Map<string, CaseEvent[]>> {
  const out = new Map<string, CaseEvent[]>(ids.map((id) => [id, []]));
  if (ids.length) for (const r of await db()`select * from events where case_id in ${db()(ids)} order by id`) out.get(r.case_id)!.push(toEvent(r));
  return out;
}

export async function getCase(id: string): Promise<Case | null> {
  if (!UUID.test(id)) return null;
  await ensureSchema();
  const [r] = await db()`select * from cases where id = ${id}`;
  return r ? toCase(r) : null;
}

export async function openCase(c: Omit<Case, "id" | "createdAt" | "sample">, summary: string, door: Door = "app"): Promise<string> {
  await ensureSchema();
  return db().begin(async (sql) => {
    const [r] = await sql`
      insert into cases (title, kind, patient_name, hospital_name, insurer_name, claim_number, language)
      values (${c.title}, ${c.kind}, ${c.patientName}, ${c.hospitalName}, ${c.insurerName}, ${c.claimNumber}, ${c.language})
      returning id`;
    const body: EventBody = { type: "case.opened", summary };
    await sql`insert into events (case_id, actor, door, body) values (${r!.id}, 'Family', ${door}, ${JSON.stringify(body)}::text::jsonb)`;
    return r!.id as string;
  });
}

export async function addEvent(caseId: string, actor: string, door: Door, body: EventBody) {
  const clean = EventBody.parse(body);
  await db()`insert into events (case_id, actor, door, body) values (${caseId}, ${actor}, ${door}, ${JSON.stringify(clean)}::text::jsonb)`;
}

export async function getEvents(caseId: string): Promise<CaseEvent[]> {
  const rows = await db()`select * from events where case_id = ${caseId} order by id`;
  return rows.map(toEvent);
}

export async function getCalls(caseId: string): Promise<Call[]> {
  return (await db()`select * from calls where case_id = ${caseId} order by placed_at`).map(toCall);
}
