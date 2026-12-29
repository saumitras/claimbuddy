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
  // The sender is a name such as ClaimBuddy, a Twilio number, or a Twilio messaging service (MG...).
  const from = live ? env("TWILIO_FROM") : TEST_FROM, sender: Record<string, string> = /^MG[0-9a-f]{32}$/i.test(from) ? { MessagingServiceSid: from } : { From: from };
  const [user, secret] = live ? [env("TWILIO_API_KEY"), env("TWILIO_API_SECRET")] : [account, env("TWILIO_TEST_AUTH_TOKEN")];
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Basic ${Buffer.from(`${user}:${secret}`).toString("base64")}` },
    body: new URLSearchParams({ To: to, ...sender, Body: body }),
  });
  if (r.ok) return;
  const code = ((await r.json().catch(() => null)) as { code?: number } | null)?.code;
  // The number does not exist, cannot get SMS, or asked not to.
  if ([21211, 21610, 21612, 21614].includes(code ?? 0)) throw new SmsRefused();
  throw new Error(`Twilio refused an SMS: ${r.status}, code ${code ?? "unknown"}. ${FIX[code ?? 0] ?? ""}`.trim());
}
/** What the owner of the Twilio account has to change. Only for our own log. */
const FIX: Record<number, string> = {
  20003: "The account SID, API key or secret is wrong.",
  21408: "Turn on India: Messaging > Settings > Geo permissions.",
  21608: "The account can only text numbers it has verified. Upgrade it and finish its compliance profile.",
  21606: "TWILIO_FROM is not a sender of this account.", 21212: "TWILIO_FROM is not a valid sender.",
};
