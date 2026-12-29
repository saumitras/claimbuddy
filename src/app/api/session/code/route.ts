import { z } from "zod";
import { indianMobile } from "@/lib/phone";
import { checkCode, sendCode, WAIT_SECONDS } from "@/lib/server/login";
import { showsCodes, smsLive, SmsRefused } from "@/lib/server/sms";
import { signIn } from "@/lib/server/who";

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const WHY = {
  wait: [`We just sent a code. Wait ${WAIT_SECONDS} seconds before asking for another.`, 429],
  phone_limit: ["This number has had too many codes today. Try again tomorrow.", 429],
  all_limit: ["Too many people have signed in today. Try again tomorrow, or open the sample claims.", 429],
} as const;

/** One place cannot ask for codes for many numbers. Caddy sets this header itself, so it cannot be made up. A mobile network puts many people behind one address, so this is not tight. */
const AN_HOUR = 30;
const asked = new Map<string, number[]>();
function tooMany(req: Request) {
  const ip = req.headers.get("x-forwarded-for"), from = ip?.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip, hour = Date.now() - 3_600_000;
  if (!from || process.env.NODE_ENV === "development") return false;
  if (asked.size > 5_000) asked.clear();
  const times = (asked.get(from) ?? []).filter((t) => t > hour);
  asked.set(from, [...times, Date.now()]);
  return times.length >= AN_HOUR;
}

/** Texts a code to this number. */
export async function POST(req: Request) {
  if (!smsLive() && !showsCodes()) return bad("Signing in is not open yet. You can open the sample claims.", 503);
  const input = z.object({ phone: z.string().max(30) }).safeParse(await req.json().catch(() => null));
  const phone = input.success ? indianMobile(input.data.phone) : null;
  if (!phone) return bad("Give a 10-digit Indian mobile number.");
  if (tooMany(req)) return bad("Too many codes were asked for from here. Try again in an hour.", 429);
  try {
    const r = await sendCode(phone);
    if (!r.sent) { const [text, status] = WHY[r.why]; return bad(text, status); }
    return Response.json({ wait: WAIT_SECONDS, ...(showsCodes() ? { test: r.code } : {}) });
  } catch (e) {
    if (e instanceof SmsRefused) return bad("We could not text this number. Check it and try again.");
    console.error("sign-in code failed:", (e as Error).message);
    return bad("We could not send the code just now. Try again in a minute.", 502);
  }
}

/** The code they got. A right one signs this browser in. */
export async function PUT(req: Request) {
  const input = z.object({ phone: z.string().max(30), code: z.string().max(12) }).safeParse(await req.json().catch(() => null));
  const phone = input.success ? indianMobile(input.data.phone) : null, code = input.success ? input.data.code.replace(/\D/g, "") : "";
  if (!phone || code.length !== 6) return bad("The code has 6 digits.");
  const r = await checkCode(phone, code);
  if (r !== "ok") return bad(r === "wrong" ? "That code is not right. Check the SMS and try again." : "That code no longer works. Ask for a new one.", 401);
  await signIn({ kind: "person", phone });
  return Response.json({ ok: true });
}
