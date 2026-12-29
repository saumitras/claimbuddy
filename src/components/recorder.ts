"use client";
import { useEffect, useRef, useState } from "react";

/** Speech recognition wants a plain 16 kHz WAV. Browsers record other formats, so we convert here. */
async function toWav(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext(), audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  void ctx.close();
  const rate = 16_000, off = new OfflineAudioContext(1, Math.ceil(audio.duration * rate), rate), src = off.createBufferSource();
  src.buffer = audio; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0), v = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (at: number, s: string) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, pcm.length * 2, true);
  pcm.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true));
  return new Blob([v], { type: "audio/wav" });
}

/** Records the microphone. `onDone` gets the sound, or null if it could not be used. */
export function useRecorder(maxSeconds: number, onDone: (wav: Blob | null) => void) {
  const [recording, setRecording] = useState(false), [left, setLeft] = useState(maxSeconds);
  const rec = useRef<MediaRecorder | null>(null), done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  const drop = () => { const m = rec.current; if (m?.state === "recording") { m.onstop = null; m.stop(); } m?.stream.getTracks().forEach((t) => t.stop()); };
  useEffect(() => drop, []);
  useEffect(() => { if (!recording) return; const t = setInterval(() => setLeft((n) => n - 1), 1000); return () => clearInterval(t); }, [recording]);
  useEffect(() => { if (left <= 0 && rec.current?.state === "recording") rec.current.stop(); }, [left]);
  /** False when the microphone may not be used. */
  async function start(): Promise<boolean> {
    const stream = await navigator.mediaDevices?.getUserMedia({ audio: true }).catch(() => null);
    if (!stream) return false;
    const m = new MediaRecorder(stream), parts: Blob[] = []; rec.current = m;
    m.ondataavailable = (e) => parts.push(e.data);
    m.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop()); setRecording(false);
      done.current(await toWav(new Blob(parts, { type: m.mimeType })).catch(() => null));
    };
    setLeft(maxSeconds); m.start(); setRecording(true);
    return true;
  }
  return { recording, left, start, stop: () => rec.current?.stop(), cancel: () => { drop(); setRecording(false); } };
}
