import "server-only";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import readBefore from "../../../samples/read.json";
import stay from "../../../samples/stay.json";
import { EventBody, type CaseEvent, type Desk, type Door, type Topic } from "@/lib/case/events";
import type { Kind } from "@/lib/case/kind";
import { writeLetter } from "@/lib/claim/letters";
import type { Line } from "./calls";
import { db, ensureSchema } from "./db";

/**
 * Four sample claims anyone can open. The people, companies and desk replies are made up.
 * What the app read from the papers is the real result of reading them once, kept in samples/read.json and samples/stay.json.
 */
const read = { ...readBefore, papers: { ...readBefore.papers, ...stay } };
const MIN = 60_000, DAY = 24 * 60;
type File = keyof typeof read.papers;
type Row = { ago: number; door: Door; actor: string; body: EventBody };
type Said = { topic: Topic; ask: string; said: string; yes?: boolean; text?: string; at?: number; about?: boolean; kind?: "answered" | "gave_time" | "dodged" | "checking" };
type Sample = {
  id: string; kind: Exclude<Kind, "new">; patient: string; hospital: string; insurer: string; claim: string;
  /** Minutes since it began, and minutes after which it is made again so its times still make sense. */
  began: number; stale: number; build: (s: Builder) => void;
};

class Builder {
  rows: Row[] = [];
  files: { id: string; name: File }[] = [];
  calls: { id: string; desk: Desk; ago: number; seconds: number; lines: Line[] }[] = [];
  constructor(private now: number, private s: Sample) {}
  add(ago: number, door: Door, actor: string, body: EventBody) { this.rows.push({ ago, door, actor, body: EventBody.parse(body) }); }
  family(ago: number, text: string, voice = false) { this.add(ago, "whatsapp", "Family", { type: "message.received", text, voice }); }
  us(ago: number, text: string) { this.add(ago, "whatsapp", "ClaimBuddy", { type: "message.sent", text }); }
  paper(ago: number, name: File) {
    const id = randomUUID();
    this.files.push({ id, name });
    this.add(ago, "whatsapp", "Family", { type: "paper.read", fileId: id, paper: read.papers[name] as never });
    return id;
  }
  policy(ago: number, name: keyof typeof read.policies, fileId: string) {
    const p = read.policies[name];
    this.add(ago, "system", "ClaimBuddy", { type: "policy.read", fileId, pages: p.pages.length, clauses: p.clauses, rules: p.rules as never });
  }
  letter(ago: number, name: keyof typeof read.reasons, fileId: string) { this.add(ago, "system", "ClaimBuddy", { type: "letter.read", fileId, reasons: read.reasons[name] as never }); }
  call(ago: number, desk: Desk, seconds: number, said: Said[]) {
    const id = randomUUID(), hello: Line = { who: "agent", text: `Namaste. I am ClaimBuddy, an AI assistant calling for the family of ${this.s.patient}. ${said[0]!.ask}` };
    this.calls.push({ id, desk, ago, seconds, lines: said.flatMap((x, i): Line[] => [i ? { who: "agent", text: x.ask } : hello, { who: "desk", text: x.said }]) });
    this.add(ago, "call", "ClaimBuddy", { type: "call.placed", callId: id, desk });
    said.forEach((x, i) => this.add(ago - ((i + 1) * seconds) / 60 / (said.length + 1), "call", desk === "hospital" ? "Hospital desk" : "Insurer desk", {
      type: "call.answer", callId: id, desk, topic: x.topic, said: x.said, kind: x.kind ?? "answered", yes: x.yes ?? null, text: x.text ?? null,
      at: x.at === undefined ? null : new Date(this.now + x.at * MIN).toISOString(), timeBasis: x.at === undefined ? null : x.about ? "relative" : "clock", from: null,
    }));
    this.add(ago - seconds / 60, "system", "ClaimBuddy", { type: "call.ended", callId: id, desk, outcome: "talked", seconds });
  }
  events(): CaseEvent[] { return this.rows.map((r, i) => ({ id: i + 1, caseId: this.s.id, at: new Date(this.now - r.ago * MIN), actor: r.actor, door: r.door, body: r.body })); }
}

