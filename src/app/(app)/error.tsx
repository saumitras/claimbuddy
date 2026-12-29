"use client";
export default function Failed({ retry }: { retry: () => void }) {
  return <div className="py-10"><h1 className="text-3xl font-bold">This page did not load</h1><p className="mt-2 text-soft">Nothing was lost. Try again in a moment.</p><button className="btn mt-5" onClick={() => retry()}>Try again</button></div>;
}
