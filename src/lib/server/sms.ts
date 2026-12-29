import "server-only";
import { env } from "./env";

/**
 * SMS goes through Twilio. In test mode Twilio checks the request, sends nothing and charges nothing.
 * Real messages need SMS_MODE=live. Anything else is test, so a missing setting never costs money.
 */
export const smsLive = () => process.env.SMS_MODE?.trim() === "live";
/** In test mode the code has to be shown somewhere. Never on a real server: anyone could sign in as anyone. */
export const showsCodes = () => !smsLive() && process.env.NODE_ENV === "development";
/** Twilio's own sender for test mode. No phone has it. */
const TEST_FROM = "+15005550006";

export class SmsRefused extends Error {}

export async function sendSms(to: string, body: string): Promise<void> {
  const live = smsLive(), account = env(live ? "TWILIO_ACCOUNT_SID" : "TWILIO_TEST_ACCOUNT_SID");
  const [user, secret] = live ? [env("TWILIO_API_KEY"), env("TWILIO_API_SECRET")] : [account, env("TWILIO_TEST_AUTH_TOKEN")];
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Basic ${Buffer.from(`${user}:${secret}`).toString("base64")}` },
    body: new URLSearchParams({ To: to, From: live ? env("TWILIO_FROM") : TEST_FROM, Body: body }),
  });
  if (r.ok) return;
  const code = ((await r.json().catch(() => null)) as { code?: number } | null)?.code;
  // The number does not exist, cannot get SMS, or asked not to.
  if ([21211, 21610, 21612, 21614].includes(code ?? 0)) throw new SmsRefused();
  throw new Error(`Twilio refused an SMS: ${r.status}, code ${code ?? "unknown"}`);
}
