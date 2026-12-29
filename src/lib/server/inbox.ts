import "server-only";
import { z } from "zod";
import { compose, CONSENT, FAILED, NO_CONSENT } from "@/lib/chat/reply";
import { db, ensureSchema } from "./db";
import { env } from "./env";
import { READABLE } from "./reader";
import { alone, empty, isBusy, person, respond, send, type Item, type Person } from "./talk";
import { download, showTyping, TooBig } from "./whatsapp";

/** Messages from WhatsApp. They are stored, given time to arrive together, and answered in talk.ts like messages from the app. */
const Media = z.object({ id: z.string(), caption: z.string().optional() });
const Message = z.object({
  id: z.string(), from: z.string().regex(/^\d{8,15}$/), type: z.string(),
  text: z.object({ body: z.string() }).optional(), audio: Media.optional(), image: Media.optional(), document: Media.optional(),
  interactive: z.object({ button_reply: z.object({ id: z.string() }).optional() }).optional(),
});
type Message = z.infer<typeof Message>;
const Hook = z.object({ entry: z.array(z.object({ changes: z.array(z.object({ value: z.object({ metadata: z.object({ phone_number_id: z.string() }).optional(), messages: z.array(z.unknown()).optional() }).loose() }).loose()) }).loose()) }).loose();

/** Nobody needs more than this in an hour, and each message costs money to read. */
const MAX_PER_HOUR = 80;
/** Meta can deliver a message twice, so each id is stored once. */
export async function receive(payload: unknown) {
  await ensureSchema();
  const hook = Hook.safeParse(payload);
  if (!hook.success) return;
  for (const { value } of hook.data.entry.flatMap((e) => e.changes)) {
    if (value.metadata?.phone_number_id !== env("WHATSAPP_PHONE_NUMBER_ID")) continue;
    for (const raw of value.messages ?? []) {
      const m = Message.safeParse(raw);
      // Someone who hides their number behind a WhatsApp username arrives without one. We cannot keep their claims apart yet, so say it in the log.
      if (!m.success) { console.warn("inbox: skipped a message we cannot place"); continue; }
      const { id, from } = m.data;
      const [{ n }] = (await db()`select count(*)::int as n from inbox where phone = ${from} and at > now() - interval '1 hour'`) as unknown as [{ n: number }];
      if (n >= MAX_PER_HOUR) { console.warn("inbox: too many messages from one number"); continue; }
      await db()`insert into people (phone, last_in) values (${from}, now()) on conflict (phone) do update set last_in = now()`;
      const [added] = await db()`insert into inbox (id, phone, body) values (${id}, ${from}, ${JSON.stringify(m.data)}::text::jsonb) on conflict do nothing returning id`;
      if (added) void showTyping(id).catch(() => {});
    }
  }
}

/** Photos sent together arrive as separate messages, so wait for a short quiet moment and take them as one batch. */
export async function workInbox() {
  await ensureSchema();
  const ready = await db()`
    select phone from inbox where state = 'new' group by phone
    having max(at) < now() - (case when bool_or(body->>'type' in ('image', 'document')) then interval '4 seconds' else interval '1 second' end)`;
  for (const { phone } of ready) if (!isBusy(phone)) void alone(phone, () => handle(phone).catch((e) => failed(phone, e))).catch((e) => console.error("inbox:", e.message));
}

/** Tries three times, then says so instead of going quiet. */
async function failed(phone: string, e: Error) {
  console.error("message handling failed:", e.message);
  const rows = await db()`update inbox set tries = tries + 1, at = now() + tries * interval '5 seconds', state = case when tries >= 2 then 'done' else state end, body = case when tries >= 2 then null else body end where phone = ${phone} and state = 'new' returning state`;
  // No rows left means it broke after the message was taken in, so there is nothing to try again.
  if (rows.length && !rows.some((r) => r.state === "done")) return;
  await send(await person(phone), FAILED, null, "whatsapp").catch(() => {});
}
const done = (ids: string[]) => db()`update inbox set state = 'done', body = null where id in ${db()(ids)}`;

async function fetchItem(m: Message): Promise<Item> {
  const tap = m.interactive?.button_reply?.id;
  if (tap) return { tap };
  if (m.text) return { text: m.text.body };
  try {
    if (m.audio) return { voice: await download(m.audio.id) };
    const file = m.image ?? m.document;
    if (!file) return { trouble: "unsupported" };
    const got = await download(file.id);
    return READABLE[got.mime] ? { file: got, caption: file.caption } : { trouble: "unsupported" };
  } catch (e) {
    if (e instanceof TooBig) return { trouble: "too_big" };
    throw e;
  }
}

async function handle(phone: string) {
  const p = await person(phone);
  const rows = await db()`select id, body from inbox where phone = ${phone} and state = 'new' order by at, id`;
  if (!rows.length) return;
  const messages = rows.map((r) => Message.parse(r.body)), ids = messages.map((m) => m.id);
  if (!p.consentAt) return consent(p, messages, ids, messages.flatMap((m) => m.interactive?.button_reply?.id ?? []));
  await respond(p, await Promise.all(messages.map(fetchItem)), { door: "whatsapp", taken: () => done(ids) });
}

/** Nothing is read, downloaded or sent to Sarvam before the person agrees. */
async function consent(p: Person, messages: Message[], ids: string[], buttons: string[]) {
  const typed = messages.length === 1 ? messages[0]!.text?.body.trim() : undefined;
  const yes = buttons.includes("consent:yes") || (!!p.askedAt && !!typed && /^(yes|ok|okay|haan|han|ha|ji|theek hai|हाँ|हां|जी|ठीक है)[\s.!।]*$/i.test(typed));
  if (yes) {
    await db()`update people set consent_at = now() where phone = ${p.phone}`;
    await done(ids);
    const held = await db()`update inbox set state = 'new', at = now() - interval '10 seconds' where phone = ${p.phone} and state = 'held' returning id`;
    // Their earlier messages are read on the next tick. If there were none, ask what happened.
    if (!held.length) await send(p, compose({ ...empty, now: new Date() }), null, "whatsapp");
    return;
  }
  if (buttons.includes("consent:no")) {
    await db()`update inbox set state = 'done', body = null where phone = ${p.phone} and state <> 'done'`;
    await db()`update people set asked_at = null where phone = ${p.phone}`;
    return send(p, NO_CONSENT, null, "whatsapp");
  }
  await db()`update inbox set state = 'held' where id in ${db()(ids)}`;
  if (p.askedAt && Date.now() - p.askedAt.getTime() < 10 * 60_000) return;
  await send(p, CONSENT, null, "whatsapp");
  await db()`update people set asked_at = now() where phone = ${p.phone}`;
}
