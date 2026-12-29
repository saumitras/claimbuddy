import { formatDate } from "@/lib/claim/dates";
import type { Desk, EventBody } from "@/lib/case/events";
import type { Kind, Problem } from "@/lib/case/kind";
import { DEMO_PHONES, HOURS, type Hound } from "@/lib/case/hound";
import type { Ready } from "@/lib/case/stay";
import { daysPromised, type Facts } from "@/lib/case/facts";
import { FIELD, PAPER_NAME, tidyName, titleOf, type Field, type Paper } from "./papers";
import { VERDICT, type Check, type ClaimCheck } from "@/lib/claim/check";
import { formatTime, formatWhen } from "@/lib/case/time";
import { desksToCall, join, say, sayFinding, type Say } from "./say";

export type { Kind } from "@/lib/case/kind";
export type CaseNames = { kind: Kind; patientName: string; hospitalName: string; insurerName: string };
export type Want = "tell" | "status" | "approve_calls" | "decline" | "delete_papers" | "small_talk";
export type Trouble = "unsupported" | "too_big" | "voice_unclear" | "failed";
/** WhatsApp shows at most 20 letters on a button. hl is Hindi in English letters. */
export type Button = { id: string; en: string; hi: string; hl: string };
export type Reply = { say: Say; buttons: Button[]; /** Added under the text as it is, never translated or spoken. */ link?: string; /** Sent word for word after the text, each as a message of its own, so it can be copied. */ copy?: string[]; /** It asks for the health card, which we do once per claim. */ card?: boolean };

const b = (id: string, en: string, hi: string, hl: string): Button => ({ id, en, hi, hl });
export const BUTTON = {
  consentYes: b("consent:yes", "Yes", "हाँ", "Haan"), consentNo: b("consent:no", "No", "नहीं", "Nahi"),
  stay: b("kind:stay", "Going to hospital", "भर्ती होना है", "Admit hona hai"),
  discharge: b("kind:discharge", "Waiting to go home", "छुट्टी रुकी है", "Discharge ruka hai"), rejected: b("kind:rejected", "Claim was rejected", "Claim reject हुआ", "Claim reject hua"),
  callBoth: b("call:both", "Yes, call both", "हाँ, दोनों को call", "Haan, dono ko call"), callHospital: b("call:hospital", "Yes, call hospital", "हाँ, hospital को", "Haan, hospital ko"),
  callInsurer: b("call:insurer", "Yes, call insurer", "हाँ, insurer को", "Haan, insurer ko"), notNow: b("call:no", "Not now", "अभी नहीं", "Abhi nahi"),
  cardNo: b("card:no", "I don't have it", "Card नहीं है", "Card nahi hai"),
  haveYes: b("have:yes", "Yes, that is it", "हाँ, यही है", "Haan, yahi hai"), haveNo: b("have:no", "No", "नहीं", "Nahi"),
  houndOn: b("hound:on", "Start Hound mode", "Hound mode चालू", "Hound mode chalu"), houndOff: b("hound:off", "Stop Hound mode", "Hound mode बंद", "Hound mode band"),
  letter: b("letter:show", "Show the letter", "Letter दिखाइए", "Letter dikhaiye"), letterSent: b("letter:sent", "I have sent it", "भेज दिया", "Bhej diya"),
  post: b("post:show", "Show the post", "Post दिखाइए", "Post dikhaiye"), postedX: b("posted:x", "I posted on X", "X पर डाल दिया", "X par daal diya"), postedLinkedin: b("posted:linkedin", "I posted on LinkedIn", "LinkedIn पर डाला", "LinkedIn par daala"),
  paid: b("outcome:paid", "The money came", "पैसे आ गए", "Paise aa gaye"),
  deleteYes: b("delete:yes", "Yes, delete them", "हाँ, हटा दीजिए", "Haan, hata dijiye"), deleteNo: b("delete:no", "Keep them", "रहने दीजिए", "Rehne dijiye"),
};

export const CONSENT: Reply = {
  say: say(
    "Namaste, I am ClaimBuddy, an AI assistant for health insurance claims. I can read your papers, and phone the hospital and the insurer for you.\n\nTo do that I need to read and save the messages, voice notes and papers you send here. Sarvam AI, an Indian company, reads them for me. You can say \"delete my papers\" at any time.\n\nIs that all right?",
    "नमस्ते, मैं ClaimBuddy हूँ, health insurance claim में मदद करने वाला AI assistant। मैं आपके papers पढ़ सकता हूँ, और आपकी तरफ़ से hospital और insurer को phone कर सकता हूँ।\n\nइसके लिए मुझे आपके messages, voice notes और papers पढ़ने और save करने होंगे। इन्हें मेरे लिए Sarvam AI पढ़ता है, जो एक Indian company है। आप कभी भी \"मेरे papers delete करो\" कह सकते हैं।\n\nक्या यह ठीक है?",
  ),
  buttons: [BUTTON.consentYes, BUTTON.consentNo],
};
export const NO_CONSENT: Reply = { say: say("All right. I have not read or kept what you sent. Send a message any time if you change your mind.", "ठीक है। आपने जो भेजा, वह मैंने न पढ़ा है, न रखा है। मन बदले तो कभी भी message कीजिए।"), buttons: [] };

