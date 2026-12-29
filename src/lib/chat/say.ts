import type { Desk } from "@/lib/case/events";
import { compare, type Finding, type FindingCode } from "@/lib/case/compare";
import type { Fact, Facts } from "@/lib/case/facts";
import { formatTime } from "@/lib/case/time";

/**
 * Every sentence we send, written by hand in English and Hindi. A translation model once turned
 * "ask them for proof" into "give proof", so models only handle the other languages, and are checked.
 */
export type Say = { en: string; hi: string };
export const say = (en: string, hi: string): Say => ({ en, hi });
export const join = (parts: Say[], sep = "\n\n"): Say => ({ en: parts.map((p) => p.en).join(sep), hi: parts.map((p) => p.hi).join(sep) });

const at = (f: Fact | undefined) => (f?.at ? formatTime(new Date(f.at)) : null);
const about = (f: Fact) => (f.timeBasis === "relative" ? "करीब " : "");

export function sayFinding(facts: Facts, now: Date): Say & { finding: Finding } {
  const f = compare(facts, now);
  const h = facts.hospital.sent_at;
  const headline = f.code === "sent_not_received" && h?.at ? f.headline.replace("sent the request.", `sent the request ${h.timeBasis === "relative" ? "about" : "at"} ${at(h)}.`) : f.headline;
  return { en: `${headline} ${f.next}`, hi: hindi(facts, f, now), finding: f };
}

function hindi({ hospital: h, insurer: i }: Facts, f: Finding, now: Date): string {
  const paper = (x: Fact | undefined) => x?.text ?? "एक paper, जिसका नाम उन्होंने नहीं बताया";
  switch (f.code) {
    case "approved": return "Insurer का कहना है कि approval हो गया है। Hospital desk से पक्का कीजिए और discharge शुरू करवाइए।";
    case "resent": return `Hospital ने request${h.resend?.at ? ` ${about(h.resend)}${at(h.resend)} पर` : ""} दोबारा भेज दी है। अब insurer से पूछना है कि उन्हें मिली या नहीं। उनके तीन घंटे तब शुरू होंगे जब request उन्हें मिलेगी।`;
    case "sent_not_received":
      return `Hospital का कहना है कि request${h.sent_at?.at ? ` ${about(h.sent_at)}${at(h.sent_at)} पर` : ""} भेज दी है। Insurer का कहना है कि उन्हें नहीं मिली। Hospital desk से कहिए कि इसे दोबारा भेजें${h.reference?.text ? ` और reference number ${h.reference.text} बताएँ` : ""}, और भेजने का time लिख लें।`;
    case "not_sent": {
      const by = at(h.send_by);
      const also = i.waiting_for?.yes && i.waiting_for.text ? ` Insurer को यह भी चाहिए होगा: ${i.waiting_for.text}।` : "";
      if (h.missing?.from === "family")
        return `Hospital को आपसे यह चाहिए: ${paper(h.missing)}। इसे अभी hospital के insurance desk पर दे दीजिए। इसके बिना वे request नहीं भेज सकते।${by ? ` उन्होंने कहा है कि ${by} तक भेज देंगे।` : ""}${also}`;
      return `Hospital ने अभी तक request नहीं भेजी है।${h.missing?.text ? ` अभी यह बाकी है: ${h.missing.text}।` : ""} ${by ? `उन्होंने कहा है कि ${by} तक भेज देंगे।` : "Desk से पूछिए कि कितने बजे तक भेजेंगे।"}${also}`;
    }
    case "waiting_for_paper":
      if (f.whoActs === "family") return `Insurer को आपसे यह चाहिए: ${paper(i.waiting_for)}। इसे जल्दी भेज दीजिए और भेजने का time लिख लीजिए। Insurer का कहना है कि approval इसी वजह से रुका है।`;
      return `Insurer इसका इंतज़ार कर रहा है: ${paper(i.waiting_for)}। Hospital desk से कहिए कि इसे अभी भेजें और time लिख लें।`;
    case "clock_unknown": return "Insurer को request मिल गई है, लेकिन उन्होंने यह नहीं बताया कि कब मिली। तीन घंटे कब पूरे होंगे, यह जानने के लिए वह time चाहिए।";
    case "late": return "Insurer को request मिले तीन घंटे से ज़्यादा हो गए हैं। उनसे अभी फ़ैसला माँगिए। Hospital में extra रुकने का bill संभालकर रखिए।";
    case "clock_running": return `Insurer को request मिल गई है। ${i.decision_by?.at && new Date(i.decision_by.at) > now ? `उन्होंने ${at(i.decision_by)} तक फ़ैसला देने को कहा है। नियम के हिसाब से ` : ""}Approval ${formatTime(f.clock!.dueAt)} तक आ जाना चाहिए। अभी आपको कुछ भेजने की ज़रूरत नहीं है।`;
    case "one_side_only":
      return h.sent?.yes ? `Hospital का कहना है कि request${h.sent_at?.at ? ` ${about(h.sent_at)}${at(h.sent_at)} पर` : ""} भेज दी है। अब insurer से पूछना है कि उन्हें मिली या नहीं।` : "Insurer को अभी तक discharge की request नहीं मिली है। Hospital desk से पूछिए कि भेजी है या नहीं।";
    case "call_later": {
      const d = (["hospital", "insurer"] as const).find((x) => ({ hospital: h, insurer: i })[x].callback?.at)!;
      return `${d === "hospital" ? "Hospital" : "Insurer"} ने ${at({ hospital: h, insurer: i }[d].callback)} पर दोबारा phone करने को कहा है।`;
    }
    case "nothing_yet": return "अभी तक hospital या insurer से कोई जवाब नहीं मिला है।";
  }
}

/** Who is worth phoning next. Empty when the family or a desk has to do something first. */
export function desksToCall(code: FindingCode, facts: Facts): Desk[] {
  if (code === "nothing_yet") return ["hospital", "insurer"];
  if (code === "resent" || code === "clock_unknown" || code === "late") return ["insurer"];
  if (code === "one_side_only") return facts.hospital.sent ? ["insurer"] : ["hospital"];
  if (code === "call_later") return (["hospital", "insurer"] as const).filter((d) => facts[d].callback?.at);
  return [];
}
