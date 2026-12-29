import type { CaseEvent, FactKey } from "@/lib/case/events";
import { papersIn } from "@/lib/case/status";
import { differentPerson, type Field } from "@/lib/chat/papers";
import { say, type Say } from "@/lib/chat/say";
import { addMonths, formatDate, inYears, monthsBetween, parseDate, parseRupees, rupees } from "./dates";
import { mayBe } from "./match";
import { keySentence, onePeriod, roomLimit, type Clause, type PolicyRule, type ReasonKind, type Rule } from "./policy";

export const REASON_NAME: Record<ReasonKind, string> = {
  not_declared: "Illness not declared", ped_waiting: "Waiting period, earlier illness", specific_waiting: "Waiting period, listed illness",
  papers_missing: "Missing papers", room_rent: "Room rent limit", other: "Another reason",
};

export type Verdict = "strong" | "arguable" | "missing_paper" | "need_answer" | "need_policy" | "cannot_check" | "insurer_right";
export const VERDICT: Record<Verdict, Say> = {
  strong: say("Strong case", "आपका पक्ष मज़बूत है"), arguable: say("You can argue this", "इस पर बात रखी जा सकती है"), missing_paper: say("Missing a paper", "एक paper बाकी है"),
  need_answer: say("We need an answer from you", "आपसे एक जवाब चाहिए"), need_policy: say("Needs the policy", "Policy चाहिए"),
  cannot_check: say("We cannot check this one", "यह हम नहीं जाँच सकते"), insurer_right: say("The insurer looks right", "Insurer सही लगता है"),
};

/** The regulator's rule we rely on, in our words, with where it is written. */
export const RULEBOOK = {
  moratorium: { text: "After 60 months of continuous cover, an insurer cannot refuse a claim by saying something was not declared. The only exception is proven fraud.", from: "IRDAI master circular on health insurance, 29 May 2024, paragraph 13" },
  papers: { text: "The insurer has to collect the claim papers it needs from the hospital, not from the family.", from: "IRDAI master circular on health insurance, 29 May 2024, paragraph 17(c)" },
  review: { text: "A claim can be refused only after the insurer's review committee approves it, and the family must be told the exact policy term.", from: "IRDAI master circular on health insurance, 29 May 2024, paragraph 17(a) and (b)" },
  threeHours: { text: "The insurer has three hours to give final approval, from when it receives the hospital's discharge request. After that, the insurer pays any extra amount the hospital charges.", from: "IRDAI master circular on health insurance, 29 May 2024, paragraph 16" },
  ombudsman: { text: "If the insurer refuses again, or does not reply within one month, the family can go to the Insurance Ombudsman within one year. It is free, and no lawyer is needed.", from: "Council for Insurance Ombudsmen, questions and answers" },
} as const;
export type RuleRef = keyof typeof RULEBOOK;
export const MORATORIUM_MONTHS = 60;

export type Known<T> = { value: T; text: string; from: "family" | { fileId: string; field: Field } };
export type ClaimFacts = {
  admitted: Known<Date> | null; coveredSince: Known<Date> | null; letterDate: Known<Date> | null; diagnosis: Known<string> | null; declared: Known<string> | null;
  sumInsured: Known<number> | null; roomPerDay: Known<number> | null; claimed: Known<number> | null; admittedDays: number | null;
  hadBefore: "yes" | "no" | "not_sure" | null; accident: "yes" | "no" | null; extraCharges: number | null;
  /** Papers the family has sent to answer "this is missing", by the insurer's own name for them. */
  proofs: Record<string, string>;
  /** A paper already in the claim that may be the one with this name. */
  suggest: (name: string) => { fileId: string; title: string } | null;
};
export type Ask = { key: FactKey; type: "date" | "yes_no" | "yes_no_unsure" | "money"; question: Say };
export type Check = {
  kind: ReasonKind; words: string; clauseQuoted: string | null; verdict: Verdict;
  why: Say; todo: Say; quotes: { rule: Rule | "quoted"; clause: Clause; key: string }[]; rules: RuleRef[];
  /** What the numbers were, so anyone can follow the sum. */
  working: { label: string; value: string }[];
  ask: Ask | null; papers: { name: string; fileId: string | null; /** One of their own papers that looks like the one that is missing. They say if it is. */ maybe?: { fileId: string; title: string } | null }[]; theySay: string[];
};

