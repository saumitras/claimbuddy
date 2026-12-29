import "server-only";
import { createHmac } from "node:crypto";
import type postgres from "postgres";
import { callsLeft, type CallsLeft } from "@/lib/case/limits";
import { db, ensureSchema } from "./db";
import { env } from "./env";

const claimKey = (caseId: string) => `claim:${caseId}`;
export const personKey = (what: "person" | "sms", phone: string) => `${what}:${createHmac("sha256", env("APP_SECRET")).update(`calls:${phone}`).digest("hex")}`;
const TODAY = "(now() at time zone 'Asia/Kolkata')::date";

async function read(sql: postgres.Sql | postgres.TransactionSql, caseId: string, by: string | null): Promise<CallsLeft> {
  const rows = await sql`select key, used from call_days where day = ${sql.unsafe(TODAY)} and key in ${sql([claimKey(caseId), ...(by ? [personKey("person", by)] : [])])}`;
  const used = (k: string) => (rows.find((r) => r.key === k)?.used as number | undefined) ?? 0;
  return callsLeft(used(claimKey(caseId)), by ? used(personKey("person", by)) : null);
}
/** Counts one more of something today. False once there have been more than `max`. */
export async function countToday(key: string, max: number): Promise<boolean> {
  const [r] = await db()`insert into call_days (key, day, used) values (${key}, ${db().unsafe(TODAY)}, 1) on conflict (key, day) do update set used = call_days.used + 1 returning used`;
  return r!.used <= max;
}
export async function callsLeftToday(caseId: string, by: string | null) { await ensureSchema(); return read(db(), caseId, by); }

/** Takes one call from today's limits. One at a time, so two taps cannot both take the last one. Null when there was one, or the limit that is used up. */
export async function takeCall(caseId: string, by: string | null): Promise<CallsLeft | null> {
  await ensureSchema();
  return db().begin(async (sql) => {
    await sql`select pg_advisory_xact_lock(hashtext('call_days'))`;
    const l = await read(sql, caseId, by);
    if (!l.left) return l;
    await sql`delete from call_days where day < ${sql.unsafe(TODAY)} - 1`;
    for (const key of [claimKey(caseId), ...(by ? [personKey("person", by)] : [])]) await sql`insert into call_days (key, day, used) values (${key}, ${sql.unsafe(TODAY)}, 1) on conflict (key, day) do update set used = call_days.used + 1`;
    return null;
  }) as Promise<CallsLeft | null>;
}
/** The call never went out, so it does not count. */
export async function giveBack(caseId: string, by: string | null) {
  await db()`update call_days set used = greatest(0, used - 1) where day = ${db().unsafe(TODAY)} and key in ${db()([claimKey(caseId), ...(by ? [personKey("person", by)] : [])])}`;
}
