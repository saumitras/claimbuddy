import "server-only";
import type postgres from "postgres";
import type { EventBody } from "@/lib/case/events";
import { db, ensureSchema } from "./db";

export type Claim = { id: string; patient: string; others: number };
/**
 * What goes when this person's account goes. A claim nobody else can act on is deleted with it.
 * A claim another family member can act on stays with them.
 */
export async function whatGoes(phone: string, sql: postgres.Sql | postgres.TransactionSql = db()): Promise<{ gone: Claim[]; stays: Claim[] }> {
  await ensureSchema();
  const rows = await sql`
    select c.id, c.patient_name, m.role,
      (select count(*)::int from members o where o.case_id = c.id and o.phone <> m.phone) as others,
      (select count(*)::int from members o where o.case_id = c.id and o.phone <> m.phone and o.role = 'approve') as able
    from members m join cases c on c.id = m.case_id where m.phone = ${phone} and not c.sample order by c.created_at desc`;
  const claim = (r: (typeof rows)[number]): Claim => ({ id: r.id, patient: r.patient_name || "A claim without a name yet", others: r.others });
  const goes = (r: (typeof rows)[number]) => r.role === "approve" && r.able === 0;
  return { gone: rows.filter(goes).map(claim), stays: rows.filter((r) => !goes(r)).map(claim) };
}

export class OnACall extends Error {}
/** The claims that would go are not the ones the person was shown. */
export class NotAsShown extends Error {}
/** Deletes for good: the claims, their papers, calls and letters, the messages still waiting, and the person. */
export async function deleteAccount(phone: string, shown: string[]) {
  return db().begin(async (sql) => {
    // One at a time. Two people who share a claim must not each leave it to the other.
    await sql`select pg_advisory_xact_lock(hashtext('delete account'))`;
    const { gone, stays } = await whatGoes(phone, sql), ids = gone.map((c) => c.id);
    if (ids.length !== shown.length || ids.some((id) => !shown.includes(id))) throw new NotAsShown();
    if (ids.length) {
      const [busy] = await sql`select 1 from calls where case_id in ${sql(ids)} and status <> 'ended'`;
      if (busy) throw new OnACall();
      await sql`delete from cases where id in ${sql(ids)}`;
    }
    for (const c of stays) {
      const [m] = await sql`delete from members where case_id = ${c.id} and phone = ${phone} returning name`;
      const body: EventBody = { type: "member.removed", name: m?.name ?? "" };
      if (m) await sql`insert into events (case_id, actor, door, body) values (${c.id}, 'Family', 'app', ${JSON.stringify(body)}::text::jsonb)`;
    }
    await sql`delete from inbox where phone = ${phone}`;
    await sql`delete from codes where phone = ${phone}`;
    await sql`delete from people where phone = ${phone}`;
    return { deleted: ids.length };
  });
}
