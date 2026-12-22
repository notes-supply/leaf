/**
 * Packed bytes, written and read: whole numbers as varints, and bytes as base64 text for a store
 * that keeps text.
 */

/**
 * A tunnel mouth's span as a byte (`spanOfByte` reads it back): 8 more, so that a far mouth's
 * (below 0) is a byte too, and wrapped round as a signed byte, so that a far mouth deeper than 8
 * is one. Any span from -128 to 127; every span of 8 or less is the byte it always was.
 */
export const spanByte = (span: number): number => (span + 8) & 255;
export const spanOfByte = (b: number): number => ((b - 8) << 24) >> 24;

/**
 * What a reader of bytes says of a flag bit it does not know, in a piece or an Undo entry: a newer
 * Leaf's (`keptLater`), never broken bytes. What follows it is past reading.
 */
export const NEWER = "newer";
export type Newer = typeof NEWER;

/** Bytes written one after another into a buffer that grows. */
export class Writer {
  private buf = new Uint8Array(1 << 12);
  length = 0;

  private room(k: number): void {
    if (this.length + k <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.length + k) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.length));
    this.buf = next;
  }
  byte(b: number): void {
    this.room(1);
    this.buf[this.length++] = b;
  }
  /** A whole number from 0 up to 2^53, seven bits a byte. */
  varint(v: number): void {
    this.room(8);
    while (v >= 0x80) {
      this.buf[this.length++] = (v % 0x80) | 0x80;
      v = Math.floor(v / 0x80);
    }
    this.buf[this.length++] = v;
  }
  bytes(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}

/** Bytes read one after another; reading past the end gives 0 and marks the reader `over`. */
export class Reader {
  private at = 0;
  over = false;
  private readonly buf: Uint8Array;
  constructor(buf: Uint8Array) {
    this.buf = buf;
  }
  get position(): number {
    return this.at;
  }
  get done(): boolean {
    return this.at >= this.buf.length;
  }
  byte(): number {
    const b = this.buf[this.at++];
    if (b === undefined) this.over = true;
    return b ?? 0;
  }
  varint(): number {
    let v = 0;
    let m = 1;
    for (let k = 0; k < 8; k++) {
      const b = this.byte();
      v += (b & 0x7f) * m;
      if (b < 0x80) return v;
      m *= 0x80;
    }
    this.over = true;
    return 0;
  }
  /** The bytes not yet read, all of them, leaving none. */
  rest(): Uint8Array {
    const left = this.buf.subarray(this.at);
    this.at = this.buf.length;
    return left;
  }
}

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const INDEX = new Int8Array(128).fill(-1);
for (let n = 0; n < ABC.length; n++) INDEX[ABC.charCodeAt(n)] = n;

/** Bytes as base64 text. */
export function toBase64(b: Uint8Array & { toBase64?: () => string }): string {
  if (b.toBase64) return b.toBase64();
  let out = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = ((b[i] ?? 0) << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += ABC[(n >> 18) & 63] ?? "";
    out += ABC[(n >> 12) & 63] ?? "";
    out += i + 1 < b.length ? (ABC[(n >> 6) & 63] ?? "") : "=";
    out += i + 2 < b.length ? (ABC[n & 63] ?? "") : "=";
  }
  return out;
}

/** Base64 text as bytes, or null for text that is not base64. */
export function fromBase64(s: string): Uint8Array | null {
  if (s.length % 4 !== 0) return null;
  const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  const out = new Uint8Array((s.length / 4) * 3 - pad);
  for (let i = 0, o = 0; i < s.length; i += 4) {
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const v = i + k >= s.length - pad ? 0 : (INDEX[s.charCodeAt(i + k)] ?? -1);
      if (v < 0) return null;
      n = (n << 6) | v;
    }
    for (let k = 2; k >= 0 && o < out.length; k--) out[o++] = (n >> (k * 8)) & 255;
  }
  return out;
}
