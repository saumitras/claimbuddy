"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Mic, Square, Volume2, X } from "lucide-react";
import { post } from "./post";
import { useRecorder } from "./recorder";

const MAX_SECONDS = 28;
type Q = { id: string; ask: string; askHi: string; count: number };
type Result = { said: string; points: { text: string; made: boolean }[]; show: string | null };

export function PracticeRoom({ caseId, drills }: { caseId: string; drills: Q[] }) {
  const [lang, setLang] = useState<"hi" | "en">("hi"), [at, setAt] = useState(0);
  const q = drills[at]!;
  return (
    <div className="grid gap-5 lg:grid-cols-[16rem_1fr] lg:items-start">
      <div className="grid gap-4">
        <div role="group" aria-label="Language" className="grid grid-cols-2 gap-1 rounded-xl bg-[#eff2f7] p-1">{([["hi", "हिन्दी"], ["en", "English"]] as const).map(([l, name]) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={`min-h-11 rounded-lg font-semibold lg:min-h-9 ${lang === l ? "bg-card text-ink shadow-card" : "text-soft"}`}>{name}</button>)}</div>
        <ol className="grid gap-0.5">{drills.map((d, i) => <li key={d.id}><button aria-current={i === at ? "step" : undefined} onClick={() => setAt(i)} className={`min-h-11 w-full rounded-lg px-3 text-left font-semibold lg:min-h-9 ${i === at ? "bg-action-wash text-action" : "text-soft hover:bg-wash"}`}>Question {i + 1}</button></li>)}</ol>
      </div>
      <Question key={q.id + lang} q={q} caseId={caseId} lang={lang} next={at < drills.length - 1 ? () => setAt(at + 1) : null} />
    </div>
  );
}

function Question({ q, caseId, lang, next }: { q: Q; caseId: string; lang: "hi" | "en"; next: (() => void) | null }) {
  const [state, setState] = useState<"ready" | "checking">("ready"), [error, setError] = useState(""), [result, setResult] = useState<Result | null>(null), [playing, setPlaying] = useState(false);
  const sound = useRef<HTMLAudioElement | null>(null);
  const mic = useRecorder(MAX_SECONDS, async (wav) => {
    if (!wav) return setError("The recording did not work. Try again, or type your answer.");
    const f = new FormData(); f.set("audio", wav, "answer.wav"); await send(f);
  });
  useEffect(() => () => { sound.current?.pause(); }, []);

  function play() {
    setError(""); sound.current?.pause();
    const a = new Audio(`/api/cases/${caseId}/practice?q=${q.id}&lang=${lang}`); sound.current = a;
    const failed = () => { setPlaying(false); setError("The question could not be played. You can read it here instead."); };
    a.onended = () => setPlaying(false); a.onerror = failed; setPlaying(true); a.play().catch(failed);
  }
  async function send(form: FormData) {
    setState("checking"); setError(""); form.set("q", q.id);
    const r = await post<Result>(`/api/cases/${caseId}/practice`, form);
    if (r.ok) setResult(r.data); else setError(r.error);
    setState("ready");
  }
  async function record() {
    setError(""); setResult(null); sound.current?.pause(); setPlaying(false);
    if (!(await mic.start())) setError("We could not use the microphone. Allow it in the browser, or type your answer.");
  }
  const missed = result?.points.filter((p) => !p.made) ?? [];
  return (
    <div className="grid gap-5">
      <section className="rounded-xl bg-action-wash p-5 sm:p-7">
        <p className="font-semibold text-action">The insurer asks</p>
        <p lang={lang} className="mt-2 max-w-2xl text-2xl font-semibold leading-snug">{lang === "hi" ? q.askHi : q.ask}</p>
        <button className="btn-quiet mt-4" onClick={play} disabled={playing || mic.recording}><Volume2 size={20} aria-hidden /> {playing ? "Playing" : "Hear it"}</button>
      </section>
      <section className="card p-5 sm:p-7" aria-label="Your answer">
        <p className="mb-4 text-soft">There {q.count === 1 ? "is 1 true point" : `are ${q.count} true points`} in your papers that answer this.</p>
        {mic.recording ? <button className="btn w-full sm:w-auto" onClick={mic.stop}><Square size={18} aria-hidden fill="currentColor" /> Stop, {mic.left} seconds left</button> : <button className="btn w-full sm:w-auto" onClick={record} disabled={state === "checking"}><Mic size={20} aria-hidden /> {state === "checking" ? "Listening to your answer" : result ? "Answer again" : "Answer out loud"}</button>}
        <details className="mt-4"><summary className="link inline-flex min-h-8 list-none items-center [&::-webkit-details-marker]:hidden">Type it instead</summary>
          <form className="mt-2 grid gap-2" onSubmit={(e) => { e.preventDefault(); setResult(null); void send(new FormData(e.currentTarget)); }}><textarea name="text" required minLength={3} maxLength={2000} rows={3} aria-label="Your answer" className="field py-2" /><button className="btn-quiet justify-self-start" disabled={state !== "ready" || mic.recording}>Check my answer</button></form>
        </details>
        {error && <p role="alert" className="mt-3 text-alert">{error}</p>}
      </section>
      {result && (
        <section className="card p-5 sm:p-7" aria-live="polite">
          <h2 className="text-2xl font-bold">{!missed.length ? "You made every point." : missed.length === result.points.length ? "The main points were left out." : `You made ${result.points.length - missed.length} of ${result.points.length} points.`}</h2>
          <p className="mt-1 text-soft">We heard: “{result.said}”</p>
          <ul className="mt-4 grid gap-3">{result.points.map((p) => <li key={p.text} className="flex gap-3">{p.made ? <Check aria-hidden className="shrink-0 text-good" /> : <X aria-hidden className="shrink-0 text-alert" />}<span><b>{p.made ? "Said" : "Left out"}:</b> {p.text}</span></li>)}</ul>
          {result.show && <p className="mt-4 rounded-lg bg-wash p-3">Have this open when you answer: {result.show}.</p>}
          {next && <button className="btn mt-5" onClick={next}>Next question</button>}
        </section>
      )}
    </div>
  );
}