const SAMPLES: Sample[] = [
  {
    id: "5a3b1e00-0000-4000-8000-000000000001", kind: "discharge", patient: "Ramesh Kumar", hospital: "City Care Hospital, Pune", insurer: "Bharat Health Insurance", claim: "BHI/CL/26/558120", began: 300, stale: 20,
    build(s) {
      s.add(300, "whatsapp", "Family", { type: "case.opened", summary: "Papa is ready to go home since morning. The hospital says insurance approval is pending." });
      s.family(300, "Papa subah se discharge ke liye ready hain. Hospital bolta hai insurance ka approval nahi aaya. Koi kuch bata nahi raha.", true);
      s.us(299, "Main hospital aur insurer dono ko phone karke pata kar sakta hoon ki kiske paas ruka hai. Pehle health card aur bill ki photo bhejiye.");
      s.paper(296, "health-card.jpg"); s.paper(295, "final-bill.jpg");
      s.add(290, "whatsapp", "Family", { type: "calls.approved", desks: ["hospital", "insurer"], followUp: true });
      s.call(289, "hospital", 74, [
        { topic: "sent", ask: "Has the final discharge request been sent to the insurer?", said: "Haan, bhej diya hai subah hi.", yes: true },
        { topic: "sent_at", ask: "At what time was it sent?", said: "Lagbhag ek ghanta pehle bheja tha.", at: -349, about: true },
        { topic: "reference", ask: "What is the reference number?", said: "Reference number hai CCH 2291.", text: "CCH2291" },
      ]);
      s.call(287, "insurer", 58, [
        { topic: "received", ask: "Have you received the final discharge request?", said: "Nahi, hamare system mein koi final request nahi aayi hai.", yes: false },
        { topic: "resend_to", ask: "Where should the hospital send it again?", said: "Unko boliye portal par dobara upload karein.", text: "the insurer's portal" },
      ]);
      s.us(285, "Hospital kehta hai request bhej di hai, reference CCH2291. Insurer kehta hai unke paas nahi aayi. Hospital ko dobara bhejna hoga.");
      s.call(276, "hospital", 41, [{ topic: "resend", ask: "The insurer says it has not arrived. Can you send it again on their portal?", said: "Theek hai, abhi dobara upload kar diya.", yes: true, at: -276 }]);
      s.call(262, "insurer", 66, [
        { topic: "received", ask: "Has the final discharge request arrived now?", said: "Haan ji, ab aa gayi hai.", yes: true },
        { topic: "received_at", ask: "At what time did it arrive?", said: "Das minute pehle aayi hai.", at: -272, about: true },
        { topic: "waiting_for", ask: "Are you waiting for any paper?", said: "Nahi, sab papers hain.", yes: false },
        { topic: "decision_by", ask: "By what time will you decide?", said: "Do dhai ghante mein ho jayega.", at: -112, about: true, kind: "gave_time" },
      ]);
      s.us(260, "Insurer ke paas request aa gayi hai. Teen ghante ki ginti shuru ho gayi hai. Aapko kuch nahi bhejna hai.");
      s.add(108, "system", "ClaimBuddy", { type: "promise.missed", desk: "insurer", topic: "decision_by", dueAt: new Date(Date.now() - 112 * MIN).toISOString() });
      s.add(107.5, "whatsapp", "Family", { type: "hound.on" });
      s.call(107, "insurer", 71, [
        { topic: "decision", ask: "You told us it would be decided by now, and it was not. Has the claim been approved? We need a yes or a no.", said: "Abhi doctor dekh rahe hain, approval nahi hua.", yes: false },
        { topic: "decision_by", ask: "By what clock time will it be decided? The family needs a time, not \"soon\".", said: "Sir thoda time lagega, do ghante aur de dijiye.", at: 13, about: true, kind: "gave_time" },
        { topic: "owner", ask: "Who is handling this file? Please give the name.", said: "File Kavita ma'am ke paas hai, claims desk mein.", text: "Kavita, claims desk" },
      ]);
      s.us(105, "Hound mode chalu hai. Insurer ne apna time miss kiya, isliye maine phir se phone kiya aur sakhti se poocha. File Kavita, claims desk ke paas hai. Unhone do ghante aur maange hain. Us time ke turant baad main phir phone karunga.");
    },
  },
  {
    id: "5a3b1e00-0000-4000-8000-000000000002", kind: "rejected", patient: "Sunita Kumar", hospital: "City Care Hospital, Pune", insurer: "Bharat Health Insurance", claim: "BHI/CL/26/541907", began: 3 * DAY, stale: DAY,
    build(s) {
      const d = 3 * DAY;
      s.add(d, "whatsapp", "Family", { type: "case.opened", summary: "The insurer rejected the claim for gall stone surgery." });
      s.family(d, "Mummy ka claim reject ho gaya. Bol rahe hain ki bimari pehle se thi. Yeh sahi hai kya?", true);
      s.us(d - 1, "Rejection letter ki photo bhejiye. Main har wajah ko aapki policy se milaunga.");
      const letter = s.paper(d - 6, "rejection-letter.jpg"); s.letter(d - 6.3, "rejection-letter.jpg", letter);
      const policy = s.paper(d - 15, "policy-bharat.pdf"); s.policy(d - 15.2, "policy-bharat.pdf", policy);
      s.paper(d - 18, "discharge-summary.pdf"); s.letter(d - 18.2, "rejection-letter.jpg", letter);
      s.us(d - 19, "Pehli wajah kamzor hai. Policy ko 5 saal se zyada ho chuke hain. Doosri wajah ke liye operation theatre notes chahiye.");
      s.add(2 * DAY, "app", "Family", { type: "calls.approved", desks: ["insurer"] });
      s.call(2 * DAY - 1, "insurer", 97, [
        { topic: "reject_reason", ask: "Which clause of the policy is this rejection based on?", said: "Clause 4.1, pre-existing disease ka hai.", text: "clause 4.1" },
        { topic: "reject_proof", ask: "Which medical record shows that the illness began before the policy, and what is its date?", said: "Woh medical team ne likha hai, mere paas record nahi dikh raha.", kind: "dodged" },
        { topic: "reject_papers", ask: "The letter says this was not submitted: operation theatre notes. Is anything else missing from the file?", said: "Nahi, bas OT notes chahiye.", yes: false },
        { topic: "review", ask: "If the family writes to you with its answers, will the claim be reviewed again?", said: "Haan, aap likh kar bhejiye, dobara review hoga.", yes: true },
        { topic: "review_to", ask: "Where should the family send that letter?", said: "Grievance desk, Pune office ko bhej dijiye.", text: "the grievance desk, Pune office" },
        { topic: "review_by", ask: "Within how many days will they get a reply?", said: "Pandrah din mein jawab mil jayega.", at: 13 * DAY, about: true, kind: "gave_time" },
      ]);
      const made = 2 * DAY - 30, before = s.events();
      s.add(made, "app", "ClaimBuddy", { type: "letter.made", letterId: "sample-review", kind: "review", edited: false, fromFiles: true, text: writeLetter("review", { patientName: this.patient, hospitalName: this.hospital, insurerName: this.insurer, claimNumber: this.claim }, before, new Date(Date.now() - made * MIN)) });
    },
  },
  {
    id: "5a3b1e00-0000-4000-8000-000000000003", kind: "rejected", patient: "Imran Sheikh", hospital: "Lakeside Hospital, Nagpur", insurer: "Sahyadri General Insurance", claim: "SGI/26/20817", began: 5 * DAY, stale: DAY,
    build(s) {
      const d = 5 * DAY;
      s.add(d, "whatsapp", "Family", { type: "case.opened", summary: "The insurer rejected the claim for piles surgery." });
      s.family(d, "My claim for piles surgery was rejected. Should I fight it?");
      const letter = s.paper(d - 3, "rejection-letter-imran.jpg"), policy = s.paper(d - 7, "policy-sahyadri.pdf");
      s.policy(d - 7.2, "policy-sahyadri.pdf", policy); s.letter(d - 7.4, "rejection-letter-imran.jpg", letter);
      s.add(d - 9, "whatsapp", "Family", { type: "fact.told", key: "accident", value: "no" });
      s.us(d - 9.5, "The insurer looks right about this one. The two year wait for this surgery was not over. If you had health cover elsewhere before this policy, send it. Those months can count too.");
    },
  },
  {
    id: "5a3b1e00-0000-4000-8000-000000000004", kind: "stay", patient: "Meena Suresh Joshi", hospital: "City Care Hospital, Pune", insurer: "Bharat Health Insurance", claim: "SHK/CL/26/70418", began: 12 * DAY, stale: DAY,
    build(s) {
      const d = 12 * DAY;
      s.add(d, "app", "Family", { type: "case.opened", summary: "Aai needs a knee replacement at the end of the month. We want the papers ready for the insurance." });
      s.paper(d - 2, "health-card-tpa.jpg"); s.paper(d - 5, "prescription-meena.jpg");
      s.us(d - 6, "I will keep every paper of this hospital stay in one place. Tell the insurer early. The hospital's insurance desk can send the request.");
      s.paper(10 * DAY, "xray-report-meena.jpg"); s.paper(2.6 * DAY, "approval-letter-meena.jpg"); s.paper(0.8 * DAY, "receipt-meena.jpg");
      s.us(0.8 * DAY - 1, "4 of the 7 main papers are here. Next, please send the full policy, as a PDF.");
    },
  },
];

