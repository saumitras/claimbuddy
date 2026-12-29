/** Cuts a plain 16-bit WAV into pieces of at most `maxSeconds`. Null if it is not one. Sarvam's quick transcription takes 30 seconds at a time. */
export function splitWav(file: Uint8Array, maxSeconds = 28): Uint8Array[] | null {
  const b = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  if (b.length < 44 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WAVE") return null;
  let fmt: Buffer | null = null, pcm: Buffer | null = null;
  for (let p = 12; p + 8 <= b.length && !pcm; ) {
    const id = b.toString("latin1", p, p + 4), size = b.readUInt32LE(p + 4), body = b.subarray(p + 8, p + 8 + size);
    if (id === "fmt ") fmt = body; else if (id === "data") pcm = body;
    p += 8 + size + (size % 2);
  }
  if (!fmt || fmt.length < 16 || !pcm || fmt.readUInt16LE(0) !== 1 || fmt.readUInt16LE(14) !== 16) return null;
  const perSecond = fmt.readUInt32LE(8), frame = fmt.readUInt16LE(12);
  if (!perSecond || !frame) return null;
  const step = Math.floor((perSecond * maxSeconds) / frame) * frame, pieces: Uint8Array[] = [];
  for (let at = 0; at < pcm.length; at += step) {
    const part = pcm.subarray(at, at + step), head = Buffer.alloc(44);
    head.write("RIFF", 0, "latin1"); head.writeUInt32LE(36 + part.length, 4); head.write("WAVEfmt ", 8, "latin1"); head.writeUInt32LE(16, 16);
    fmt.copy(head, 20, 0, 16); head.write("data", 36, "latin1"); head.writeUInt32LE(part.length, 40);
    pieces.push(Buffer.concat([head, part]));
  }
  return pieces;
}
