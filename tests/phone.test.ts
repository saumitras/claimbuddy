import { describe, expect, it } from "vitest";
import { splitWav } from "@/lib/chat/wav";
import { e164, indianMobile } from "@/lib/phone";

describe("indianMobile", () => {
  it.each(["9800000001", "098000 00001", "+91 98000-00001", "919800000001", "0091 9800000001"])("reads %s", (t) => expect(indianMobile(t)).toBe("919800000001"));
  it.each(["", "98000", "5800000001", "+1 500 555 0001", "+44 7700 900123", "98000000011", "9198000000012"])("refuses %s", (t) => expect(indianMobile(t)).toBeNull());
  it("keeps numbers that start with 91", () => expect(indianMobile("9123456789")).toBe("919123456789"));
  it("adds one plus", () => { expect(e164("919800000001")).toBe("+919800000001"); expect(e164("+919800000001")).toBe("+919800000001"); });
});

const wav = (seconds: number, extra = Buffer.alloc(0)) => {
  const pcm = Buffer.alloc(seconds * 32_000, 7), h = Buffer.alloc(36), d = Buffer.alloc(8);
  h.write("RIFF"); h.writeUInt32LE(36 + extra.length + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16_000, 24); h.writeUInt32LE(32_000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); d.write("data"); d.writeUInt32LE(pcm.length, 4);
  return Buffer.concat([h, extra, d, pcm]);
};
describe("splitWav", () => {
  it("leaves a short one whole", () => expect(splitWav(wav(5))!.map((p) => p.length)).toEqual([44 + 5 * 32_000]));
  it("cuts a long one, and loses nothing", () => {
    const parts = splitWav(wav(60))!;
    expect(parts.map((p) => (p.length - 44) / 32_000)).toEqual([28, 28, 4]);
    for (const p of parts) expect(splitWav(p)).toHaveLength(1);
  });
  it("skips other chunks", () => expect(splitWav(wav(2, Buffer.from("LIST\x04\0\0\0abcd", "latin1")))).toHaveLength(1));
  it("refuses anything else", () => { for (const b of [Buffer.from("no"), Buffer.from("OggS" + "x".repeat(90)), wav(1).subarray(0, 40)]) expect(splitWav(b)).toBeNull(); });
});