const list = (names: string[]) => names.join(", ");
const PAPER: Record<Paper["kind"], Say> = {
  health_card: say("I have read the health card.", "मैंने health card पढ़ लिया है।"), final_bill: say("I have read the hospital bill.", "मैंने hospital का bill पढ़ लिया है।"),
  discharge_summary: say("I have read the discharge summary.", "मैंने discharge summary पढ़ ली है।"), rejection_letter: say("I have read the rejection letter.", "मैंने rejection letter पढ़ लिया है।"),
  policy: say("I have saved the policy.", "मैंने policy save कर ली है।"), prescription: say("I have saved the prescription.", "मैंने prescription save कर ली है।"),
  test_report: say("I have saved the test report.", "मैंने test report save कर ली है।"), receipt: say("I have saved the bill.", "मैंने bill save कर लिया है।"),
  approval_letter: say("I have read the insurer's approval letter.", "मैंने insurer का approval letter पढ़ लिया है।"), hospital_record: say("I have saved the hospital record.", "मैंने hospital का record save कर लिया है।"),
  id_proof: say("That is an identity card. I do not need it, so I have not kept it.", "यह identity card है। मुझे इसकी ज़रूरत नहीं है, इसलिए मैंने इसे नहीं रखा है।"),
  other: say("I have saved that photo, but it does not look like a claim paper.", "मैंने वह photo save कर ली है, लेकिन वह claim का paper नहीं लगता।"),
  unreadable: say("I could not read one photo. Please send it again, with the whole page in good light.", "एक photo पढ़ी नहीं जा रही। अच्छी रोशनी में पूरे page की photo दोबारा भेजिए।"),
};
const SHOW: Partial<Record<Paper["kind"], Field[]>> = {
  health_card: ["patient_name", "insurer_name", "tpa_name", "member_id", "policy_number"], final_bill: ["patient_name", "hospital_name", "claim_number", "amount_total", "amount_claimed"],
  discharge_summary: ["patient_name", "hospital_name", "admitted_on", "discharged_on"], rejection_letter: ["claim_number", "letter_date", "amount_claimed"],
  test_report: ["report_date"], receipt: ["amount_total", "bill_date"], approval_letter: ["patient_name", "amount_approved", "claim_number"],
};
const HI: Partial<Record<Field, string>> = { patient_name: "मरीज़", amount_total: "कुल bill", amount_claimed: "Claim की रकम", letter_date: "Letter की तारीख", admitted_on: "भर्ती", discharged_on: "छुट्टी", amount_approved: "Approve हुई रकम", report_date: "Report की तारीख", bill_date: "Bill की तारीख" };

const shown = (p: Paper, k: Field) => (k === "patient_name" ? tidyName(p.fields[k]!) : p.fields[k]!);

function sayPaper(p: Paper): Say {
  const rows = (SHOW[p.kind] ?? []).filter((k) => p.fields[k] && !p.unsure.includes(k));
  const parts: Say[] = [join([PAPER[p.kind], ...(titleOf(p) !== PAPER_NAME[p.kind] ? [say(titleOf(p), titleOf(p))] : []), ...rows.map((k) => say(`${FIELD[k]}: ${shown(p, k)}`, `${HI[k] ?? FIELD[k]}: ${shown(p, k)}`))], "\n")];
  if (p.reasons.length) {
    const lines = p.reasons.map((r, i) => `${i + 1}. ${r.words}${r.clause ? ` (clause ${r.clause})` : ""}`).join("\n");
    parts.push(say(`The insurer gives ${p.reasons.length === 1 ? "this reason" : "these reasons"}:\n${lines}`, `Insurer ने ${p.reasons.length === 1 ? "यह वजह" : "ये वजहें"} लिखी ${p.reasons.length === 1 ? "है" : "हैं"}:\n${lines}`));
  }
  const check = p.unsure.filter((k) => k !== "title").map((k) => `${FIELD[k as Field]}: ${p.fields[k]}`);
  if (check.length) parts.push(say(`I could not read this clearly. Please check it: ${list(check)}`, `यह साफ़ नहीं पढ़ा गया। कृपया देख लीजिए: ${list(check)}`));
  return join(parts);
}

const TROUBLE: Record<Trouble, Say> = {
  unsupported: say("I can read text, voice notes, photos and PDF files. I could not use the other thing you sent.", "मैं text, voice note, photo और PDF पढ़ सकता हूँ। बाकी जो आपने भेजा, वह मैं नहीं पढ़ सकता।"),
  too_big: say("One file is too big. Please send a photo of the page instead.", "एक file बहुत बड़ी है। उसकी जगह page की photo भेजिए।"),
  voice_unclear: say("I could not hear the voice note clearly. Please say it again, or type it.", "Voice note साफ़ सुनाई नहीं दिया। दोबारा बोलिए, या लिखकर भेजिए।"),
  failed: say("Something went wrong on my side and I could not read what you sent. Please send it again.", "मेरी तरफ़ से कुछ गड़बड़ हुई और मैं आपका message नहीं पढ़ पाया। कृपया दोबारा भेजिए।"),
};

/** Our first message already asked for the card, so whoever answers with something else does not have it at hand. */
const CARD = "health insurance card";
export const askedForCard = (lastSaid: string) => lastSaid.includes(CARD);

const WHAT = [BUTTON.stay, BUTTON.discharge, BUTTON.rejected];