const g = globalThis as { __samples?: Promise<void>; __sampled?: boolean };

/** Makes the sample cases, or makes one again when its clock times have become too old to be believable. */
export function freshSamples(): Promise<void> {
  return (g.__samples ??= make().catch((e) => console.error("samples failed:", (e as Error).message)).finally(() => { g.__samples = undefined; }));
}

async function make() {
  await ensureSchema();
  const have = new Map((await db()`select id, created_at from cases where sample`).map((r) => [r.id as string, (r.created_at as Date).getTime()]));
  for (const s of SAMPLES) {
    const now = Date.now(), at = have.get(s.id);
    // Made once more after each start, so a new version of the app never shows an old sample.
    if (g.__sampled && at && now - at - s.began * MIN < s.stale * MIN) continue;
    const b = new Builder(now, s);
    s.build(b);
    const files = await Promise.all(b.files.map(async (f) => ({ ...f, mime: f.name.endsWith("pdf") ? "application/pdf" : "image/jpeg", data: await readFile(path.join(process.cwd(), "samples", f.name)) })));
    await db().begin(async (sql) => {
      await sql`select pg_advisory_xact_lock(4210)`;
      await sql`delete from cases where id = ${s.id} and sample`;
      await sql`insert into cases (id, title, kind, patient_name, hospital_name, insurer_name, claim_number, created_at, sample) values (${s.id}, ${`${s.patient}, ${s.insurer}`}, ${s.kind}, ${s.patient}, ${s.hospital}, ${s.insurer}, ${s.claim}, ${new Date(now - s.began * MIN)}, true)`;
      for (const f of files) await sql`insert into files (id, case_id, mime, data) values (${f.id}, ${s.id}, ${f.mime}, ${f.data})`;
      for (const c of b.calls) await sql`insert into calls (id, case_id, desk, phone, token, status, placed_at, ended_at, seconds, transcript)
        values (${c.id}, ${s.id}, ${c.desk}, 'sample', ${randomUUID()}, 'ended', ${new Date(now - c.ago * MIN)}, ${new Date(now - c.ago * MIN + c.seconds * 1000)}, ${c.seconds}, ${JSON.stringify(c.lines)}::text::jsonb)`;
      for (const e of b.events()) await sql`insert into events (case_id, at, actor, door, body) values (${s.id}, ${e.at}, ${e.actor}, ${e.door}, ${JSON.stringify(e.body)}::text::jsonb)`;
    });
  }
  g.__sampled = true;
}
