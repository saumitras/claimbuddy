"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Camera, Check, LoaderCircle } from "lucide-react";
import type { PaperKind } from "@/lib/chat/papers";
import { post } from "./post";
import { PAPER_NAME } from "./words";

/** Phone cameras make huge photos. A page is just as readable at 2,600 pixels. */
export async function smaller(f: File): Promise<Blob> {
  if (!f.type.startsWith("image/") || f.size < 3_000_000) return f;
  const img = await createImageBitmap(f).catch(() => null);
  if (!img) return f;
  const k = Math.min(1, 2600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return (await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.88))) ?? f;
}

type Row = { name: string; state: "reading" | "done" | "failed"; note: string };
/** Sends photos or PDFs one at a time and says what each one turned out to be. */
export function Upload({ caseId, answers, label = "Take a photo or choose a file", quiet, onDone }: { caseId: string; answers?: string; label?: string; quiet?: boolean; onDone?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const busy = rows.some((r) => r.state === "reading");
  async function send(files: FileList | null) {
    const list = [...(files ?? [])].slice(0, 8);
    if (input.current) input.current.value = "";
    setRows(list.map((f) => ({ name: f.name, state: "reading", note: "Reading it" })));
    let good = 0;
    for (const [i, f] of list.entries()) {
      const form = new FormData();
      form.set("file", await smaller(f), f.name);
      if (answers) form.set("answers", answers);
      const r = await post<{ kind: PaperKind }>(`/api/cases/${caseId}/papers`, form);
      if (r.ok) good++;
      setRows((old) => old.map((x, k) => (k === i ? (r.ok ? { ...x, state: "done", note: answers ? "Added" : PAPER_NAME[r.data.kind] } : { ...x, state: "failed", note: r.error }) : x)));
    }
    if (good) onDone?.();
  }
  return (
    <div>
      <input ref={input} type="file" accept="image/jpeg,image/png,application/pdf" multiple={!answers} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => send(e.target.files)} />
      <button type="button" className={quiet ? "btn-quiet" : "btn w-full sm:w-auto"} disabled={busy} onClick={() => input.current?.click()}><Camera size={20} aria-hidden /> {busy ? "Reading" : label}</button>
      {rows.length > 0 && (
        <ul className="mt-3 grid gap-2" role="status">
          {rows.map((r, i) => <li key={i} className="flex items-start gap-2">{r.state === "reading" ? <LoaderCircle size={20} aria-hidden className="mt-0.5 shrink-0 animate-spin text-soft motion-reduce:animate-none" /> : r.state === "done" ? <Check size={20} aria-hidden className="mt-0.5 shrink-0 text-good" /> : <span aria-hidden className="w-5 shrink-0 text-center font-bold text-alert">!</span>}<span className="min-w-0 break-words"><b>{r.note}</b> <span className="text-soft">{r.name}</span></span></li>)}
        </ul>
      )}
    </div>
  );
}

export function AddPaper({ cases }: { cases: { id: string; name: string }[] }) {
  const router = useRouter();
  const [id, setId] = useState(cases[0]!.id), [done, setDone] = useState(false);
  return (
    <div className="card grid gap-5 p-5">
      <label className="grid gap-1 font-semibold">Which claim?<select className="field font-normal" value={id} onChange={(e) => { setId(e.target.value); setDone(false); }}>{cases.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <Upload key={id} caseId={id} onDone={() => setDone(true)} />
      {done && <button className="btn-quiet" onClick={() => router.push(`/cases/${id}?tab=papers`)}>See it in the claim</button>}
      <p className="text-soft">JPG, PNG or PDF, up to 9 MB. Please do not send Aadhaar or PAN. We do not need them, and we do not keep them.</p>
    </div>
  );
}
