"use client";
import { useEffect, useState } from "react";
import { formatTime } from "@/lib/case/time";

/** Counts the insurer's three hours, to the second. */
export function Clock({ startedAt, dueAt, estimated, now: start }: { startedAt: number; dueAt: number; estimated: boolean; now: number }) {
  const [now, setNow] = useState(start);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = dueAt - now, s = Math.floor(Math.abs(left) / 1000), two = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="md:text-right">
      <p className={`text-4xl font-semibold leading-none tracking-[-0.03em] tabular-nums ${left < 0 ? "text-alert" : ""}`}>{Math.floor(s / 3600)}:{two(Math.floor(s / 60) % 60)}:{two(s % 60)}</p>
      <p className="mt-1.5">{left < 0 ? "past the three hours" : "left of the three hours"}</p>
      <p className="text-sm text-soft">The insurer got it {estimated ? "at about" : "at"} {formatTime(new Date(startedAt))}</p>
    </div>
  );
}
