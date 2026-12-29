import { describe, expect, it } from "vitest";
import type { Topic } from "@/lib/case/events";
import { AnswerInput, saysWrong } from "@/lib/desk/answer";
import { IS_IT_RIGHT, WHICH_IS_WRONG } from "@/lib/desk/script";
import { judgeCorrection, judgeReply } from "@/lib/server/sarvam";

/** The reply to "is all of this right?" and the detail it corrects. Written before the first run, all invented except the first. The voice model often leaves yes_or_no empty, so Prism has to hear it alone. */
const READ = "You received the request at 10:40 am. It is not approved yet. You will decide by 3:02 pm. The file is with: Kundan Mishra.";
const DETAILS: { topic: Topic; detail: string }[] = [{ topic: "owner", detail: "name of the person who has the file" }, { topic: "decision_by", detail: "time by which it will be decided" }, { topic: "received_at", detail: "time it was received" }, { topic: "decision", detail: "answer on whether it is approved" }];
const CASES: [string, "right" | "wrong" | Topic][] = [
  ["हाँ, सही है।", "right"], ["जी, बिल्कुल।", "right"], ["Haan theek hai.", "right"], ["Yes, correct.", "right"], ["हाँ हाँ, ठीक है, रखता हूँ।", "right"], ["ओके।", "right"], ["हाँ, हो जाएगा, टेंशन मत लीजिए।", "right"], ["जी, धन्यवाद।", "right"],
  ["नहीं, मेरा नाम कुंदन शर्मा है।", "owner"], ["नहीं, नाम गलत है।", "owner"], ["मेरा नाम मिश्रा नहीं, शर्मा है।", "owner"],
  ["Nahi, teen baje nahi, paanch baje bola tha.", "decision_by"], ["गलत है, मैंने कहा था चार बजे तक फैसला होगा।", "decision_by"], ["request ग्यारह बजे मिली थी, 10:40 पर नहीं।", "received_at"], ["नहीं, approve तो हो गया है।", "decision"],
  ["No, that's not right.", "wrong"], ["नहीं, यह सही नहीं है।", "wrong"],
];
describe("is all of this right?", () => {
  let right = 0;
  it.each(CASES)("%s", async (said, want) => {
    await new Promise((r) => setTimeout(r, 300));
    const [j, d] = await Promise.all([judgeReply("insurer", IS_IT_RIGHT, said), judgeCorrection("insurer", READ, IS_IT_RIGHT, said, DETAILS)]); expect(j).not.toBeNull();
    const got = d ?? (saysWrong(AnswerInput.parse({ call_token: "x".repeat(32), topic: "confirm", said }), j) ? "wrong" : "right");
    if (got === want) right++; else console.log(`WRONG wanted ${want}, got ${got} (${j!.answer} ${j!.confidence.toFixed(2)}): ${said}`);
    expect(got).toBe(want);
  });
  it.each([["Naam.", "owner"], ["नाम।", "owner"], ["टाइम गलत है, फैसले वाला।", "decision_by"], ["कुछ नहीं, सब ठीक है।", null]] as [string, Topic | null][])("which one: %s", async (said, want) => {
    expect(await judgeCorrection("insurer", READ, WHICH_IS_WRONG, said, DETAILS)).toBe(want);
  });
  it("prints the score", () => console.log(`Confirming: right ${right} of ${CASES.length}`));
});
