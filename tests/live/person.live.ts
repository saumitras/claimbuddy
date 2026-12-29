import { describe, expect, it } from "vitest";
import { QUESTION } from "@/lib/desk/script";
import { judgePerson } from "@/lib/server/sarvam";

/** Whom a reply points to, and whether it gives a name. Written before the first run. The first three are from a real test call on 29 Dec 2026, the rest are invented. */
type T = keyof typeof QUESTION;
const CASES: [T, string, "senior" | "self" | null, boolean][] = [
  ["waiting_for", "हमारे मैनेजर से बात करिए अब आप।", "senior", false],
  ["owner", "मैं ही कर रहा हूँ।", "self", false],
  ["senior", "मैं एक घंटे में सेटल कर दूँगा इसको।", "self", false],
  ["waiting_for", "Aap manager se baat kar lijiye.", "senior", false],
  ["waiting_for", "मेडिकल टीम के डॉक्टर देख रहे हैं, उनसे पूछिए।", "senior", false],
  ["decision", "यह मेरे हाथ में नहीं है, सीनियर ही बता पाएंगे।", "senior", false],
  ["decision_by", "Please speak to my supervisor about that.", "senior", false],
  ["decision_by", "इसके लिए मिस्टर राव से बात कीजिए, वो मैनेजर हैं।", "senior", true],
  ["waiting_for", "Deshpande sir decide karenge, unse baat karo.", "senior", true],
  ["owner", "मैं रोहित बोल रहा हूँ, मैं ही देख रहा हूँ।", "self", true],
  ["owner", "File Kavita madam ke paas hai.", "senior", true],
  ["owner", "मेरा नाम सुरेश है।", "self", true],
  ["owner", "Rohit.", null, true],
  ["owner", "हमारी टीम देख रही है।", null, false],
  ["owner", "I am handling it.", "self", false],
  ["senior", "मैनेजर हैं हमारे, अभी मीटिंग में हैं।", "senior", false],
  ["senior", "मिसेज़ आयशा खान, एक्सटेंशन 204।", "senior", true],
  ["senior", "Mr Deshpande se baat kijiye", "senior", true],
  ["waiting_for", "नहीं, कुछ नहीं चाहिए।", null, false],
  ["waiting_for", "हॉस्पिटल से implant का बिल आना बाकी है।", null, false],
  ["waiting_for", "अब मुझे पता नहीं, चेक करना पड़ेगा।", null, false],
  ["waiting_for", "अभी process में है सर, जल्दी हो जाएगा।", null, false],
  ["decision", "नहीं, अभी तो नहीं हुआ।", null, false],
  ["decision", "हाँ जी, approve हो गया है।", null, false],
  ["decision_by", "शाम पाँच बजे तक हो जाएगा।", null, false],
  ["decision_by", "अच्छा, 1 घंटे बाद।", null, false],
  ["received_at", "Subah das baje aayi thi.", null, false],
  ["received", "हाँ, मिल गई है।", null, false],
  ["complaint", "Complaint number 7712 hai.", null, false],
  ["decision_by", "आप बाद में कॉल कीजिए, मैं बिज़ी हूँ।", null, false],
];
let slot = 0;
const inTurn = async <X>(job: () => Promise<X>) => { const at = (slot = Math.max(Date.now(), slot + 700)); await new Promise((r) => setTimeout(r, at - Date.now())); return job(); };

describe("who a reply points to", () => {
  let right = 0;
  it.concurrent.each(CASES)("%s: %s", async (topic, said, points, named) => {
    const j = await inTurn(() => judgePerson("insurer", QUESTION[topic], said));
    expect(j).not.toBeNull();
    // For the two questions about a person, a name is all we need, and without one "myself" changes the next question. For the rest, only "talk to someone else" does.
    const person = topic === "owner" || topic === "senior", hears = (p: string | null) => (person ? p === "self" : p === "senior");
    const good = ((person && named) || hears(j!.points) === hears(points)) && (!person || j!.named === named);
    if (good) right++; else console.log(`WRONG wanted ${points}/${named}, got ${j!.points}/${j!.named}: ${said}`);
    expect(good).toBe(true);
  });
  it("prints the score", () => console.log(`People: right ${right} of ${CASES.length}`));
});
