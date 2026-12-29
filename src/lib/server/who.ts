import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { COOKIE, makeSession, readSession, type Who } from "@/lib/gate";
import { db, ensureSchema } from "./db";

export const whoami = cache(async (): Promise<Who | null> => {
  const who = await readSession((await cookies()).get(COOKIE)?.value);
  return who && (await stillIn(who)) ? who : null;
});
/** A person's session ends when they delete their account, or sign out their other devices. */
export async function stillIn(who: Who): Promise<boolean> {
  if (who.kind !== "person") return true;
  await ensureSchema();
  const [r] = await db()`select signed_out_before as cut from people where phone = ${who.phone}`;
  return !!r && !(r.cut && (who.since ?? 0) < (r.cut as Date).getTime());
}
export async function signOutOthers(phone: string) {
  const now = new Date();
  await db()`update people set signed_out_before = ${now} where phone = ${phone}`;
  const { value, maxAge } = await makeSession({ kind: "person", phone }, now.getTime());
  await setCookie(value, maxAge);
}

export async function signIn(who: Who) {
  const { value, maxAge } = await makeSession(who);
  await setCookie(value, maxAge);
}
async function setCookie(value: string, maxAge: number) {
  (await cookies()).set(COOKIE, value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge });
}

export type Access = "approve" | "view";
/** What this person may do with this case. Null means they may not even know it exists. */
export async function accessTo(who: Who | null, caseId: string): Promise<Access | null> {
  if (!who || !/^[0-9a-f-]{36}$/i.test(caseId)) return null;
  await ensureSchema();
  const [c] = await db()`select sample from cases where id = ${caseId}`;
  if (!c) return null;
  if (c.sample) return who.kind === "person" ? null : "view";
  if (who.kind === "team") return "approve";
  if (who.kind === "guest" || !(await stillIn(who))) return null;
  const [m] = await db()`select role from members where case_id = ${caseId} and phone = ${who.phone}`;
  return m ? (m.role as Access) : null;
}

/** For API routes: a refusal to send back, or null to go on. */
export async function refuse(caseId: string, need: Access): Promise<Response | null> {
  const has = await accessTo(await whoami(), caseId);
  if (!has) return Response.json({ error: "This case does not exist." }, { status: 404 });
  if (need === "approve" && has !== "approve") return Response.json({ error: "You can look at this case, but not change it." }, { status: 403 });
  return null;
}

export type Me = { name: string; agreed: boolean };
export const profile = cache(async (phone: string): Promise<Me> => {
  await ensureSchema();
  const [r] = await db()`select name, consent_at from people where phone = ${phone}`;
  return { name: r?.name ?? "", agreed: !!r?.consent_at };
});
/** Nothing is read before the person agrees, on WhatsApp or here. */
export async function notAgreed(): Promise<Response | null> {
  const who = await whoami();
  return who?.kind === "person" && !(await profile(who.phone)).agreed ? Response.json({ error: "Tell us your name and agree first. Open the first page." }, { status: 403 }) : null;
}
/** One yes counts for WhatsApp and the website. What they sent on WhatsApp while we waited is read now. */
export async function agree(phone: string, name: string) {
  await ensureSchema();
  // Claims show the old name, unless a relative wrote their own word for this person, like "Papa".
  await db()`update members m set name = ${name} from people p where p.phone = ${phone} and m.phone = p.phone and m.name in (p.name, '')`;
  await db()`insert into people (phone, name, consent_at) values (${phone}, ${name}, now()) on conflict (phone) do update set name = excluded.name, consent_at = coalesce(people.consent_at, now())`;
  await db()`update inbox set state = 'new' where phone = ${phone} and state = 'held'`;
}