/** The one thing we ask at the end, most useful first. */
export function nextAsk(c: CaseNames | null, facts: Facts, o: { hasLetter: boolean; hasCard: boolean; cardAsked: boolean; calling: boolean; now: Date; check?: ClaimCheck; called?: boolean; kept?: Ready; papers?: Paper[] }): Reply | null {
  const ask = (en: string, hi: string, buttons: Button[] = []): Reply => ({ say: say(en, hi), buttons });
  // A claim in an Indian hospital starts with this card: it has the patient, the insurer, the TPA and the member number.
  const wantCard = !o.hasCard && !o.cardAsked && !o.called && !o.calling;
  if (!c || (c.kind === "new" && wantCard)) return { ...ask(`Please send a photo of the patient's ${CARD}. If you do not have it, tell me what happened, by voice or text. Is the patient going to hospital, waiting to go home, or was the claim rejected?`, "कृपया मरीज़ के health insurance card की photo भेजिए। Card पास में न हो तो बोलकर या लिखकर बताइए कि क्या हुआ। क्या मरीज़ को भर्ती होना है, छुट्टी रुकी हुई है, या claim reject हो गया है?", WHAT), card: true };
  if (c.kind === "new") return ask("Is the patient going to hospital, waiting to go home, or was the claim rejected?", "क्या मरीज़ को भर्ती होना है, छुट्टी रुकी हुई है, या claim reject हो गया है?", WHAT);
  if (c.kind === "stay") {
    if (wantCard) return { ...ask(`Please send a photo of the patient's ${CARD}, front and back. The hospital's insurance desk asks for it first.`, "कृपया मरीज़ के health insurance card की photo भेजिए, आगे और पीछे दोनों की। Hospital का insurance desk सबसे पहले यही माँगता है।", [BUTTON.cardNo]), card: true };
    // Papers come in over many days. A name we do not have yet is not worth asking for after each one.
    if (o.papers?.length && (o.kept?.count ?? 0) > 1) return null;
    if (!c.hospitalName) return ask("Which hospital is it?", "कौन सा hospital है?");
    if (!c.insurerName) return ask("Which insurance company is it?", "कौन सी insurance company है?");
    if (!c.patientName) return ask("What is the patient's name?", "मरीज़ का नाम क्या है?");
    return null;
  }
  if (c.kind === "rejected") {
    if (!o.hasLetter && wantCard) return { ...ask(`Please send photos of the rejection letter and the patient's ${CARD}.`, "कृपया rejection letter और मरीज़ के health insurance card की photo भेजिए।"), card: true };
    if (!o.hasLetter) return ask("Please send a photo of the rejection letter.", "कृपया rejection letter की photo भेजिए।");
    const checks = o.check?.checks ?? [];
    if (!o.check?.policy) return ask("Please send the full policy as a PDF. It is usually in the insurer's email or app. I will compare each reason with it.", "कृपया पूरी policy की PDF भेजिए। यह अक्सर insurer के email या app में होती है। मैं हर वजह को उससे मिलाऊँगा।");
    const q = checks.find((x) => x.ask)?.ask;
    if (q) return { say: q.question, buttons: q.type === "yes_no" || q.type === "yes_no_unsure" ? [b(`fact:${q.key}:yes`, "Yes", "हाँ", "Haan"), b(`fact:${q.key}:no`, "No", "नहीं", "Nahi"), ...(q.type === "yes_no_unsure" ? [b(`fact:${q.key}:not_sure`, "Not sure", "पता नहीं", "Pata nahi")] : [])] : [] };
    const lost = checks.flatMap((x) => x.papers).find((x) => !x.fileId && x.maybe);
    if (lost) return ask(`The insurer says this is missing: ${lost.name}. You sent me "${lost.maybe!.title}" earlier. Is that the same paper?`, `Insurer कहता है कि यह नहीं मिला: ${lost.name}। आपने पहले "${lost.maybe!.title}" भेजा था। क्या यह वही paper है?`, [BUTTON.haveYes, BUTTON.haveNo]);
    if (checks.length && !o.calling && !o.called && c.insurerName) return ask("Shall I phone the insurer, and ask what record it relies on and where to send your letter?", "क्या मैं insurer को phone करके पूछूँ कि वे किस record के आधार पर कह रहे हैं, और letter कहाँ भेजना है?", [BUTTON.callInsurer, BUTTON.notNow]);
    return null;
  }
  if (wantCard) return { ...ask(`Please send a photo of the patient's ${CARD}, front and back. The hospital's insurance desk asks for it first, and it has the numbers the insurer needs.`, "कृपया मरीज़ के health insurance card की photo भेजिए, आगे और पीछे दोनों की। Hospital का insurance desk सबसे पहले यही माँगता है, और insurer को जो numbers चाहिए, वे इसी पर होते हैं।", [BUTTON.cardNo]), card: true };
  if (!c.hospitalName) return ask("Which hospital is it?", "कौन सा hospital है?");
  if (!c.insurerName) return ask("Which insurance company is it? A photo of the health card also works.", "कौन सी insurance company है? Health card की photo भी चलेगी।");
  if (!c.patientName) return ask("What is the patient's name?", "मरीज़ का नाम क्या है?");
  if (o.calling) return null;
  const desks = desksToCall(sayFinding(facts, o.now).finding.code, facts);
  if (desks.length === 2) return ask("Shall I phone the hospital and the insurer now, and ask what is holding it up?", "क्या मैं अभी hospital और insurer, दोनों को phone करके पूछूँ कि देरी क्यों हो रही है?", [BUTTON.callBoth, BUTTON.notNow]);
  if (desks[0] === "hospital") return ask("Shall I phone the hospital now?", "क्या मैं अभी hospital को phone करूँ?", [BUTTON.callHospital, BUTTON.notNow]);
  if (desks[0] === "insurer") return ask("Shall I phone the insurer now?", "क्या मैं अभी insurer को phone करूँ?", [BUTTON.callInsurer, BUTTON.notNow]);
  return null;
}

export type Turn = {
  case: CaseNames | null; facts: Facts; now: Date; want: Want | null;
  papers: Paper[]; trouble: Trouble[]; hasLetter: boolean; calling: boolean;
  /** The health card is in this claim, or we have already asked for it. */
  hasCard: boolean; cardAsked: boolean;
  /** Names we took from their words in this message. They get the chance to correct them. */
  heard: Partial<Record<"patientName" | "hospitalName" | "insurerName" | "claimNumber", string>>;
  check?: ClaimCheck; called?: boolean;
  /** Set when the family has just approved calls. */
  placed?: { ok: Desk[]; failed: Desk[]; /** Today's calls are used up. */ limited?: boolean };
  /** They sent something about another claim, so we opened a separate case. */
  otherCase?: boolean;
  /** Or it belongs to one they already have, and this is its name. */
  foundCase?: string;
  /** Calls ring their own phone, and they play the desk. */
  ownPhone?: boolean;
  /** Only for a hospital stay: what is in the file, and what could cause trouble later. */
  kept?: Ready; worry?: Say[];
  /** The stay has just begun, or has just turned into a stuck or refused claim. */
  moved?: { to: Problem; papers: number };
};