const told = (events: CaseEvent[], key: FactKey) => events.findLast((e) => e.body.type === "fact.told" && e.body.key === key)?.body as { value: string } | undefined;

/** Bills and summaries that name a different patient from the rejection letter. A policy may name another member of the family, so it is not judged here. */
export function othersPapers(events: CaseEvent[]): Record<string, string> {
  const papers = papersIn(events), who = papers.find((p) => p.paper.kind === "rejection_letter")?.paper.fields.patient_name;
  return Object.fromEntries(papers.flatMap(({ fileId, paper: { kind, fields } }) => (who && fields.patient_name && /^(final_bill|discharge_summary|prescription|test_report|receipt|approval_letter|hospital_record)$/.test(kind) && differentPerson(who, fields.patient_name) ? [[fileId, fields.patient_name]] : [])));
}

export function claimFacts(events: CaseEvent[]): ClaimFacts {
  const others = othersPapers(events), papers = papersIn(events).filter((p) => !others[p.fileId]);
  /** The first paper that carries it, best source first. Unclear readings are left out until the family confirms them. */
  const get = <T,>(field: Field, parse: (s: string) => T | null, order: string[] = [], only = false): Known<T> | null => {
    const sorted = papers.filter((p) => !only || order.includes(p.paper.kind)).sort((a, b) => (order.indexOf(a.paper.kind) + 1 || 99) - (order.indexOf(b.paper.kind) + 1 || 99));
    for (const { fileId, paper } of sorted) {
      const text = paper.fields[field];
      if (!text || paper.unsure.includes(field)) continue;
      const value = parse(text);
      if (value !== null) return { value, text, from: { fileId, field } };
    }
    return null;
  };
  const own = <T,>(key: FactKey, parse: (s: string) => T | null): Known<T> | null => { const t = told(events, key); const v = t && parse(t.value); return t && v !== null && v !== undefined ? { value: v, text: t.value, from: "family" } : null; };
  const word = (s: string) => s || null;
  const care = ["discharge_summary", "final_bill", "rejection_letter"];
  const admitted = get("admitted_on", parseDate, care) ?? own("admitted_on", parseDate);
  const left = get("discharged_on", parseDate, care) ?? get("bill_date", parseDate, care);
  const proofs: Record<string, string> = {};
  for (const e of events) if (e.body.type === "paper.have") proofs[e.body.name.toLowerCase()] = e.body.fileId;
  const no = new Set(events.flatMap((e) => (e.body.type === "paper.not" ? [`${e.body.name.toLowerCase()} ${e.body.fileId}`] : [])));
  const suggest = (name: string) => mayBe(name, papers.filter((p) => !no.has(`${name.toLowerCase()} ${p.fileId}`)));
  const pick = (key: FactKey) => told(events, key)?.value ?? null;
  return {
    admitted, letterDate: get("letter_date", parseDate, ["rejection_letter"]),
    coveredSince: get("covered_since", parseDate, ["policy", "health_card"]) ?? own("covered_since", parseDate),
    diagnosis: get("diagnosis", word, ["discharge_summary", "rejection_letter", "final_bill"]), declared: get("declared_illness", word, ["policy"]),
    sumInsured: get("sum_insured", parseRupees, ["policy", "health_card"]), roomPerDay: get("room_rent", parseRupees, ["final_bill"]) ?? own("room_rent", parseRupees),
    claimed: get("amount_claimed", parseRupees, ["rejection_letter", "final_bill"]) ?? get("amount_total", parseRupees, ["final_bill", "rejection_letter", "discharge_summary"], true),
    admittedDays: admitted && left && left.value >= admitted.value ? Math.max(1, Math.round((left.value.getTime() - admitted.value.getTime()) / 86_400_000)) : null,
    hadBefore: pick("had_before") as ClaimFacts["hadBefore"], accident: pick("accident") as ClaimFacts["accident"], extraCharges: parseRupees(pick("extra_charges")), proofs, suggest,
  };
}

export type ReadReason = { kind: ReasonKind; papers: string[]; clause: Clause | null; listed: "yes" | "no" | null };
const NONE = /^(none|nil|no|not any|na|n\/a|-)\b/i;

