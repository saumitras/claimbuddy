/**
 * Cuts an Ogg Opus voice note into shorter playable pieces without re-encoding.
 * Sarvam's quick transcription takes at most 30 seconds at a time.
 */
export function splitOgg(file: Uint8Array, maxSeconds = 28): Uint8Array[] {
  const b = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  const pages: { data: Buffer; end: number }[] = [];
  for (let p = 0; p + 27 <= b.length && b.toString("latin1", p, p + 4) === "OggS"; ) {
    const segments = b[p + 26]!;
    let size = 27 + segments;
    for (let i = 0; i < segments; i++) size += b[p + 27 + i] ?? 0;
    if (p + size > b.length) break;
    pages.push({ data: b.subarray(p, p + size), end: Number(b.readBigInt64LE(p + 6)) / 48_000 });
    p += size;
  }
  // The first pages (position 0) describe the stream, and every piece needs them.
  const firstAudio = pages.findIndex((x) => x.end > 0);
  if (firstAudio < 1) return [file];
  const header = pages.slice(0, firstAudio).map((x) => x.data);
  const pieces: Buffer[][] = [[]];
  let start = 0, last = 0;
  for (const page of pages.slice(firstAudio)) {
    if (page.end - start > maxSeconds && pieces.at(-1)!.length) { pieces.push([]); start = last; }
    pieces.at(-1)!.push(page.data);
    if (page.end > 0) last = page.end;
  }
  return pieces.length === 1 ? [file] : pieces.map((x) => Buffer.concat([...header, ...x]));
}
