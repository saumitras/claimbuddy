import { readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { titleOf } from "@/lib/chat/papers";
import { readPaper, understand } from "@/lib/server/reader";

/** The papers of a hospital stay, each told apart from the ones it is easily confused with. */
const PAPERS = { "health-card-tpa.jpg": "health_card", "prescription-meena.jpg": "prescription", "xray-report-meena.jpg": "test_report", "receipt-meena.jpg": "receipt", "approval-letter-meena.jpg": "approval_letter", "operation-notes-sunita.jpg": "hospital_record", "final-bill.jpg": "final_bill", "discharge-summary.pdf": "discharge_summary", "rejection-letter.jpg": "rejection_letter", "health-card.jpg": "health_card" };
it.concurrent("reads each paper of a stay as what it is", async ({ expect }) => {
  const got = await Promise.all(Object.keys(PAPERS).map(async (f) => [f, await readPaper(readFileSync(`samples/${f}`), f.endsWith("pdf") ? "application/pdf" : "image/jpeg")] as const));
  for (const [f, p] of got) console.log(f, p.kind, `"${titleOf(p)}"`, JSON.stringify(p.fields), "unsure:", p.unsure.join(","));
  expect(Object.fromEntries(got.map(([f, p]) => [f, p.kind]))).toEqual(PAPERS);
  // What the sample stay in the app shows is what was really read.
  writeFileSync("samples/stay.json", JSON.stringify(Object.fromEntries(got.filter(([f]) => /meena|tpa/.test(f))), null, 1));
}, 100_000);

const SAID: [string, string, "stay" | "discharge" | "rejected" | null][] = [
  ["", "Papa ko agle hafte ghutne ke operation ke liye admit karna hai", "stay"], ["", "My mother is getting admitted tomorrow for cataract surgery", "stay"],
  ["", "मम्मी अस्पताल में भर्ती हैं, इलाज चल रहा है। मैं सारे papers यहाँ रखना चाहता हूँ", "stay"], ["", "I want to keep all hospital papers ready for insurance", "stay"],
  ["", "अम्मा को कल hospital में admit कराना है, insurance के लिए क्या करना होगा?", "stay"],
  ["", "Papa subah se discharge ke liye ready hain, insurance ka approval nahi aaya", "discharge"], ["", "அப்பா மருத்துவமனையில் இருக்கிறார், insurance approval இன்னும் வரவில்லை", "discharge"],
  ["", "My wife Anita Desai is at Sunrise Hospital, discharge stuck since 2 pm, insurer is Suraksha General", "discharge"],
  ["", "mummy ka claim reject ho gaya, unhone bola pehle se bimari thi", "rejected"], ["", "insurance wale paisa nahi de rahe, bol rahe hain waiting period hai", "rejected"],
  ["Which hospital is it?", "hospital ka naam Sanjeevani hai", null], ["", "claim number BHI/CL/26/558120 hai", null],
];
it.concurrent("tells a stay from a claim in trouble", async ({ expect }) => {
  const got = await Promise.all(SAID.map(async ([last, text]) => (await understand(last, text)).problem));
  SAID.forEach(([, t, want], i) => console.log(got[i] === want ? "ok  " : "MISS", t, got[i]));
  // Unsure is fine, because then we ask. A wrong answer is not.
  SAID.forEach(([, t, want], i) => expect([want, null], t).toContain(got[i]));
}, 60_000);