const WELCOME = say(
  "I will keep every paper of this hospital stay in one place. Send prescriptions, test reports, bills and receipts here as you get them. If the approval gets stuck or the claim is refused, tell me, and I start with everything that is already here.\n\nTell the insurer early. Many policies want to know before a planned admission, and within 24 hours of an emergency one. The hospital's insurance desk can send the request.",
  "मैं इस इलाज के सारे papers एक जगह रखूँगा। पर्चे, test reports, bill और रसीदें जैसे-जैसे मिलें, यहाँ भेजते जाइए। अगर approval अटके या claim reject हो, तो मुझे बताइए। सारे papers पहले से यहाँ होंगे।\n\nInsurer को जल्दी बताइए। कई policies में planned admission से पहले और emergency में 24 घंटे के अंदर बताना होता है। Request hospital का insurance desk भेज सकता है।");
/** How far the file is, and the next paper to send. */
function sayKept(r: Ready): Say {
  const done = say(`${r.have} of the ${r.of} main papers are here.`, `${r.of} में से ${r.have} ज़रूरी papers आ गए हैं।`), n = r.next;
  if (!n) return say("Every paper this claim needs is here.", "इस claim के लिए ज़रूरी सारे papers यहाँ हैं।");
  if (n.stage === "leaving" && !r.leaving) return join([done, say("Before leaving, ask the hospital for the discharge summary and the final bill, and send me both.", "छुट्टी से पहले hospital से discharge summary और final bill लीजिए, और दोनों मुझे भेजिए।")], " ");
  return join([done, say(`Next, please send the ${n.name.en}${n.stage === "during" ? " as you get them" : ""}.`, `अब ${n.name.hi} भेजिए${n.stage === "during" ? ", जैसे-जैसे मिलें" : ""}।`)], " ");
}

const DESK: Record<Desk, Say> = { hospital: say("the hospital", "hospital"), insurer: say("the insurer", "insurer") };
const both = (d: Desk[]): Say => ({ en: d.map((x) => DESK[x].en).join(" and "), hi: d.map((x) => DESK[x].hi).join(" और ") });

/** One reason, what we think of it, and what to do. */
function sayCheck(k: Check, i: number): Say {
  const label = k.words.length > 90 ? `${k.words.slice(0, 87).trimEnd()}...` : k.words;
  const line = (v: "en" | "hi") => `${i + 1}. "${label}"\n*${VERDICT[k.verdict][v]}*\n${k.why[v]}${k.ask ? "" : ` ${k.todo[v]}`}`;
  return { en: line("en"), hi: line("hi") };
}

/** One message per batch: what we got, what we know, and at most one question. */
export function compose(t: Turn): Reply {
  if (t.want === "delete_papers") return { say: say("Shall I delete the papers and voice notes in this case, and what I read from them? This cannot be undone.", "क्या मैं इस case के papers और voice notes, और उनसे जो पढ़ा था, सब delete कर दूँ? यह वापस नहीं आएगा।"), buttons: [BUTTON.deleteYes, BUTTON.deleteNo] };
  const parts: Say[] = [];
  if (t.otherCase) parts.push(say("I have opened a separate case for this claim.", "मैंने इस claim का अलग case बना दिया है।"));
  else if (t.foundCase) parts.push(say(`This is about ${t.foundCase}, so I have put it in that claim.`, `यह ${t.foundCase} के बारे में है, इसलिए मैंने इसे उसी claim में रखा है।`));
  if (t.moved && t.moved.to !== "stay" && t.moved.papers) {
    const n = t.moved.papers, stuck = t.moved.to === "discharge";
    parts.push(say(`I have marked this claim as ${stuck ? "stuck at discharge" : "rejected"}. ${n === 1 ? "The paper you saved is" : `The ${n} papers you saved are`} already in it.`, `मैंने इस claim को "${stuck ? "छुट्टी रुकी है" : "reject हुआ"}" लिख दिया है। ${n === 1 ? "आपका भेजा paper इसमें पहले से है।" : `आपके भेजे ${n} papers इसमें पहले से हैं।`}`));
  }
  parts.push(...t.papers.map(sayPaper), ...[...new Set(t.trouble)].map((x) => TROUBLE[x]));
  const h = t.heard;
  const heard = ([["Patient", "मरीज़", h.patientName], ["Hospital", "Hospital", h.hospitalName], ["Insurer", "Insurer", h.insurerName], ["Claim number", "Claim number", h.claimNumber]] as const).filter((x) => x[2]);
  if (heard.length) parts.push(say(`I have noted:\n${heard.map((x) => `${x[0]}: ${x[2]}`).join("\n")}\nTell me if anything is wrong.`, `मैंने यह लिख लिया है:\n${heard.map((x) => `${x[1]}: ${x[2]}`).join("\n")}\nकुछ गलत हो तो बताइए।`));
  if (t.placed) {
    if (t.placed.ok.length && t.ownPhone) parts.push(t.placed.ok.length === 2 ? say("Your phone rings now. Answer first as the hospital desk. It rings again after that, and then you are the insurer desk.", "अब आपका phone बजेगा। पहले hospital desk की तरफ़ से जवाब दीजिए। उसके बाद phone फिर बजेगा, तब आप insurer desk हैं।")
      : say(`Your phone rings now. Answer as ${both(t.placed.ok).en} desk.`, `अब आपका phone बजेगा। ${both(t.placed.ok).hi} desk की तरफ़ से जवाब दीजिए।`));
    else if (t.placed.ok.length) parts.push(say(`I am phoning ${both(t.placed.ok).en} now. I will message you here as soon as I know more.`, `मैं अभी ${both(t.placed.ok).hi} को phone कर रहा हूँ। जैसे ही कुछ पता चलेगा, यहीं बताऊँगा।`));
    if (t.placed.failed.length) parts.push(say(`I could not place the call to ${both(t.placed.failed).en}. Please try again in a few minutes.`, `${both(t.placed.failed).hi} को call नहीं लग पाई। कुछ मिनट बाद फिर कोशिश कीजिए।`));
    if (t.placed.limited) parts.push(say("I have made all the calls I can make for you today. Ask me again tomorrow.", "आज के लिए मैं जितने call कर सकता था, कर चुका हूँ। कल फिर से कहिए।"));
    return { say: join(parts), buttons: [] };
  }
  if (t.want === "decline") return { say: join([...parts, say("All right, I will not phone anyone. Tell me when you want me to.", "ठीक है, मैं किसी को phone नहीं करूँगा। जब कराना हो, बता दीजिए।")]), buttons: [] };

  let ask = nextAsk(t.case, t.facts, t);
  // "Thanks" is not a reason to offer the same call again.
  if (t.want === "small_talk" && ask?.buttons.some((x) => x.id.startsWith("call:"))) ask = null;
  const f = sayFinding(t.facts, t.now);
  if (t.calling && (t.want === "status" || t.want === "tell" || t.want === "approve_calls")) parts.push(say("I am on the phone with them now. I will message you when the call ends.", "मैं अभी उनसे phone पर हूँ। Call खत्म होते ही बताऊँगा।"));
  else if (f.finding.code !== "nothing_yet" && (t.want === "status" || t.want === "tell")) parts.push(f);
  else if (t.want === "status" && t.case?.kind === "discharge") parts.push(say("I have not phoned anyone yet.", "मैंने अभी तक किसी को phone नहीं किया है।"));
  if (t.case?.kind === "rejected" && t.check?.policy && t.want !== "small_talk") parts.push(...t.check.checks.map(sayCheck));
  const stay = t.case?.kind === "stay" && t.kept;
  if (stay && t.want !== "small_talk") {
    if (t.moved?.to === "stay") parts.push(WELCOME);
    else if (t.papers.length || t.want === "status") parts.push(...(t.worry ?? []), sayKept(stay));
    // They have the last papers, so this is when it goes wrong, if it does.
    if (!ask && stay.leaving && (t.papers.some((p) => p.kind === "final_bill" || p.kind === "discharge_summary") || t.want === "status"))
      ask = { say: say("If the approval is taking long, or the claim is refused, tell me here and I will start on it.", "अगर approval में देर हो रही है, या claim reject हो गया है, तो यहाँ बताइए। मैं काम शुरू कर दूँगा।"), buttons: [BUTTON.discharge, BUTTON.rejected] };
  }
  if (t.want === "small_talk" && !parts.length) parts.push(say("I am here.", "जी, मैं यहीं हूँ।"));
  if (ask && t.ownPhone && ask.buttons.some((x) => x.id.startsWith("call:"))) parts.push(say("I do not call real hospitals or insurers yet. Your own phone rings, and you answer as the desk.", "मैं अभी असली hospital या insurer को call नहीं करता। आपका अपना phone बजेगा, और आप desk की तरफ़ से जवाब देंगे।"));
  if (ask) parts.push(ask.say);
  if (!parts.length) parts.push(say("I have saved that in your case.", "मैंने यह आपके case में लिख लिया है।"));
  return { say: join(parts), buttons: ask?.buttons ?? [], ...(ask?.card ? { card: true } : {}) };
}