const askSince: Ask = { key: "covered_since", type: "date", question: say("On what date did your first policy with this insurer start?", "इस insurer के साथ आपकी पहली policy किस तारीख को शुरू हुई थी?") };
const askAdmitted: Ask = { key: "admitted_on", type: "date", question: say("On what date was the patient admitted?", "मरीज़ किस तारीख को भर्ती हुआ था?") };
const askBefore: Ask = { key: "had_before", type: "yes_no_unsure", question: say("Did any doctor find this illness before the first policy started?", "क्या पहली policy शुरू होने से पहले किसी doctor ने यह बीमारी बताई थी?") };
const askAccident: Ask = { key: "accident", type: "yes_no", question: say("Was the treatment because of an accident?", "क्या इलाज किसी accident की वजह से हुआ था?") };

export function checkReason(reason: { words: string; clause: string | null }, read: ReadReason | null, f: ClaimFacts, rules: PolicyRule[] | null): Check {
  const kind = read?.kind ?? "other";
  const quotes: Check["quotes"] = [];
  const of = (r: Rule, about: RegExp) => { const c = rules?.find((x) => x.rule === r)?.clause; if (c && !quotes.some((q) => q.clause.number === c.number)) quotes.push({ rule: r, clause: c, key: keySentence(c.text, about) }); return c ?? null; };
  const base = { kind, words: reason.words, clauseQuoted: reason.clause, quotes, rules: ["review"] as RuleRef[], working: [] as Check["working"], ask: null as Ask | null, papers: [] as Check["papers"], theySay: [] as string[] };
  const done = (verdict: Verdict, why: Say, todo: Say, extra: Partial<Check> = {}): Check => ({ ...base, verdict, why, todo, ...extra });
  const ask = (a: Ask): Check => done("need_answer", say("One fact is missing, so we cannot judge this yet.", "एक जानकारी नहीं है, इसलिए अभी कुछ कह नहीं सकते।"), a.question, { ask: a });
  const needPolicy = () => done("need_policy", say("This depends on the exact words of your policy.", "यह आपकी policy में लिखी शर्त पर निर्भर है।"), say("Send the full policy document. The insurer has to give you a copy if you ask.", "पूरी policy भेजिए। माँगने पर insurer को उसकी copy देनी होती है।"));

  const covered = f.coveredSince && f.admitted ? monthsBetween(f.coveredSince.value, f.admitted.value) : null;
  if (covered !== null) base.working.push({ label: "First policy started", value: formatDate(f.coveredSince!.value) }, { label: "Admitted", value: formatDate(f.admitted!.value) }, { label: "Covered for", value: inYears(Math.max(0, covered)) });

  if (kind === "not_declared" || kind === "ped_waiting") {
    if (!f.coveredSince) return ask(askSince);
    if (!f.admitted) return ask(askAdmitted);
    const m = covered!;
    const clause = of("moratorium", /contest|question|moratorium/i);
    if (kind === "not_declared" && m >= MORATORIUM_MONTHS)
      return done("strong",
        say(`The cover had run for ${inYears(m)} when the patient was admitted. After 60 months the insurer cannot refuse a claim for something not declared, unless it proves fraud.`, `भर्ती के समय policy को ${m} महीने हो चुके थे। 60 महीने के बाद insurer यह कहकर claim नहीं रोक सकता कि बीमारी बताई नहीं गई थी, जब तक वह धोखाधड़ी साबित न करे।`),
        say("Ask the insurer to review the claim. Attach the first policy or renewal papers that show the start date.", "Insurer से claim दोबारा देखने को कहिए। साथ में पहली policy या renewal के papers लगाइए, जिनमें शुरू होने की तारीख हो।"),
        { rules: ["moratorium", "review"], theySay: ["They may say there was a break in the cover. Keep every renewal receipt ready.", "They may say it was fraud. They have to prove that, not only claim it."] });
    if (!clause && !rules && kind === "ped_waiting") return needPolicy();
    const wait = of("ped_waiting", /pre-?\s?existing|waiting|exclu/i);
    const months = wait && onePeriod(wait.text);
    if (months) base.working.push({ label: "Waiting period in the policy", value: inYears(months) });
    const declared = f.declared && !NONE.test(f.declared.value);
    if (kind === "not_declared" && !declared) {
      if (!f.hadBefore) return ask(askBefore);
      if (f.hadBefore === "yes")
        return done("insurer_right",
          say(`You told us the illness was known before the policy, and it is not listed as declared. The cover had run for ${inYears(m)}, less than the 60 months after which this can no longer be raised.`, `आपने बताया कि बीमारी policy से पहले पता थी, और policy में वह लिखी नहीं है। Policy को ${m} महीने हुए थे, जबकि यह बात 60 महीने के बाद ही नहीं उठाई जा सकती।`),
          say("You can still ask for the insurer's written proof. If you told the agent about the illness, look for the form or message that shows it.", "आप फिर भी insurer से लिखित सबूत माँग सकते हैं। अगर आपने agent को बीमारी बताई थी, तो वह form या message ढूँढिए।"));
      return done("arguable",
        say("The insurer says the illness began before the policy. It has not shown a medical record that says so.", "Insurer कहता है कि बीमारी policy से पहले की है। उसने इसका कोई medical record नहीं दिखाया है।"),
        say("Ask which record it relies on. Get a note from the treating doctor on when the illness was first found.", "उनसे पूछिए कि वे किस record के आधार पर कह रहे हैं। Doctor से लिखवाइए कि बीमारी पहली बार कब पता चली।"),
        { theySay: ["They may point to an old prescription or a line in the hospital notes. Read the discharge summary for words like \"known case of\"."] });
    }
    // The illness was declared, or the letter is only about the waiting period.
    if (!rules) return needPolicy();
    if (!months) return done("cannot_check", say("We could not find one clear waiting period in the policy.", "Policy में waiting period साफ़ नहीं मिला।"), say("Ask the insurer to show the exact clause and the number of months.", "Insurer से पूरी शर्त और महीने लिखकर माँगिए।"));
    if (m >= months)
      return done("strong",
        say(`The waiting period is ${months} months. The cover had run for ${m} months when the patient was admitted, so it was over.`, `Waiting period ${months} महीने का है। भर्ती के समय policy को ${m} महीने हो चुके थे, यानी वह पूरा हो चुका था।`),
        say("Ask the insurer to review the claim, and quote this clause and the start date.", "Insurer से claim दोबारा देखने को कहिए, और यह शर्त और शुरू होने की तारीख लिखिए।"),
        { theySay: ["They may count from a later renewal. The count starts from the first policy, if there was no break."] });
    if (f.hadBefore === "no")
      return done("arguable", say("The waiting period was not over, but it applies only to an illness that existed before the policy. You told us it did not.", "Waiting period पूरा नहीं हुआ था, लेकिन वह सिर्फ़ policy से पहले की बीमारी पर लगता है। आपने बताया कि बीमारी पहले नहीं थी।"),
        say("Get a note from the treating doctor on when the illness was first found.", "Doctor से लिखवाइए कि बीमारी पहली बार कब पता चली।"));
    if (!f.hadBefore && !declared) return ask(askBefore);
    return done("insurer_right",
      say(`The waiting period is ${months} months, and the cover had run for only ${m}. It ends on ${formatDate(addMonths(f.coveredSince.value, months))}.`, `Waiting period ${months} महीने का है, और policy को सिर्फ़ ${m} महीने हुए थे। यह ${formatDate(addMonths(f.coveredSince.value, months))} को पूरा होगा।`),
      say("If you had health cover elsewhere before this policy, send it. Those months can count too.", "अगर इससे पहले कहीं और health policy थी, तो वह भेजिए। वे महीने भी गिने जा सकते हैं।"));
  }

  if (kind === "specific_waiting") {
    if (!rules) return needPolicy();
    const c = of("specific_waiting", /waiting|exclu|expiry|until/i);
    const months = c && onePeriod(c.text);
    if (!months) return done("cannot_check", say("We could not find one clear waiting period for listed illnesses in the policy.", "Policy में इन बीमारियों का waiting period साफ़ नहीं मिला।"), say("Ask the insurer to show the exact clause and the number of months.", "Insurer से पूरी शर्त और महीने लिखकर माँगिए।"));
    if (!f.coveredSince) return ask(askSince);
    if (!f.admitted) return ask(askAdmitted);
    base.working.push({ label: "Waiting period in the policy", value: inYears(months) });
    if (covered! >= months)
      return done("strong",
        say(`This waiting period is ${months} months. The cover had run for ${covered} months when the patient was admitted, so it was over.`, `यह waiting period ${months} महीने का है। भर्ती के समय policy को ${covered} महीने हो चुके थे, यानी वह पूरा हो चुका था।`),
        say("Ask the insurer to review the claim, and quote this clause and the start date.", "Insurer से claim दोबारा देखने को कहिए, और यह शर्त और शुरू होने की तारीख लिखिए।"));
    if (read?.listed === "no")
      return done("arguable", say(`The waiting period of ${months} months is for a list of illnesses. We did not find ${f.diagnosis?.value ?? "this illness"} in that list.`, `${months} महीने का waiting period कुछ गिनी हुई बीमारियों के लिए है। उस list में ${f.diagnosis?.value ?? "यह बीमारी"} नहीं मिली।`),
        say("Ask the insurer which line of the list it means.", "Insurer से पूछिए कि list की कौन सी line की बात है।"));
    const accidents = /accident/i.test(c.text);
    if (accidents && !f.accident) return ask(askAccident);
    if (accidents && f.accident === "yes")
      return done("strong", say("The waiting period does not apply to an accident, and you told us this was one.", "यह waiting period accident पर नहीं लगता, और आपने बताया कि यह accident था।"), say("Send the first hospital note or police report that mentions the accident.", "वह पहला hospital note या police report भेजिए जिसमें accident लिखा हो।"));
    return done("insurer_right",
      say(`This illness has a waiting period of ${months} months, and the cover had run for only ${covered}. It ends on ${formatDate(addMonths(f.coveredSince.value, months))}.`, `इस बीमारी का waiting period ${months} महीने है, और policy को सिर्फ़ ${covered} महीने हुए थे। यह ${formatDate(addMonths(f.coveredSince.value, months))} को पूरा होगा।`),
      say("If you had health cover elsewhere before this policy, send it. Those months can count too.", "अगर इससे पहले कहीं और health policy थी, तो वह भेजिए। वे महीने भी गिने जा सकते हैं।"));
  }

  if (kind === "papers_missing") {
    of("claim_papers", /document|paper|submit/i);
    const papers: Check["papers"] = (read?.papers ?? []).map((name) => ({ name, fileId: f.proofs[name.toLowerCase()] ?? null })).map((p) => (p.fileId ? p : { ...p, maybe: f.suggest(p.name) }));
    const missing = papers.filter((p) => !p.fileId);
    if (!papers.length) return done("arguable", say("The insurer says papers are missing, but does not name them.", "Insurer कहता है कि papers कम हैं, लेकिन कौन से, यह नहीं लिखा।"), say("Ask for the list in writing.", "उनसे list लिखकर माँगिए।"), { rules: ["papers", "review"] });
    if (missing.length && missing.every((p) => p.maybe))
      return done("missing_paper",
        say(`The insurer wants: ${missing.map((p) => p.name).join(", ")}. You may already have ${missing.length === 1 ? "it" : "these"} here.`, `Insurer को यह चाहिए: ${missing.map((p) => p.name).join(", ")}। शायद यह आपके पास यहाँ पहले से है।`),
        say(`Check this paper you kept: ${missing.map((p) => p.maybe!.title).join(", ")}. If it is the right one, send a copy with your letter.`, `आपका रखा हुआ यह paper देखिए: ${missing.map((p) => p.maybe!.title).join(", ")}। सही हो तो letter के साथ इसकी copy भेजिए।`), { papers, rules: ["papers", "review"] });
    if (missing.length)
      return done("missing_paper",
        say(`The insurer wants: ${missing.map((p) => p.name).join(", ")}. It should collect papers from the hospital itself, but getting a copy is the quickest way.`, `Insurer को यह चाहिए: ${missing.map((p) => p.name).join(", ")}। Papers hospital से लेना insurer का काम है, लेकिन खुद copy लेकर भेजना सबसे जल्दी होगा।`),
        say(`Ask the hospital's records desk for a stamped copy of the ${missing.map((p) => p.name).join(" and the ")}, then add a photo here.`, `Hospital के records desk से ${missing.map((p) => p.name).join(" और ")} की मुहर लगी copy लीजिए और उसकी photo यहाँ भेजिए।`), { papers, rules: ["papers", "review"] });
    return done("strong", say("You now have every paper the insurer said was missing.", "Insurer ने जो papers माँगे थे, वे सब अब आपके पास हैं।"), say("Send them with the letter and keep the receipt.", "इन्हें letter के साथ भेजिए और रसीद रखिए।"), { papers, rules: ["papers", "review"] });
  }

  if (kind === "room_rent") {
    if (!rules) return needPolicy();
    const c = of("room_rent", /room/i);
    const limit = c && roomLimit(c.text, f.sumInsured?.value ?? null);
    if (!limit) return done("cannot_check", say("We could not work out the room rent limit from the policy.", "Policy से room rent की limit नहीं निकल पाई।"), say("Ask the insurer to show how it worked out the limit.", "Insurer से पूछिए कि limit कैसे निकाली।"));
    if (!f.roomPerDay) return ask({ key: "room_rent", type: "money", question: say("What was the room rent for one day? It is on the hospital bill.", "एक दिन का room rent कितना था? यह hospital के bill में लिखा है।") });
    base.working.push({ label: "Limit in the policy", value: `${rupees(limit.perDay)} a day` }, { label: "Hospital charged", value: `${rupees(f.roomPerDay.value)} a day` });
    if (f.roomPerDay.value <= limit.perDay)
      return done("strong", say(`The policy allows ${rupees(limit.perDay)} a day. The hospital charged ${rupees(f.roomPerDay.value)}, which is within it.`, `Policy में ${rupees(limit.perDay)} रोज़ तक की छूट है। Hospital ने ${rupees(f.roomPerDay.value)} लिए, जो limit के अंदर है।`), say("Ask the insurer to review the claim, and attach the bill.", "Insurer से claim दोबारा देखने को कहिए और bill लगाइए।"));
    const over = f.roomPerDay.value - limit.perDay;
    if (f.admittedDays) base.working.push({ label: "Above the limit", value: `${rupees(over)} a day, ${rupees(over * f.admittedDays)} for ${f.admittedDays} days` });
    const wide = /proportion/i.test(c.text);
    return done("arguable",
      say(`The room cost ${rupees(over)} a day more than the policy allows. That lets the insurer pay less. It does not let it refuse the whole claim.${wide ? " The clause also lets it reduce some other charges in the same proportion." : ""}`, `Room का किराया policy की limit से ${rupees(over)} रोज़ ज़्यादा था। इससे insurer कम पैसे दे सकता है, लेकिन पूरा claim नहीं रोक सकता।${wide ? " इस शर्त से कुछ और खर्चे भी उसी हिसाब से कम हो सकते हैं।" : ""}`),
      say("Ask for the rest of the claim, with a written breakup of every deduction.", "बाकी claim की रकम माँगिए, और हर कटौती का हिसाब लिखकर माँगिए।"));
  }

  return done("cannot_check", say("We can check three kinds of reasons today: illness and waiting periods, missing papers and room rent. This is a different one.", "अभी हम तीन तरह की वजहें जाँच सकते हैं: बीमारी और waiting period, papers की कमी, और room rent। यह वजह इनमें से नहीं है।"),
    say("Ask the insurer for the exact clause. A person should read this one with you.", "Insurer से पूरी शर्त माँगिए। इसे किसी जानकार के साथ देखिए।"));
}

