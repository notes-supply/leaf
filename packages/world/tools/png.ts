// The world's grey PNGs as bytes (ground.png, height.png, sites.png), for Leaf and the tools; never the page's (it has the
// browser's own reader). `tools/make.ts` writes each as one 8-bit grey image, every row filtered by the row above.
import { inflateSync } from "node:zlib";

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
