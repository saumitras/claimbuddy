/** Who is signed in. The cookie holds this, an end date and a signature, so it cannot be made up or changed. */
export const COOKIE = "cb_session";
export type Who =
  /** The passcode. Sees every case. */
  | { kind: "team" }
  /** Signed in with a code sent to their phone. Sees only the cases they belong to. */
  | { kind: "person"; phone: string; /** When this session was made. Set when a cookie is read. */ since?: number }
  /** Looking around without signing in. Sees only the invented sample cases, and changes nothing. */
  | { kind: "guest" };

const DAYS = { team: 30, person: 30, guest: 1 } as const;

async function hmac(text: string) {
  const enc = new TextEncoder();
  const secret = process.env.APP_SECRET;
  if (!secret) throw new Error("Missing setting: APP_SECRET");
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Buffer.from(await crypto.subtle.sign("HMAC", key, enc.encode(text))).toString("base64url");
}
function same(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
// Changing the passcode signs the team out.
const sign = (body: string, kind: string) => hmac(`session:${kind === "team" ? process.env.APP_PASSCODE : ""}:${body}`);

export async function makeSession(who: Who, now = Date.now()) {
  const maxAge = DAYS[who.kind] * 86_400;
  const body = Buffer.from(JSON.stringify({ ...who, since: undefined, until: now + maxAge * 1000 })).toString("base64url");
  return { value: `${body}.${await sign(body, who.kind)}`, maxAge };
}
export async function readSession(v: string | undefined, now = Date.now()): Promise<Who | null> {
  const [body, sig, extra] = (v ?? "").split(".");
  if (!body || !sig || extra !== undefined) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString()) as { kind?: string; phone?: unknown; until?: unknown };
    if (typeof s.kind !== "string" || !same(await sign(body, s.kind), sig) || typeof s.until !== "number" || s.until < now) return null;
    if (s.kind === "person") return typeof s.phone === "string" ? { kind: "person", phone: s.phone, since: s.until - DAYS.person * 86_400_000 } : null;
    return s.kind === "team" || s.kind === "guest" ? { kind: s.kind } : null;
  } catch { return null; }
}
export const validPasscode = async (v: string) => !!process.env.APP_PASSCODE && same(await hmac(process.env.APP_PASSCODE), await hmac(v.trim()));
