/** How a phone held the camera: 1 upright, 3 upside down, 6 and 8 on its side. PDF pages ignore this, so we turn the photo ourselves. */
export function turnOf(d: Uint8Array): 1 | 3 | 6 | 8 {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (d.length < 4 || v.getUint16(0) !== 0xffd8) return 1;
  for (let at = 2; at + 4 < d.length && d[at] === 0xff; ) {
    const mark = d[at + 1]!, size = v.getUint16(at + 2);
    if (mark === 0xda || size < 2) break;
    if (mark === 0xe1 && at + 18 < d.length && v.getUint32(at + 4) === 0x45786966) {
      const t = at + 10, little = v.getUint16(t) === 0x4949, dir = t + v.getUint32(t + 4, little);
      if (dir + 2 > d.length) return 1;
      for (let i = 0, n = v.getUint16(dir, little); i < n && dir + 14 + i * 12 <= d.length; i++) {
        const e = dir + 2 + i * 12;
        if (v.getUint16(e, little) === 0x0112) { const o = v.getUint16(e + 8, little); return o === 3 || o === 6 || o === 8 ? o : 1; }
      }
      return 1;
    }
    at += 2 + size;
  }
  return 1;
}
