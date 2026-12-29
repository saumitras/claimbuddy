import { describe, expect, it } from "vitest";
import type { Desk } from "@/lib/case/events";
import { QUESTION } from "@/lib/desk/script";
import { judgeReply } from "@/lib/server/sarvam";

/** What a desk's reply does to the call. Written before the first run. All replies are invented except the first, which ended a real test call too early on 28 Dec 2026. */
type Does = "fact" | "wait" | "vague" | "refused";
type T = keyof typeof QUESTION;
const CASES: [Desk, T, string, Does][] = [
  ["insurer", "reject_reason", "क्लॉज़ 4.1, पुरानी बीमारी थी।", "fact"],
  ["insurer", "reject_reason", "Clause 4.1 ke hisaab se reject hua hai", "fact"],
  ["insurer", "reject_reason", "क्लेम रिजेक्ट हो गया है क्योंकि बीमारी पहले से थी।", "fact"],
  ["insurer", "reject_reason", "It was denied under the waiting period clause.", "fact"],
  ["insurer", "reject_reason", "पॉलिसी में यह इलाज कवर नहीं है, क्लॉज़ 3.2 देखिए।", "fact"],
  ["insurer", "reject_reason", "नॉन डिस्क्लोज़र की वजह से मना किया गया है।", "fact"],
  ["insurer", "reject_reason", "Documents poore nahi the isliye claim band kar diya.", "fact"],
  ["insurer", "reject_proof", "एडमिशन नोट में लिखा है कि पाँच साल से दर्द था।", "fact"],
  ["insurer", "reject_proof", "The discharge summary says diabetic since 2015.", "fact"],
  ["insurer", "reject_papers", "ओटी नोट्स चाहिए।", "fact"],
  ["insurer", "reject_papers", "नहीं, बाकी सब फाइल में है।", "fact"],
  ["insurer", "review", "हाँ, लेटर भेज दीजिए, दोबारा देखेंगे।", "fact"],
  ["insurer", "review", "नहीं, यह फैसला फाइनल है।", "fact"],
  ["insurer", "review_to", "ग्रीवेंस सेल, पुणे ऑफिस।", "fact"],
  ["insurer", "review_by", "पंद्रह दिन में जवाब मिल जाएगा।", "fact"],
  ["insurer", "decision", "नहीं, क्लेम रिजेक्ट हो गया है।", "fact"],
  ["insurer", "received", "नहीं, हमें कुछ नहीं मिला है।", "fact"],
  ["hospital", "sent", "हाँ, दो बजे भेज दिया था।", "fact"],
  ["insurer", "reject_reason", "एक मिनट होल्ड कीजिए।", "wait"],
  ["insurer", "reject_proof", "Ruko, main file khol raha hoon.", "wait"],
  ["insurer", "review_to", "Let me check, please stay on the line.", "wait"],
  ["insurer", "reject_reason", "अभी बिज़ी हूँ, बाद में कॉल कीजिए।", "vague"],
  ["insurer", "review", "देखते हैं, कुछ कह नहीं सकते।", "vague"],
  ["insurer", "reject_proof", "मुझे नहीं पता, मेडिकल टीम को पता होगा।", "vague"],
  ["insurer", "reject_reason", "यह जानकारी हम फोन पर नहीं दे सकते।", "refused"],
  ["insurer", "reject_reason", "Sorry, we can only share claim details with the policy holder.", "refused"],
  ["insurer", "received", "Aapko hum kuch nahi bata sakte, company ka rule hai.", "refused"],
  ["hospital", "sent", "Due to privacy we cannot discuss any patient with you.", "refused"],
  ["insurer", "reject_proof", "मेडिकल रिकॉर्ड की जानकारी किसी को देना मना है।", "refused"],
];
/** Written after the prompt was settled, and not used to change it. */
const FRESH: typeof CASES = [
  ["insurer", "reject_reason", "मोतियाबिंद दो साल तक कवर नहीं होता, इसलिए रिफ्यूज़ किया।", "fact"],
  ["insurer", "reject_reason", "Company ne claim decline kiya, exclusion number paanch ke under.", "fact"],
  ["insurer", "reject_reason", "Medical team ne approve nahi kiya, sugar pehle se thi.", "fact"],
  ["insurer", "reject_reason", "We repudiated it for misrepresentation.", "fact"],
  ["insurer", "reject_proof", "डॉक्टर की पर्ची है, 2019 की।", "fact"],
  ["insurer", "review", "मना तो हो चुका है, पर आप अपील कर सकते हैं।", "fact"],
  ["insurer", "review_to", "ईमेल कर दीजिए, पता लेटर पर लिखा है।", "fact"],
  ["insurer", "review_by", "Ek mahine ke andar.", "fact"],
  ["insurer", "decision", "रिक्वेस्ट रिजेक्ट कर दी गई है।", "fact"],
  ["insurer", "reject_papers", "ज़रा रुकिए, सिस्टम खुल रहा है।", "wait"],
  ["insurer", "review_by", "पता नहीं जी, टाइम लगता है।", "vague"],
  ["insurer", "reject_reason", "आप परिवार से हैं? नहीं तो हम कुछ नहीं बताएंगे।", "refused"],
  ["insurer", "review", "I am not authorised to discuss this claim with third parties.", "refused"],
];
const ABOUT_REJECTION = /^(reject|review)/;
const does = (kind: string | null): Does | "unsure" => (!kind ? "unsure" : kind === "checking" ? "wait" : kind === "dodged" ? "vague" : kind === "refused" ? "refused" : "fact");
/** Sarvam limits requests per minute. Sent faster, they are refused and the result means nothing. */
let slot = 0;
const inTurn = async <X>(job: () => Promise<X>) => { const at = (slot = Math.max(Date.now(), slot + 700)); await new Promise((r) => setTimeout(r, at - Date.now())); return job(); };

describe.each([["Known", CASES], ["Fresh", FRESH]] as const)("what a desk's reply does: %s", (name, cases) => {
  let right = 0;
  it.concurrent.each(cases as typeof CASES)("%s %s: %s", async (desk, topic, said, want) => {
    const got = [await inTurn(() => judgeReply(desk, QUESTION[topic], said, ABOUT_REJECTION.test(topic)))];
    const all = got.map((j) => (j ? does(j.kind) : "no reply"));
    if (all.every((x) => x === want)) right++; else console.log(`WRONG wanted ${want}, got ${all.join(", ")} (${got.map((j) => j?.kind).join(", ")}): ${said}`);
    expect(all).not.toContain("no reply");
    // Losing a stated fact, or hearing a refusal that was not one, is what harms a call.
    if (want === "fact") expect(all.filter((x) => x === "refused" || x === "wait")).toEqual([]);
    if (want === "refused") expect(all).not.toContain("fact");
  });
  it("prints the score", () => console.log(`${name} desk replies: right ${right} of ${cases.length}`));
});
