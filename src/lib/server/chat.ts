import "server-only";
import { callNeeds, type CallNeed } from "@/lib/case/calling";
import { BUTTON } from "@/lib/chat/reply";
import { db, ensureSchema } from "./db";

/** The conversation as the chat page shows it. No phone number is in it. */
export type ChatLine = { id: number; at: string; mine: boolean; kind: "text" | "voice" | "paper"; text: string; caseId: string | null; buttons: { id: string; title: string; /** The same in English, when the button is in another language. */ en?: string }[]; fileId: string | null; image: boolean };
export type ChatClaim = { id: string; name: string; /** What is missing before the insurer can be phoned. */ need: CallNeed | null; calling: boolean; hound: boolean };
export type Chat = { claims: ChatClaim[]; current: string | null; lines: ChatLine[] };

const ENGLISH = new Map(Object.values(BUTTON).map((b) => [b.id, b.en]));
const withEnglish = (b: { id: string; title: string }) => { const en = ENGLISH.get(b.id); return en && !b.title.includes(en) ? { ...b, en } : b; };

export async function getChat(phone: string): Promise<Chat> {
  await ensureSchema();
  const [rows, claims, [p]] = await Promise.all([
    db()`select chats.*, files.mime from chats left join files on files.id = chats.file_id where phone = ${phone} and not cleared order by chats.id desc limit 100`,
    db()`select c.id, c.patient_name, c.kind, c.hospital_name, c.insurer_name, c.hound_phone is not null as hound,
      exists (select 1 from events e where e.case_id = c.id and e.body->>'type' = 'paper.read' and e.body->'paper'->>'kind' = 'rejection_letter') as letter,
      (exists (select 1 from calls where case_id = c.id and status <> 'ended') or exists (select 1 from call_queue where case_id = c.id)) as calling
      from cases c join members m on m.case_id = c.id where m.phone = ${phone} and m.role = 'approve' and not c.sample order by c.created_at desc limit 50`,
    db()`select case_id from people where phone = ${phone}`,
  ]);
  const KIND = { new: "new claim", stay: "hospital stay", discharge: "stuck at discharge", rejected: "rejected" } as Record<string, string>;
  return {
    claims: claims.map((c) => ({ id: c.id, name: `${c.patient_name || "No name yet"}, ${KIND[c.kind]}`, need: callNeeds({ kind: c.kind, hospital: c.hospital_name, insurer: c.insurer_name, letter: c.letter }), calling: c.calling, hound: c.hound })),
    current: claims.some((c) => c.id === p?.case_id) ? p!.case_id : null,
    lines: rows.reverse().map((r) => ({ id: Number(r.id), at: r.at.toISOString(), mine: r.mine, kind: r.kind, text: r.text, caseId: r.case_id, buttons: r.buttons.map(withEnglish), fileId: r.file_id, image: !!r.mime?.startsWith("image/") })),
  };
}
/** Forgets the conversation. Claims, papers and what the desks said stay with the claim. The next message starts afresh. */
export async function clearChat(phone: string) {
  await ensureSchema();
  await db().begin(async (sql) => {
    await sql`update people set case_id = null, last_said = '' where phone = ${phone}`;
    await sql`update chats set cleared = true, text = '', language = null, buttons = '[]', file_id = null, case_id = null where phone = ${phone} and mine and at > now() - interval '1 hour'`;
    await sql`delete from chats where phone = ${phone} and not (cleared and at > now() - interval '1 hour')`;
    await sql`select pg_notify('case_events', ${`chat:${phone}`})`;
  });
}
export async function lineOf(phone: string, id: string) {
  if (!/^\d{1,15}$/.test(id)) return null;
  const [r] = await db()`select text, language from chats where id = ${id} and phone = ${phone} and not mine`;
  return r ? { text: r.text as string, language: r.language as string | null } : null;
}
