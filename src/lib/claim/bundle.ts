import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { titleOf, type Paper, type PaperKind } from "@/lib/chat/papers";
import { turnOf } from "@/lib/exif";
import { formatDate } from "./dates";

/** Every paper of a claim in one PDF, in the order an insurer reads them, with a list in front. */
const ORDER: PaperKind[] = ["rejection_letter", "health_card", "prescription", "approval_letter", "discharge_summary", "final_bill", "receipt", "test_report", "hospital_record", "policy", "other"];
const W = 595.28, H = 841.89, M = 40;
export type Sheet = { paper: Paper; at: Date; mime: string; data: Uint8Array };

/** The built-in PDF fonts have English letters only. */
const plain = (s: string) => s.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").trim();
const fit = (s: string, f: PDFFont, size: number, w: number) => { let t = s; while (t && f.widthOfTextAtSize(t, size) > w) t = t.slice(0, -1); return t === s ? s : `${t.slice(0, -3).trimEnd()}...`; };

export async function bundle(c: { patientName: string; hospitalName: string; insurerName: string; claimNumber: string | null }, sheets: Sheet[], now: Date): Promise<Uint8Array> {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const place = (k: PaperKind) => (ORDER.indexOf(k) + 1 || 99);
  const list = [...sheets].sort((a, b) => place(a.paper.kind) - place(b.paper.kind) || a.at.getTime() - b.at.getTime());
  const ink = rgb(0.09, 0.13, 0.2), soft = rgb(0.38, 0.43, 0.5);
  // The list in front fits 28 papers on a page.
  const fronts: PDFPage[] = Array.from({ length: Math.max(1, Math.ceil(list.length / 28)) }, () => doc.addPage([W, H]));
  const rows: { name: string; page: number; at: Date }[] = [];
  for (const s of list) {
    const page = doc.getPageCount() + 1, name = plain(titleOf(s.paper)) || "Paper";
    try {
      if (s.mime === "application/pdf") {
        const src = await PDFDocument.load(s.data);
        for (const p of await doc.copyPages(src, src.getPageIndices())) doc.addPage(p);
      } else {
        const img = s.mime === "image/png" ? await doc.embedPng(s.data) : await doc.embedJpg(s.data), turn = s.mime === "image/png" ? 1 : turnOf(s.data), side = turn === 6 || turn === 8;
        const w = side ? img.height : img.width, h = side ? img.width : img.height, wide = w > h * 1.15, [pw, ph] = wide ? [H, W] : [W, H], k = Math.min((pw - M) / w, (ph - M) / h), bw = w * k, bh = h * k, x = (pw - bw) / 2, y = (ph - bh) / 2;
        const at = turn === 6 ? { x, y: y + bh, rotate: degrees(-90) } : turn === 8 ? { x: x + bw, y, rotate: degrees(90) } : turn === 3 ? { x: x + bw, y: y + bh, rotate: degrees(180) } : { x, y };
        doc.addPage([pw, ph]).drawImage(img, { ...at, width: img.width * k, height: img.height * k });
      }
    } catch {
      // A locked PDF cannot be copied. Say so, rather than leave it out quietly.
      while (doc.getPageCount() >= page) doc.removePage(doc.getPageCount() - 1);
      doc.addPage([W, H]).drawText(`${fit(name, bold, 14, W - 2 * M)}`, { x: M, y: H - 80, size: 14, font: bold, color: ink });
      doc.getPage(doc.getPageCount() - 1).drawText("This file is locked or damaged, so it could not be added here. Attach it separately.", { x: M, y: H - 104, size: 11, font, color: ink });
    }
    rows.push({ name, page, at: s.at });
  }
  let y = H - 70;
  const front = fronts[0]!, line = (t: string, size: number, f = font, color = ink) => { if (t) { front.drawText(fit(t, f, size, W - 2 * M), { x: M, y, size, font: f, color }); y -= size + 8; } };
  line("Papers of this claim", 20, bold);
  for (const [k, v] of [["Patient", c.patientName], ["Hospital", c.hospitalName], ["Insurer", c.insurerName], ["Claim number", c.claimNumber ?? ""]] as const) if (plain(v)) line(`${k}: ${plain(v)}`, 11);
  line(`${list.length === 1 ? "1 paper" : `${list.length} papers`}, put together on ${formatDate(now)}`, 11, font, soft);
  rows.forEach((r, i) => {
    const page = fronts[Math.floor(i / 28)]!, top = i < 28 ? H - 210 : H - 70, ry = top - (i % 28) * 21;
    page.drawText(fit(`${i + 1}. ${r.name}`, font, 11, 330), { x: M, y: ry, size: 11, font, color: ink });
    page.drawText(`added ${formatDate(r.at)}`, { x: 380, y: ry, size: 10, font, color: soft });
    page.drawText(`page ${r.page}`, { x: 500, y: ry, size: 11, font, color: ink });
  });
  doc.setTitle(plain(`Claim papers, ${c.patientName}`)); doc.setCreator("ClaimBuddy"); doc.setProducer("ClaimBuddy");
  return doc.save();
}