/** Whatever a desk gave us that the family may need later. */
const sayPeople = (i: Facts["insurer"]): Say[] => [
  ...(i.owner?.text ? [say(`The file is with: ${i.owner.text}`, `File इनके पास है: ${i.owner.text}`)] : []),
  ...(i.senior?.text ? [say(`Their senior: ${i.senior.text}`, `उनके senior: ${i.senior.text}`)] : []),
  ...(i.complaint?.text ? [say(`Complaint number: ${i.complaint.text}. Please keep it.`, `Complaint number: ${i.complaint.text}। इसे संभालकर रखिए।`)] : []),
];
const OWN = say("I do not call real insurers yet. Your own phone rings, and you answer as the insurer desk.", "मैं अभी असली insurer को call नहीं करता। आपका अपना phone बजेगा, और आप insurer desk की तरफ़ से जवाब देंगे।");
/** What Hound mode does, before they say yes to it. */
export const houndOffer = (ownPhone = false): Reply => ({
  say: join([say("In Hound mode I keep phoning the insurer until there is a result. I hold them to every time they gave, ask for the name of the person who has the file, then their senior, then a complaint number. I am firm, but never rude.\n\n" +
    `I call up to 8 times a day, ${DEMO_PHONES ? "at any hour in this demo" : `only between ${HOURS.from} and ${HOURS.to}`}, and tell you after each call. You can stop it at any time.`,
    "Hound mode में मैं insurer को तब तक phone करता रहूँगा, जब तक नतीजा न मिले। उन्होंने जो time दिया, उस पर टोकूँगा। File किसके पास है, उनका नाम पूछूँगा, फिर उनके senior का, फिर complaint number माँगूँगा। मैं सख़्ती से बात करूँगा, पर बदतमीज़ी कभी नहीं।\n\n" +
    `दिन में ज़्यादा से ज़्यादा 8 call, ${DEMO_PHONES ? "इस demo में किसी भी समय" : `सिर्फ़ ${HOURS.hi} के बीच`}, और हर call के बाद आपको बताऊँगा। आप इसे कभी भी बंद कर सकते हैं।`), ...(ownPhone ? [OWN] : [])]), buttons: [BUTTON.houndOn, BUTTON.notNow] });
export const HOUND_NOT_YET = {
  problem: say("Hound mode is for a claim that is stuck at discharge or was rejected. Tell me if that has happened.", "Hound mode तब काम आता है जब छुट्टी रुकी हो या claim reject हुआ हो। ऐसा हो तो बताइए।"),
  letter: say("Please send a photo of the rejection letter first. Then I can press the insurer on it.", "पहले rejection letter की photo भेजिए। फिर मैं insurer से उस पर जवाब माँगूँगा।"),
  insurer: say("Which insurance company is it? Then I can start.", "कौन सी insurance company है? फिर मैं शुरू करता हूँ।"),
};
export const HOUND_OFF: Reply = { say: say("I have stopped Hound mode. I will not phone the insurer again unless you ask.", "मैंने Hound mode बंद कर दिया है। अब आपके कहे बिना insurer को phone नहीं करूँगा।"), buttons: [] };