export type ClaimCheck = { checks: Check[]; facts: ClaimFacts; letter: string | null; policy: string | null; /** The letter is here, but its reasons have not been read yet. */ reading: boolean };

/** Everything we can say about a rejected claim, from its timeline alone. */
export function checkClaim(events: CaseEvent[]): ClaimCheck {
  const facts = claimFacts(events);
  const papers = papersIn(events);
  const letter = papers.find((p) => p.paper.kind === "rejection_letter") ?? null;
  const read = letter && events.findLast((e) => e.body.type === "letter.read" && e.body.fileId === letter.fileId)?.body;
  const policy = events.findLast((e) => e.body.type === "policy.read" && papers.some((p) => p.fileId === (e.body as { fileId: string }).fileId))?.body;
  const rules = policy?.type === "policy.read" ? policy.rules : null;
  const reasons = read?.type === "letter.read" ? read.reasons : null;
  return {
    facts, letter: letter?.fileId ?? null, policy: policy?.type === "policy.read" ? policy.fileId : null, reading: !!letter && !!letter.paper.reasons.length && !reasons,
    checks: letter && reasons ? letter.paper.reasons.map((r, i) => {
      const c = checkReason(r, reasons[i] ?? null, facts, rules);
      const quoted = reasons[i]?.clause;
      if (quoted && !c.quotes.some((q) => q.clause.number === quoted.number)) c.quotes.unshift({ rule: "quoted", clause: quoted, key: keySentence(quoted.text, /./) });
      return c;
    }) : [],
  };
}
