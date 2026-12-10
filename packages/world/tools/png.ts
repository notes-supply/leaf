// The world's grey PNGs as bytes (ground.png, height.png, sites.png), for Leaf and the tools; never the page's (it has the
// browser's own reader). `tools/make.ts` writes each as one 8-bit grey image, every row filtered by the row above.
import { deflateSync, inflateSync } from "node:zlib";

/** The bytes of a square grey PNG, row by row from the north-west, and its side. Throws on any other kind of PNG. */
export function readGrey(file: Uint8Array): { readonly side: number; readonly bytes: Uint8Array } {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const [side, tall] = [view.getUint32(16), view.getUint32(20)];
  if (side !== tall || file[24] !== 8 || file[25] !== 0) throw new Error("not a square 8-bit grey PNG");
  const parts: Uint8Array[] = [];
  for (let at = 8; at < file.byteLength;) {
    const length = view.getUint32(at);
    const kind = String.fromCharCode(...file.subarray(at + 4, at + 8));
    if (kind === "IDAT") parts.push(file.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const bytes = new Uint8Array(side * side);
  for (let y = 0; y < side; y++) {
    const filter = raw[y * (side + 1)];
    if (filter !== 0 && filter !== 2) throw new Error(`a row filtered by ${filter}, not by none or the row above`);
    for (let x = 0; x < side; x++) {
      const up = filter === 2 && y > 0 ? (bytes[(y - 1) * side + x] ?? 0) : 0;
      bytes[y * side + x] = ((raw[y * (side + 1) + 1 + x] ?? 0) + up) & 255;
    }
  }
  return { side, bytes };
}

// Each row filtered against the row above, which is most of what keeps the file small.
const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  let c = 0xffffffff;
  for (const b of out.subarray(4, 8 + data.length)) c = (CRC[(c ^ b) & 255] ?? 0) ^ (c >>> 8);
  view.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
  return out;
}
/** A square grey PNG of bytes row by row from the north-west: one IDAT, every row filtered against the row above. */
export function writeGrey(side: number, grey: Uint8Array): Uint8Array {
  const raw = new Uint8Array((side + 1) * side);
  for (let y = 0; y < side; y++) {
    raw[y * (side + 1)] = 2;
    for (let x = 0; x < side; x++)
      raw[y * (side + 1) + 1 + x] = ((grey[y * side + x] ?? 0) - (y > 0 ? (grey[(y - 1) * side + x] ?? 0) : 0)) & 255;
  }
  const head = new Uint8Array(13);
  new DataView(head.buffer).setUint32(0, side);
  new DataView(head.buffer).setUint32(4, side);
  head[8] = 8;
  const parts = [
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}