/** What Hound mode does next, with a way to stop it. */
export function sayHound(h: Hound, now: Date): Say {
  if (h.waits?.for === "letter") return say("Hound mode is waiting for you. Send the review letter and tell me when it has gone, and I start pressing for the answer.", "Hound mode आपका इंतज़ार कर रहा है। Review letter भेजिए और मुझे बताइए कि भेज दिया। फिर मैं जवाब के लिए पीछे पड़ूँगा।");
  if (h.waits) return say(`Hound mode is waiting for you. Send the insurer this paper${h.waits.name ? `: ${h.waits.name}` : ""}. Then tap the button and I go on.`, `Hound mode आपका इंतज़ार कर रहा है। Insurer को यह paper भेजिए${h.waits.name ? `: ${h.waits.name}` : ""}। फिर button दबाइए, मैं आगे बढ़ूँगा।`);
  if (!h.next || h.next <= now) return say("Hound mode is on. I am phoning the insurer now.", "Hound mode चालू है। मैं अभी insurer को phone कर रहा हूँ।");
  const at = formatWhen(h.next, now);
  return say(`Hound mode is on. I phone the insurer again: ${at}.`, `Hound mode चालू है। Insurer को अगला phone: ${at.replace("Tomorrow", "कल")}।`);
}
const houndButtons = (h: Hound): Button[] => (h.waits?.for === "paper" ? [{ ...BUTTON.houndOn, en: "I have sent it", hi: "भेज दिया", hl: "Bhej diya" }, BUTTON.houndOff] : h.waits ? [BUTTON.letter, BUTTON.letterSent, BUTTON.houndOff] : [BUTTON.houndOff]);
export const houndStarted = (h: Hound, now: Date, ownPhone: boolean): Reply => ({ say: join([sayHound(h, now), ...(ownPhone && !h.waits ? [OWN] : [])]), buttons: houndButtons(h) });
export const houndEnded = (why: "long" | "phone"): Reply => ({
  say: why === "long" ? say("I have stopped Hound mode, because it has been running for a long time without a result. It may be time for the next step, a written complaint.", "मैंने Hound mode बंद कर दिया है, क्योंकि काफ़ी समय से नतीजा नहीं निकला। अब अगला कदम उठाने का समय है, यानी लिखित शिकायत।")
    : say("I have stopped Hound mode, because I may no longer ring the phone it was using.", "मैंने Hound mode बंद कर दिया है, क्योंकि जिस phone पर call जाती थी, उस पर अब call नहीं कर सकता।"), buttons: why === "long" ? [BUTTON.letter] : [] });

/** What the insurer said about the review letter. */
export function composeChase(facts: Facts, unreached: Desk[], now: Date, h: Hound): Reply {
  const i = facts.insurer, parts: Say[] = [], end = (): Reply => (h.on && !h.over ? { say: join([...parts, sayHound(h, now)]), buttons: houndButtons(h) } : { say: join(parts), buttons: unreached.length ? [BUTTON.callInsurer, BUTTON.notNow] : i.decision?.yes ? [BUTTON.paid] : [BUTTON.houndOn, BUTTON.notNow] });
  if (unreached.length) { parts.push(say("I could not get through to the insurer.", "Insurer से phone पर बात नहीं हो पाई।")); if (!h.on) parts.push(say("Shall I phone again?", "क्या मैं फिर से phone करूँ?")); return end(); }
  parts.push(say("I spoke to the insurer about your letter.", "मैंने आपके letter के बारे में insurer से बात की।"));
  if (i.decision?.yes) parts.push(say("They say the claim is approved now. Tell me when the money arrives.", "उनका कहना है कि claim अब approve हो गया है। पैसे आ जाएँ, तो मुझे बताइए।"));
  else if (i.received?.yes === false) parts.push(say(`They say it has not reached them.${i.resend_to?.text ? ` Send it again to: ${i.resend_to.text}.` : " Please send it again."} Keep the receipt.`, `उनका कहना है कि letter उन्हें नहीं मिला। ${i.resend_to?.text ? `दोबारा यहाँ भेजिए: ${i.resend_to.text}।` : "दोबारा भेजिए।"} रसीद संभालकर रखिए।`));
  else {
    parts.push(say("There is no decision yet.", "अभी तक फ़ैसला नहीं हुआ है।"));
    if (i.waiting_for?.text && i.waiting_for.yes !== false) parts.push(say(`They are waiting for: ${i.waiting_for.text}`, `वे इसका इंतज़ार कर रहे हैं: ${i.waiting_for.text}`));
    if (i.review_by?.at) { const { n, en } = daysPromised(i.review_by); parts.push(say(`They promised a decision within ${en}.`, `उन्होंने ${n} दिन में फ़ैसला देने को कहा है।`)); }
  }
  parts.push(...sayPeople(i));
  if (!i.decision?.yes && !h.on) parts.push(say("I can keep after them until there is an answer. That is Hound mode.", "मैं जवाब मिलने तक उनके पीछे लगा रह सकता हूँ। इसे Hound mode कहते हैं।"));
  return end();
}

