"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Dog, FileText, IdCard, LoaderCircle, Mic, Paperclip, Phone, SendHorizontal, Square, Trash2, Volume2, X } from "lucide-react";
import { formatWhen } from "@/lib/case/time";
import type { CallNeed } from "@/lib/case/calling";
import type { Chat, ChatClaim, ChatLine } from "@/lib/server/chat";
import { Player } from "./player";
import { post } from "./post";
import { useRecorder } from "./recorder";
import { smaller } from "./upload";

const START = [{ id: "kind:stay", title: "Going to hospital, or admitted" }, { id: "kind:discharge", title: "The patient is waiting to go home" }, { id: "kind:rejected", title: "The claim was rejected" }];
type Sending = { text: string; files: string[]; voice: boolean };

/** Talking to ClaimBuddy: the same conversation as on WhatsApp, with nothing but this page. */
export function ChatRoom({ initial, claim, now: startNow }: { initial: Chat; claim: string | null; now: number }) {
  const [chat, setChat] = useState(initial), [about, setAbout] = useState<string>(claim ?? initial.current ?? "new"), [now, setNow] = useState(startNow);
  const [text, setText] = useState(""), [files, setFiles] = useState<File[]>([]), [sending, setSending] = useState<Sending | null>(null), [error, setError] = useState(""), [offline, setOffline] = useState(false), [asking, setAsking] = useState(false), [clearing, setClearing] = useState(false);
  const picker = useRef<HTMLInputElement>(null), cards = useRef<HTMLInputElement>(null), box = useRef<HTMLTextAreaElement>(null), end = useRef<HTMLDivElement>(null);
  const mic = useRecorder(110, (wav) => { if (wav) void send({ wav }); else setError("The recording did not work. Try again, or type it."); });

  useEffect(() => {
    const source = new EventSource("/api/chat/live");
    source.onmessage = (m) => { const c = JSON.parse(m.data) as Chat; setChat(c); setOffline(false); setNow(Date.now()); };
    source.addEventListener("gone", () => window.location.assign("/enter"));
    source.onerror = () => setOffline(true);
    return () => source.close();
  }, []);
  // An answer may open a claim, or move to another one.
  useEffect(() => { if (chat.current) setAbout(chat.current); }, [chat.current]);
  const last = chat.lines.at(-1)?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [last, sending]);

  async function send(x: { tap?: { id: string; title: string }; wav?: Blob; card?: File[]; claim?: string | null }) {
    const own = !x.tap && !x.wav && !x.card, words = own ? text.trim() : "", papers = x.card ?? (own ? files : []);
    if (!x.tap && !x.wav && !words && !papers.length) return;
    setError(""); setSending({ text: x.tap?.title ?? words, files: papers.map((f) => f.name), voice: !!x.wav });
    const form = new FormData();
    form.set("claim", x.claim ?? about);
    if (x.tap) form.set("tap", x.tap.id);
    if (words) form.set("text", words);
    if (x.wav) form.set("audio", x.wav, "voice.wav");
    for (const f of papers) form.append("file", await smaller(f), f.name);
    if (own) { setText(""); setFiles([]); }
    const r = await post("/api/chat", form);
    setSending(null);
    if (!r.ok) { setError(r.error); if (words) setText(words); if (papers.length) setFiles([...papers, ...(own ? [] : files)].slice(0, 6)); }
    if (!x.tap) box.current?.focus({ preventScroll: true });
  }
  async function clear() {
    setClearing(true); setError("");
    const r = await post("/api/chat", {}, "DELETE");
    setClearing(false); setAsking(false);
    if (!r.ok) return setError(r.error);
    setChat((c) => ({ ...c, lines: [], current: null })); setAbout("new");
  }
  const live = chat.lines.at(-1), idle = !sending && !mic.recording && !clearing, chosen = chat.claims.find((c) => c.id === about);
  return (
    <div className="mx-auto -mb-9 flex min-h-[calc(100dvh-9.75rem)] max-w-3xl flex-col lg:-mb-12 lg:min-h-[calc(100dvh-6rem)]">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-4 max-sm:w-full max-sm:justify-between"><h1 className="text-3xl font-bold tracking-[-0.02em]">Chat</h1>
          {chat.lines.length > 0 && !asking && <button type="button" className="inline-flex min-h-11 items-center gap-1.5 text-soft hover:text-ink disabled:opacity-50 lg:min-h-9" disabled={!idle} onClick={() => setAsking(true)}><Trash2 size={16} strokeWidth={1.7} aria-hidden /> Clear chat</button>}</div>
        {chat.claims.length > 0 && (
          <label className="flex min-w-0 items-center gap-2 text-soft max-sm:w-full"><span className="shrink-0">About</span>
            <select className="field max-w-xs !text-ink max-sm:max-w-none" value={about} disabled={!idle} onChange={(e) => setAbout(e.target.value)}>{chat.claims.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}<option value="new">A new claim</option></select>
          </label>
        )}
      </header>
      {asking && (
        <div className="card mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4" role="group" aria-label="Clear the chat">
          <div><p className="font-semibold">Clear the whole chat?</p><p className="text-soft">Your claims, papers and calls stay. This cannot be undone.</p></div>
          <div className="flex gap-2.5"><button type="button" className="btn" disabled={!idle} onClick={() => void clear()}>{clearing ? "Clearing" : "Yes, clear it"}</button><button type="button" className="btn-quiet" autoFocus disabled={clearing} onClick={() => setAsking(false)}>Keep it</button></div>
        </div>
      )}
      {offline && <p role="status" className="mt-3 text-alert">Connection lost. Trying again.</p>}

      <div className="flex flex-1 flex-col justify-end py-6">
        {!chat.lines.length && !sending ? (
          <section className="my-auto py-6 text-center">
            <h2 className="text-2xl font-bold">Start with the health insurance card</h2>
            <p className="mx-auto mt-1 max-w-md text-soft">It has the patient, the insurer and the member number, so you type less. Add the front and the back.</p>
            <button className="btn mt-5" disabled={!idle} onClick={() => cards.current?.click()}><IdCard aria-hidden /> Add the card</button>
            <p className="mx-auto mt-8 max-w-md text-soft">No card with you? Say or type what happened, in any Indian language, or pick one:</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2.5">{START.map((s) => <button key={s.id} className="btn-quiet" onClick={() => void send({ tap: s })}>{s.title}</button>)}</div>
          </section>
        ) : (
          <ol className="grid gap-5" aria-live="polite">
            {chat.lines.map((l, i) => <li key={l.id} className="grid"><Bubble l={l} now={now} gap={!i || Date.parse(l.at) - Date.parse(chat.lines[i - 1]!.at) > 10 * 60_000} />
              {l === live && !l.mine && l.buttons.length > 0 && <div className="mt-3 flex flex-wrap gap-2.5">{l.buttons.some((b) => b.id === "card:no") && <button className="btn" disabled={!idle} onClick={() => cards.current?.click()}><IdCard aria-hidden /> Add the card</button>}{l.buttons.map((b, k) => <button key={b.id} className={k || b.id === "card:no" ? "btn-quiet" : "btn"} disabled={!idle} onClick={() => void send({ tap: b, claim: l.caseId ?? about })}>{b.title}{b.en && <span lang="en" className="font-normal opacity-80">{b.en}</span>}</button>)}</div>}
            </li>)}
            {sending && <li className="grid gap-5">
              <div className="max-w-[85%] justify-self-end rounded-xl bg-action-wash px-4 py-2.5 opacity-70">{sending.voice ? "Voice note" : sending.text && <p className="whitespace-pre-line break-words">{sending.text}</p>}{sending.files.map((f) => <p key={f} className="truncate text-soft">{f}</p>)}</div>
              <p role="status" className="flex items-center gap-2 text-soft"><LoaderCircle size={17} aria-hidden className="animate-spin motion-reduce:animate-none" />{sending.files.length ? "Reading your papers. This takes a few seconds, and a full policy up to a minute." : sending.voice ? "Listening" : "Reading"}</p>
            </li>}
          </ol>
        )}
      </div>

      <form className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 -mx-1 bg-paper px-1 pb-2 lg:bottom-0 lg:pb-5" onSubmit={(e) => { e.preventDefault(); if (idle) void send({}); }}>
        {error && <p role="alert" className="mb-2 text-alert">{error}</p>}
        <input ref={cards} type="file" accept="image/jpeg,image/png,application/pdf" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { const card = [...(e.target.files ?? [])].slice(0, 6); e.target.value = ""; if (card.length) void send({ card }); }} />
        {chosen && <CallBar key={chosen.id} claim={chosen} disabled={!idle} tap={(tap) => void send({ tap })} />}
        <div className="card lift p-2 focus-within:border-action-mid">
          {files.length > 0 && <ul className="mb-1 flex flex-wrap gap-2 px-1 pt-1">{files.map((f, i) => <li key={i} className="flex max-w-full items-center gap-1.5 rounded-lg bg-wash py-1 pl-2.5 pr-1"><FileText size={15} aria-hidden className="shrink-0 text-soft" /><span className="truncate">{f.name}</span><button type="button" className="grid size-8 place-items-center text-soft hover:text-alert lg:size-6" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, k) => k !== i))}><X size={15} aria-hidden /></button></li>)}</ul>}
          {mic.recording ? (
            <div className="flex items-center gap-2">
              <span className="flex min-h-11 flex-1 items-center gap-2.5 px-2" role="status"><span aria-hidden className="on-line size-2.5 rounded-full bg-alert" />Recording<span className="tabular-nums text-soft">{mic.left < 20 ? `${mic.left} seconds left` : ""}</span></span>
              <button type="button" className="min-h-11 px-3 text-soft hover:text-ink" onClick={mic.cancel}>Cancel</button><button type="button" className="btn" onClick={mic.stop}><Square aria-hidden fill="currentColor" /> Send</button>
            </div>
          ) : (
            <div className="flex items-end gap-1">
              <input ref={picker} type="file" accept="image/jpeg,image/png,application/pdf" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { setFiles([...files, ...(e.target.files ?? [])].slice(0, 6)); e.target.value = ""; }} />
              <Tool label="Add photos or a PDF" onClick={() => picker.current?.click()} disabled={!idle}><Paperclip size={19} strokeWidth={1.7} aria-hidden /></Tool>
              <textarea ref={box} rows={1} aria-label="Message" placeholder="Write a message" maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-base leading-6 outline-none placeholder:text-soft lg:min-h-10 lg:py-2 lg:text-[0.875rem]"
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); if (idle) void send({}); } }} />
              {text.trim() || files.length ? <button className="btn !px-3" disabled={!idle} aria-label="Send"><SendHorizontal aria-hidden /></button>
                : <Tool label="Record a voice note" disabled={!idle} onClick={async () => { setError(""); if (!(await mic.start())) setError("We could not use the microphone. Allow it in the browser, or type your message."); }}><Mic size={19} strokeWidth={1.7} aria-hidden /></Tool>}
            </div>
          )}
        </div>
      </form>
      <div ref={end} className="scroll-mb-40" />
    </div>
  );
}
const Tool = ({ label, children, ...x }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" aria-label={label} title={label} className="grid size-11 shrink-0 place-items-center rounded-lg text-soft hover:bg-wash hover:text-ink disabled:opacity-50 lg:size-10" {...x}>{children}</button>;

function Bubble({ l, now, gap }: { l: ChatLine; now: number; gap: boolean }) {
  const when = gap && <time dateTime={l.at} className="mb-3 justify-self-center text-sm text-soft">{formatWhen(new Date(l.at), new Date(now))}</time>;
  if (l.mine) return (
    <>{when}
      <div className="max-w-[85%] justify-self-end rounded-xl bg-action-wash px-4 py-2.5">
        {l.kind === "paper" ? (l.fileId ? <a href={`/api/files/${l.fileId}`} target="_blank" rel="noreferrer" className="link flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- private file, never optimised or cached */}
          {l.image ? <img src={`/api/files/${l.fileId}`} alt="The photo you sent" className="h-44 rounded-lg" /> : <><FileText size={18} aria-hidden />The PDF you sent</>}
        </a> : <span className="text-soft">A photo we did not keep</span>) : <>
          {l.kind === "voice" && l.fileId && <div className="mb-2 w-64 max-w-full"><Player src={`/api/files/${l.fileId}`} label="Your voice note" /></div>}
          <p className="whitespace-pre-line break-words">{l.kind === "voice" ? `“${l.text}”` : l.text}</p>
        </>}
      </div>
    </>
  );
  return (
    <>{when}
      <div className="max-w-[95%] justify-self-start">
        <p className="whitespace-pre-line break-words"><Bold text={l.text} /></p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-4"><Listen id={l.id} />{l.caseId && <Link href={`/cases/${l.caseId}`} className="text-sm text-soft hover:text-action">Open the claim</Link>}</p>
      </div>
    </>
  );
}
const NEEDS: Record<CallNeed, string> = {
  problem: "To call, first tell me if the patient is waiting to go home, or the claim was rejected.",
  insurer: "To call, first add the health card or tell me the insurer.", hospital: "To call, first tell me which hospital.", letter: "To call, first add the rejection letter.",
};
/** Phone the insurer at any point in the conversation. The switch decides how: one polite call, or call after call until there is a result. */
function CallBar({ claim: c, disabled, tap }: { claim: ChatClaim; disabled: boolean; tap: (t: { id: string; title: string }) => void }) {
  const [ready, setReady] = useState(false), firm = c.hound || ready;
  useEffect(() => { if (c.hound) setReady(false); }, [c.hound]);
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
      {/* Turning the switch on calls nobody. The button is the yes. */}
      <button type="button" className="btn" disabled={disabled || !!c.need || c.calling} onClick={() => tap(firm && !c.hound ? { id: "hound:on", title: "Start Hound mode" } : { id: "call:insurer", title: "Yes, call insurer" })}><Phone aria-hidden />{c.calling ? "On the phone" : "Call the insurer"}</button>
      <button type="button" role="switch" aria-checked={firm} disabled={disabled || !!c.need} className="group inline-flex min-h-11 items-center gap-2.5 font-semibold disabled:opacity-50 lg:min-h-9"
        onClick={() => { if (c.hound) tap({ id: "hound:off", title: "Stop Hound mode" }); else setReady(!ready); }}>
        <Dog size={17} strokeWidth={1.7} aria-hidden className={firm ? "text-action" : "text-soft"} />Hound mode
        <span aria-hidden className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors ${firm ? "bg-action" : "bg-[#b9c3d3]"}`}><span className={`size-5 rounded-full bg-card transition-transform motion-reduce:transition-none ${firm ? "translate-x-4" : ""}`} /></span>
      </button>
      <span className="min-w-0 text-sm text-soft max-sm:w-full" role="status">{c.need ? NEEDS[c.need] : c.calling ? "Your own phone is the insurer's desk." : c.hound ? "On. It keeps calling until there is a result." : firm ? "Press Call to start. It keeps calling until there is a result." : "One polite call. Your own phone rings."}</span>
    </div>
  );
}
/** We mark a verdict with stars, as WhatsApp does. */
const Bold = ({ text }: { text: string }) => <>{text.split(/(\*[^*\n]+\*)/).map((s, i) => (/^\*[^*]+\*$/.test(s) ? <b key={i}>{s.slice(1, -1)}</b> : s))}</>;

function Listen({ id }: { id: number }) {
  const [state, setState] = useState<"ready" | "loading" | "playing" | "failed">("ready"), sound = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => sound.current?.pause(), []);
  function toggle() {
    if (state === "playing") { sound.current?.pause(); return setState("ready"); }
    const a = (sound.current ??= new Audio(`/api/chat/${id}/voice`));
    a.onplaying = () => setState("playing"); a.onended = () => setState("ready"); a.onerror = () => { sound.current = null; setState("failed"); };
    a.currentTime = 0; setState("loading"); a.play().catch(() => { sound.current = null; setState("failed"); });
  }
  return <button className="-my-1 inline-flex min-h-8 items-center gap-1.5 text-sm text-soft hover:text-action" disabled={state === "loading"} onClick={toggle}>{state === "playing" ? <Square size={13} aria-hidden fill="currentColor" /> : <Volume2 size={15} aria-hidden />}{{ ready: "Listen", loading: "Getting the voice", playing: "Stop", failed: "Could not play it. Try again" }[state]}</button>;
}
