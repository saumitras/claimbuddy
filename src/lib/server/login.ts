import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { e164 } from "@/lib/phone";
import { db, ensureSchema } from "./db";
import { env } from "./env";
import { countToday, personKey, uncount } from "./limits";
import { sendSms } from "./sms";

/** Signing in: we text a code to the number, and whoever can read it owns the number. */
export const CODE_MINUTES = 10, WAIT_SECONDS = 30;
const TRIES = 5;
/** Each SMS costs money, and each new code is a new chance to guess. */
const A_DAY = { phone: 6, all: Number(process.env.SMS_A_DAY) || 300 };

const seal = (phone: string, code: string) => createHmac("sha256", env("APP_SECRET")).update(`code:${phone}:${code}`).digest("hex");

export type Sent = { sent: true; code: string } | { sent: false; why: "wait" | "phone_limit" | "all_limit" };
export async function sendCode(phone: string): Promise<Sent> {
  await ensureSchema();
  const code = String(randomInt(100_000, 1_000_000));
  await db()`delete from codes where expires_at < now()`;
  // One statement, so two taps cannot send two messages.
  const [mine] = await db()`
    insert into codes (phone, hash, expires_at) values (${phone}, ${seal(phone, code)}, now() + ${`${CODE_MINUTES} minutes`}::interval)
    on conflict (phone) do update set hash = excluded.hash, expires_at = excluded.expires_at, sent_at = now(), tries = 0
    where codes.sent_at < now() - ${`${WAIT_SECONDS} seconds`}::interval returning phone`;
  if (!mine) return { sent: false, why: "wait" };
  const drop = () => db()`delete from codes where phone = ${phone}`;
  if (!(await countToday(personKey("sms", phone), A_DAY.phone))) { await drop(); return { sent: false, why: "phone_limit" }; }
  if (!(await countToday("sms:all", A_DAY.all))) { await drop(); await uncount(personKey("sms", phone)); return { sent: false, why: "all_limit" }; }
  try { await sendSms(e164(phone), `${code} is your ClaimBuddy code. It works for ${CODE_MINUTES} minutes. Do not share it with anyone.`); }
  catch (e) { await drop(); await uncount(personKey("sms", phone), "sms:all"); throw e; }
  return { sent: true, code };
}

/** A right code works once. Five wrong ones use it up. */
export async function checkCode(phone: string, code: string): Promise<"ok" | "wrong" | "gone"> {
  await ensureSchema();
  // Counted before it is compared, so many guesses at once still get only five.
  const [r] = await db()`update codes set tries = tries + 1 where phone = ${phone} and expires_at > now() and tries < ${TRIES} returning hash, tries`;
  if (!r) return "gone";
  if (!timingSafeEqual(Buffer.from(r.hash), Buffer.from(seal(phone, code)))) return r.tries >= TRIES ? "gone" : "wrong";
  const [used] = await db()`delete from codes where phone = ${phone} and hash = ${r.hash} returning phone`;
  if (!used) return "gone";
  await db()`insert into people (phone) values (${phone}) on conflict do nothing`;
  return "ok";
}