/** What we send when the calls are over. */
export function composeResult(facts: Facts, now: Date, unreached: Desk[], h: Hound | null = null): Reply {
  const parts: Say[] = [];
  if (unreached.length) parts.push(say(`I could not get through to ${both(unreached).en}.`, `${both(unreached).hi} से phone पर बात नहीं हो पाई।`));
  const f = sayFinding(facts, now);
  if (f.finding.code !== "nothing_yet") parts.push(f);
  if (f.finding.code !== "approved") parts.push(...sayPeople(facts.insurer));
  if (h?.on && !h.over) return { say: join([...parts, sayHound(h, now)]), buttons: houndButtons(h) };
  // The insurer has had its time, or has broken its word: this is what Hound mode is for.
  const offer = h && !unreached.length && f.finding.code === "late";
  const desks = unreached.length ? unreached : desksToCall(f.finding.code, facts);
  if (!desks.length || f.finding.code === "call_later") return { say: join(parts), buttons: [] };
  parts.push(say(`Shall I phone ${both(desks).en} again?`, `क्या मैं ${both(desks).hi} को फिर से phone करूँ?`));
  if (offer) parts.push(say("Or I can keep after them until they decide. That is Hound mode.", "या फिर मैं फ़ैसला होने तक उनके पीछे लगा रह सकता हूँ। इसे Hound mode कहते हैं।"));
  if (offer) return { say: join(parts), buttons: [BUTTON.callInsurer, BUTTON.houndOn, BUTTON.notNow] };
  return { say: join(parts), buttons: [desks.length === 2 ? BUTTON.callBoth : desks[0] === "hospital" ? BUTTON.callHospital : BUTTON.callInsurer, BUTTON.notNow] };
}

/** What the insurer said about a rejection, in the family's words. */
export function composeRejected(facts: Facts, unreached: Desk[], now = new Date(), h: Hound | null = null): Reply {
  if (unreached.length && h?.on && !h.over) return { say: join([say("I could not get through to the insurer.", "Insurer से phone पर बात नहीं हो पाई।"), sayHound(h, now)]), buttons: houndButtons(h) };
  if (unreached.length) return { say: say("I could not get through to the insurer. Shall I phone again?", "Insurer से phone पर बात नहीं हो पाई। क्या मैं फिर से phone करूँ?"), buttons: [BUTTON.callInsurer, BUTTON.notNow] };
  const i = facts.insurer, parts: Say[] = [say("I spoke to the insurer.", "मेरी insurer से बात हो गई।")];
  if (i.reject_reason?.text) parts.push(say(`Reason they gave: ${i.reject_reason.text}`, `उन्होंने यह वजह बताई: ${i.reject_reason.text}`));
  if (i.reject_proof?.text) parts.push(say(`Record they rely on: ${i.reject_proof.text}`, `वे इस record के आधार पर कह रहे हैं: ${i.reject_proof.text}`));
  else if (i.asked.reject_proof) parts.push(say("They did not name any medical record. Your letter should ask for it.", "उन्होंने कोई medical record नहीं बताया। अपने letter में यह ज़रूर माँगिए।"));
  if (i.reject_papers?.text && i.reject_papers.yes !== false) parts.push(say(`Still missing: ${i.reject_papers.text}`, `यह अभी भी बाकी है: ${i.reject_papers.text}`));
  if (i.review) parts.push(i.review.yes ? say("They will review the claim if you write to them.", "आप लिखकर भेजेंगे तो वे claim दोबारा देखेंगे।") : say("They said they will not review it. You can still write to their Grievance Officer.", "उन्होंने कहा कि वे दोबारा नहीं देखेंगे। आप फिर भी उनके Grievance Officer को लिख सकते हैं।"));
  if (i.review_to?.text) parts.push(say(`Send the letter to: ${i.review_to.text}. Please check this address before sending.`, `Letter यहाँ भेजिए: ${i.review_to.text}। भेजने से पहले पता जाँच लीजिए।`));
  if (i.review_by?.at) { const { n, en } = daysPromised(i.review_by); parts.push(say(`They promised a reply within ${en} of getting the letter.`, `उन्होंने letter मिलने के ${n} दिन के अंदर जवाब देने को कहा है।`)); }
  if (parts.length === 1) parts.push(say("They did not give any clear answer.", "उन्होंने कोई साफ़ जवाब नहीं दिया।"));
  parts.push(...sayPeople(i));
  if (h?.on && !h.over) return { say: join([...parts, sayHound(h, now)]), buttons: houndButtons(h) };
  parts.push(say("I can write your review letter now.", "मैं अभी आपका review letter लिख सकता हूँ।"));
  return { say: join(parts), buttons: [BUTTON.letter] };
}

/** A promised time has passed. */
export function composeMissed(m: Extract<EventBody, { type: "promise.missed" }>): Reply {
  const at = formatTime(new Date(m.dueAt)), hospital = m.desk === "hospital";
  return {
    say: say(`${hospital ? "The hospital" : "The insurer"} said it would ${m.topic === "send_by" ? "send the request" : "decide"} by ${at}. That time has passed and we have not heard that it was done. Shall I phone again?`,
      `${hospital ? "Hospital" : "Insurer"} ने कहा था कि ${at} तक ${m.topic === "send_by" ? "request भेज देंगे" : "फ़ैसला बता देंगे"}। वह time निकल गया है और अभी तक कोई ख़बर नहीं है। क्या मैं फिर से phone करूँ?`),
    buttons: [hospital ? BUTTON.callHospital : BUTTON.callInsurer, BUTTON.notNow],
  };
}

/** Only a message that says nothing else. "The insurer sent a letter" is news about the claim. */
const ASKS = (what: string) => new RegExp(`^\\s*(?:(?:my|the|a|show|send|give|write|me|please|mera|meri|mujhe|review|public|मेरा|मेरी|मुझे)\\s+)*(?:${what})(?:\\s+(?:please|do|bhejo|bhejiye|dikhao|dikhaiye|likho|likhiye|chahiye|दो|दीजिए|भेजो|भेजिए|दिखाओ|दिखाइए|लिखो|लिखिए|चाहिए))*[\\s.!?।]*$`, "i");
const ASKS_LETTER = ASKS("letter|chitthi|chithi|complaint|लेटर|चिट्ठी|पत्र"), ASKS_POST = ASKS("post|tweet|linkedin post|पोस्ट|ट्वीट");
export const asksFor = (words: string): "letter:show" | "post:show" | null => (ASKS_LETTER.test(words) ? "letter:show" : ASKS_POST.test(words) ? "post:show" : null);

