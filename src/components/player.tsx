"use client";
import { useRef, useState } from "react";
import { LoaderCircle, Pause, Play } from "lucide-react";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** Plays a call or a voice note. Nothing is fetched until someone presses play. */
export function Player({ src, label, seconds }: { src: string; label: string; seconds?: number | null }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<"stopped" | "loading" | "playing" | "failed">("stopped"), [at, setAt] = useState(0), [long, setLong] = useState(seconds ?? 0);
  function toggle() {
    const a = audio.current!;
    if (!a.paused) return a.pause();
    if (state === "failed") a.load();
    setState("loading"); a.play().catch(() => setState("failed"));
  }
  return (
    <div className="flex items-center gap-3" role="group" aria-label={label}>
      <audio ref={audio} preload="none" src={src} onPlaying={() => setState("playing")} onPause={() => setState("stopped")} onWaiting={() => setState("loading")} onError={() => setState("failed")} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} onEnded={() => setAt(0)} onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setLong(e.currentTarget.duration)} />
      <button type="button" onClick={toggle} aria-label={state === "playing" ? "Pause" : "Play"} className="grid size-11 shrink-0 place-items-center rounded-full bg-action text-on-action hover:bg-action-dark lg:size-10">
        {state === "loading" ? <LoaderCircle size={18} aria-hidden className="animate-spin motion-reduce:animate-none" /> : state === "playing" ? <Pause size={17} aria-hidden fill="currentColor" strokeWidth={0} /> : <Play size={17} aria-hidden fill="currentColor" strokeWidth={0} className="ml-0.5" />}
      </button>
      {state === "failed" ? <p role="alert" className="text-soft">This recording could not be played. Try again in a minute.</p> : (
        <>
          <input type="range" aria-label="Position" aria-valuetext={long ? `${clock(at)} of ${clock(long)}` : clock(at)} min={0} max={long || 1} step={0.1} value={long ? Math.min(at, long) : 0} disabled={!long || (!at && state !== "playing")} onChange={(e) => { audio.current!.currentTime = Number(e.target.value); setAt(Number(e.target.value)); }} className="track h-6 min-w-0 flex-1" style={{ "--at": `${long ? (at / long) * 100 : 0}%` } as React.CSSProperties} />
          <span className="text-sm tabular-nums text-soft">{at && long ? `${clock(at)} / ${clock(long)}` : at || long ? clock(at || long) : ""}</span>
        </>
      )}
    </div>
  );
}
