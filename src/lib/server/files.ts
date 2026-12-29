import "server-only";
import { db, ensureSchema } from "./db";
import { addEvent } from "./cases";
import type { Door } from "@/lib/case/events";

export async function getFile(id: string): Promise<{ caseId: string; mime: string; data: Buffer } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await ensureSchema();
  const [r] = await db()`select case_id, mime, data from files where id = ${id}`;
  return r ? { caseId: r.case_id, mime: r.mime, data: r.data } : null;
}

/** What a file really is, from its first bytes, whatever its name says. */
export function typeOf(d: Uint8Array): string | null {
  const s = Buffer.from(d.subarray(0, 8)).toString("latin1");
  return s.startsWith("%PDF-") ? "application/pdf" : s.startsWith("\xff\xd8\xff") ? "image/jpeg" : s.startsWith("\x89PNG") ? "image/png" : null;
}

/** Type of each stored file, by id. */
export const fileInfo = async (caseId: string): Promise<Record<string, string>> => Object.fromEntries((await db()`select id, mime from files where case_id = ${caseId}`).map((r) => [r.id, r.mime]));

/** Deletes the files and what was read from them. The timeline keeps only that they were deleted. */
export async function deletePapers(caseId: string, door: Door): Promise<number> {
  await ensureSchema();
  const count = await db().begin(async (sql) => {
    const gone = await sql`delete from files where case_id = ${caseId} returning id`;
    await sql`delete from events where case_id = ${caseId} and (body->>'type' = 'paper.read' or body ? 'fileId' or body->>'fromFiles' = 'true' or (body->>'type' = 'case.updated' and (body->>'fromPaper')::boolean))`;
    await sql`delete from chats where case_id = ${caseId} and from_files`;
    await sql`update cases set claim_number = null where id = ${caseId}`;
    await sql`update people set last_said = '' where case_id = ${caseId}`;
    return gone.length;
  });
  await addEvent(caseId, "Family", door, { type: "papers.deleted", count });
  return count;
}