/** The letter itself follows as its own message, so they can copy it, fill it in and send it. */
export const showLetter = (name: string, to: string, blanks: boolean, sentOn: string | null): Reply => ({
  say: join([say(`Here is your ${name.toLowerCase()}. Send it to: ${to}.`, `यह रहा आपका ${name.toLowerCase()}। इसे यहाँ भेजिए: ${to}।`),
    ...(blanks ? [say("Fill in the parts in [brackets] before you send it.", "भेजने से पहले [brackets] वाली जगहें भर लीजिए।")] : []),
    sentOn ? say(`You sent it on ${sentOn}.`, `आपने इसे ${sentOn} को भेजा था।`) : say("Tell me when you have sent it.", "भेज दें, तो मुझे बताइए।")]),
  buttons: sentOn ? [] : [BUTTON.letterSent],
});
export const NO_LETTER = {
  problem: say("I write a letter when a claim is stuck at discharge or was rejected. Tell me if that has happened.", "जब छुट्टी रुकी हो या claim reject हुआ हो, तब मैं letter लिखता हूँ। ऐसा हो तो बताइए।"),
  discharge: say("I write this complaint once the insurer has had the request for more than three hours. It is not time yet.", "यह शिकायत मैं तब लिखता हूँ, जब insurer को request मिले तीन घंटे से ज़्यादा हो जाएँ। अभी समय नहीं हुआ है।"),
  rejected: say("Please send a photo of the rejection letter first, so that I can answer its reasons.", "पहले rejection letter की photo भेजिए, ताकि मैं उसकी वजहों का जवाब लिख सकूँ।"),
  unwritten: say("I have not written a letter for this claim yet. Shall I show you one?", "इस claim का letter मैंने अभी नहीं लिखा है। क्या दिखाऊँ?"),
};
export const letterNoted = (review: boolean, h: Hound, now: Date): Reply =>
  h.on && !h.over ? { say: join([say("Noted.", "लिख लिया।"), sayHound(h, now)]), buttons: houndButtons(h) }
  : review ? { say: say("Noted. The insurer has one month to answer. I can keep after them until they do. That is Hound mode.", "लिख लिया। जवाब देने के लिए insurer के पास एक महीना है। मैं तब तक उनके पीछे लगा रह सकता हूँ। इसे Hound mode कहते हैं।"), buttons: [BUTTON.houndOn, BUTTON.notNow] }
  : { say: say("Noted. Keep the receipt.", "लिख लिया। रसीद संभालकर रखिए।"), buttons: [] };

/** A post for X and one for LinkedIn. We never post: the family copies the words, or leaves them. */
export const showPosts = (texts: string[]): Reply => ({
  say: say("There is still no result, so here is a post for X, and then one for LinkedIn. Read them, change what you like, and post them yourself. I do not post anything.", "अभी तक नतीजा नहीं आया, इसलिए यह रहा X के लिए एक post, और उसके बाद LinkedIn के लिए। पढ़िए, जो चाहें बदलिए और ख़ुद post कीजिए। मैं कुछ post नहीं करता।"),
  copy: texts, buttons: [BUTTON.postedX, BUTTON.postedLinkedin],
});
/** After a letter the time is counted in days, so only the day is said. */
export const postLater = (due: Date, now: Date, days: boolean): Say => { const at = days ? formatDate(due) : formatWhen(due, now); return say(`The insurer still has time, until ${at}. If there is no result by then, ask me for the post again.`, `Insurer के पास अभी समय है: ${at.replace("Tomorrow", "कल")} तक। तब तक नतीजा न आए, तो मुझसे फिर post माँगिए।`); };
export const NO_POST = {
  none: say("I write a public post when a claim is stuck or rejected and the insurer gives no result in time.", "जब claim रुका हो या reject हुआ हो, और insurer समय पर नतीजा न दे, तब मैं public post लिखता हूँ।"),
  over: say("The insurer has given a result, so there is nothing to post.", "Insurer नतीजा दे चुका है, इसलिए post करने की ज़रूरत नहीं।"),
};
export const POSTED: Reply = { say: say("Noted. If the insurer settles it, tell people how it ended.", "लिख लिया। Insurer मामला निपटा दे, तो लोगों को वह भी बताइए।"), buttons: [] };
export const PAID: Reply = { say: say("That is good news. I have marked the claim as paid, and I will not phone them again about it.", "यह अच्छी ख़बर है। मैंने लिख लिया है कि पैसे मिल गए। अब इस बारे में उन्हें phone नहीं करूँगा।"), buttons: [] };
/** Added to what we tell them when the time they gave the insurer is over. */
export const withPost = (r: Reply): Reply => (r.buttons.length > 2 || r.link ? r : { ...r, say: join([r.say, say("The insurer's time is up. I have also written a public post you can use.", "Insurer का समय पूरा हो गया है। मैंने एक public post भी लिखा है, जिसे आप इस्तेमाल कर सकते हैं।")]), buttons: [...r.buttons, BUTTON.post] });

/** Where their claims are. They sign in there with the same number. */
export const openApp = (link: string): Reply => ({
  say: say("Your claims are here. Sign in with this same mobile number.", "आपके claims यहाँ हैं। इसी mobile number से sign in कीजिए।"), buttons: [], link,
});

export const DELETED: Reply = {
  say: say("Done. I have deleted the papers and voice notes, and what I read from them. I kept the names, so the case can go on. Sarvam's own copies are removed within 8 days.", "हो गया। मैंने papers और voice notes, और उनसे जो पढ़ा था, सब delete कर दिया है। नाम रखे हैं, ताकि case चलता रहे। Sarvam के पास की copy 8 दिन में हट जाती है।"),
  buttons: [],
};
export const FAILED: Reply = { say: TROUBLE.failed, buttons: [] };
export const KEPT: Reply = { say: say("All right, I have kept everything.", "ठीक है, मैंने सब रहने दिया है।"), buttons: [] };
