/**
 * Kept clips, read and joined without encoding again. A clip is an MP4 that ffmpeg wrote once: H.264 video and
 * AAC sound, each one track. A roll's video is its clips' samples laid end to end in a new MP4, with the sound's
 * first packet of each clip dropped (the encoder's priming), so the clips play as one.
 *
 * Every clip is encoded with the same settings (`encoder.ts`), so their sample entries are byte for byte the same and
 * one entry describes them all; `join` refuses clips that differ.
 */

/** One track of a clip: its sample entry as written, its timescale, and its samples in decode order. */
export interface Track {
  readonly entry: Uint8Array;
  readonly timescale: number;
  /** Where the clip's presentation starts in its own media time: B-frame delay, or the sound's priming. */
  readonly start: number;
  readonly samples: readonly Sample[];
}

export interface Sample {
  readonly data: Uint8Array;
  readonly duration: number;
  /** Presentation time less decode time, in the track's timescale. */
  readonly offset: number;
  readonly sync: boolean;
}

export interface Clip {
  readonly video: Track | null;
  readonly sound: Track | null;
}

const text = (b: Uint8Array, at: number): string => String.fromCharCode(...b.subarray(at, at + 4));

interface Box {
  readonly type: string;
  readonly body: Uint8Array;
}

function boxes(b: Uint8Array): Box[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: Box[] = [];
  for (let at = 0; at + 8 <= b.length;) {
    let size = v.getUint32(at);
    let head = 8;
    if (size === 1) {
      size = Number(v.getBigUint64(at + 8));
      head = 16;
    } else if (size === 0) size = b.length - at;
    if (size < head || at + size > b.length) throw new Error(`A box runs past its parent at ${at}`);
    out.push({ type: text(b, at + 4), body: b.subarray(at + head, at + size) });
    at += size;
  }
  return out;
}

const child = (b: Uint8Array, type: string): Uint8Array | null => boxes(b).find((x) => x.type === type)?.body ?? null;
function path(b: Uint8Array, ...types: string[]): Uint8Array | null {
  let at: Uint8Array | null = b;
  for (const type of types) at = at === null ? null : child(at, type);
  return at;
}
const view = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The runs of a full box's table: `count` entries of `width` 32-bit numbers after the version and flags. */
function table(b: Uint8Array | null, width: number, from = 4): number[][] {
  if (b === null) return [];
  const v = view(b);
  const n = v.getUint32(from);
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: width }, (_none, k) => v.getUint32(from + 4 + (i * width + k) * 4)),
  );
}

function readTrack(file: Uint8Array, trackBox: Uint8Array): { kind: string; track: Track } {
  const mdia = must(child(trackBox, "mdia"), "mdia");
  const hdlr = must(child(mdia, "hdlr"), "hdlr");
  const kind = text(hdlr, 8);
  const mdhd = must(child(mdia, "mdhd"), "mdhd");
  const timescale = view(mdhd).getUint32(mdhd[0] === 1 ? 20 : 12);
  const stbl = must(path(mdia, "minf", "stbl"), "stbl");
  const stsd = must(child(stbl, "stsd"), "stsd");
  const [first] = boxes(stsd.subarray(8));
  if (first === undefined) throw new Error("A track with no sample entry");
  const entry = stsd.subarray(8, 8 + 8 + first.body.length);
  const stsz = must(child(stbl, "stsz"), "stsz");
  const sz = view(stsz);
  const fixed = sz.getUint32(4);
  const count = sz.getUint32(8);
  const sizes = Array.from({ length: count }, (_, i) => (fixed !== 0 ? fixed : sz.getUint32(12 + i * 4)));
  const co64 = child(stbl, "co64");
  const chunks =
    co64 === null
      ? table(child(stbl, "stco"), 1).map(([o]) => o ?? 0)
      : Array.from({ length: view(co64).getUint32(4) }, (_, i) => Number(view(co64).getBigUint64(8 + i * 8)));
  const stsc = table(child(stbl, "stsc"), 3);
  const offsets: number[] = [];
  for (const [c, at] of chunks.entries()) {
    const run = stsc.findLast(([firstChunk]) => (firstChunk ?? 1) <= c + 1);
    let pos = at;
    for (let k = 0; k < (run?.[1] ?? 0) && offsets.length < count; k++) {
      offsets.push(pos);
      pos += sizes[offsets.length - 1] ?? 0;
    }
  }
  const durations = table(child(stbl, "stts"), 2).flatMap(([n = 0, d = 0]) => Array<number>(n).fill(d));
  const ctts = child(stbl, "ctts");
  const signed = ctts !== null && ctts[0] === 1;
  const shifts = table(ctts, 2).flatMap(([n = 0, d = 0]) => Array<number>(n).fill(signed ? d | 0 : d));
  const stss = child(stbl, "stss");
  const syncs = stss === null ? null : new Set(table(stss, 1).map(([s]) => (s ?? 0) - 1));
  const elst = path(trackBox, "edts", "elst");
  let start = 0;
  if (elst !== null) {
    const e = view(elst);
    const wide = elst[0] === 1;
    const n = e.getUint32(4);
    for (let i = 0; i < n; i++) {
      const at = 8 + i * (wide ? 20 : 12);
      const time = wide ? Number(e.getBigInt64(at + 8)) : e.getInt32(at + 4);
      if (time >= 0) {
        start = time;
        break;
      }
    }
  }
  const samples = sizes.map((size, i): Sample => {
    const at = offsets[i] ?? 0;
    return {
      data: file.subarray(at, at + size),
      duration: durations[i] ?? 0,
      offset: shifts[i] ?? 0,
      sync: syncs === null || syncs.has(i),
    };
  });
  return { kind, track: { entry, timescale, start, samples } };
}

function must<T>(v: T | null, what: string): T {
  if (v === null) throw new Error(`An MP4 with no ${what}`);
  return v;
}

/** A clip from the MP4 ffmpeg wrote: its video track and its sound track, either of which may be missing. */
export function readClip(file: Uint8Array): Clip {
  const moov = must(child(file, "moov"), "moov");
  const tracks = boxes(moov)
    .filter((b) => b.type === "trak")
    .map((t) => readTrack(file, t.body));
  return {
    video: tracks.find((t) => t.kind === "vide")?.track ?? null,
    sound: tracks.find((t) => t.kind === "soun")?.track ?? null,
  };
}

/** A part of a roll's video: the pictures of one clip, the sound of one clip (often the same), and how long it shows. */
export interface Part {
  readonly video: Track;
  readonly sound: Track | null;
  /** How long the last picture is held, in seconds; the part lasts its pictures' time and this. */
  readonly hold?: number;
}

/** The samples a roll's sound takes from each part, so it never strays more than half a packet from the pictures. */
export function soundPlan(parts: readonly { readonly seconds: number; readonly packets: number }[], rate: number) {
  const PACKET = 1024;
  let pictures = 0;
  let sound = 0;
  return parts.map(({ seconds, packets }) => {
    pictures += seconds * rate;
    const want = Math.max(0, Math.round((pictures - sound) / PACKET));
    const take = Math.min(packets, want);
    sound += take * PACKET;
    return take;
  });
}

const seconds = (t: Track): number => t.samples.reduce((sum, s) => sum + s.duration, 0) / t.timescale;
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * What decoding a sound entry depends on: its channels, sample size and rate, and the AAC decoder's own config. Its
 * esds also names the clip's bitrates, which differ from clip to clip and change nothing.
 */
function soundOf(entry: Uint8Array): Uint8Array {
  const esds = boxes(entry.subarray(36)).find((b) => b.type === "esds")?.body;
  if (esds === undefined) return entry;
  // Descriptors after the version and flags: tag, a size of up to four bytes, then the body.
  const descriptor = (at: number): { tag: number; body: number; end: number } => {
    let size = 0;
    let k = at + 1;
    for (let n = 0; n < 4; n++, k++) {
      const byte = esds[k] ?? 0;
      size = (size << 7) | (byte & 0x7f);
      if ((byte & 0x80) === 0) break;
    }
    return { tag: esds[at] ?? 0, body: k + 1, end: k + 1 + size };
  };
  const es = descriptor(4);
  const flags = esds[es.body + 2] ?? 0;
  let at =
    es.body + 3 + (flags & 0x80 ? 2 : 0) + (flags & 0x20 ? 1 + (esds[es.body + 3] ?? 0) : 0) + (flags & 0x40 ? 2 : 0);
  const config = descriptor(at);
  at = config.body + 13;
  const specific = descriptor(at);
  return Uint8Array.from([...entry.subarray(8 + 16, 8 + 28), ...esds.subarray(specific.body, specific.end)]);
}

/** The parts joined into one MP4: pictures and sound back to back, the sound's priming dropped from each part. */
export function join(parts: readonly Part[]): Uint8Array {
  const [lead] = parts;
  if (lead === undefined) throw new Error("Nothing to join");
  const v0 = lead.video;
  const s0 = parts.find((p) => p.sound !== null)?.sound ?? null;
  for (const p of parts) {
    if (!same(p.video.entry, v0.entry) || p.video.timescale !== v0.timescale)
      throw new Error("Clips encoded with other settings cannot be joined");
    if (
      p.sound !== null &&
      s0 !== null &&
      (!same(soundOf(p.sound.entry), soundOf(s0.entry)) || p.sound.timescale !== s0.timescale)
    )
      throw new Error("Clips with other sound cannot be joined");
  }
  // Each part's pictures shown from its first presented one, all at the deepest B-frame delay of any part.
  const delay = Math.max(...parts.map((p) => p.video.start));
  const video: Sample[] = [];
  const sound: Sample[] = [];
  const order: { readonly kind: "v" | "s"; readonly from: number; readonly to: number }[] = [];
  const takes = soundPlan(
    parts.map((p) => ({
      seconds: seconds(p.video) + (p.hold ?? 0),
      packets: Math.max(0, (p.sound?.samples.length ?? 0) - 1),
    })),
    s0?.timescale ?? 48000,
  );
  for (const [k, p] of parts.entries()) {
    const shift = delay - p.video.start;
    const from = video.length;
    const last = p.video.samples.length - 1;
    for (const [i, s] of p.video.samples.entries()) {
      const held = i === last ? Math.round((p.hold ?? 0) * v0.timescale) : 0;
      video.push({ ...s, offset: s.offset + shift, duration: s.duration + held });
    }
    order.push({ kind: "v", from, to: video.length });
    const fromS = sound.length;
    // The first packet is the encoder's priming: the clip's sound starts with the second.
    if (p.sound !== null) sound.push(...p.sound.samples.slice(1, 1 + (takes[k] ?? 0)));
    order.push({ kind: "s", from: fromS, to: sound.length });
  }
  return write(v0, video, s0, sound, order, delay);
}

// ---------- writing ----------

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n: number): number[] => [(n >>> 8) & 255, n & 255];
const ascii = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0));

class Out {
  readonly parts: Uint8Array[] = [];
  size = 0;
  put(b: Uint8Array | readonly number[]): void {
    const u = b instanceof Uint8Array ? b : Uint8Array.from(b);
    this.parts.push(u);
    this.size += u.length;
  }
  bytes(): Uint8Array {
    const all = new Uint8Array(this.size);
    let at = 0;
    for (const p of this.parts) {
      all.set(p, at);
      at += p.length;
    }
    return all;
  }
}

function box(type: string, ...body: (Uint8Array | readonly number[])[]): Uint8Array {
  const o = new Out();
  o.put([...u32(0), ...ascii(type)]);
  for (const b of body) o.put(b);
  const all = o.bytes();
  view(all).setUint32(0, all.length);
  return all;
}
const full = (type: string, version: number, flags: number, ...body: (Uint8Array | readonly number[])[]) =>
  box(type, [version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255], ...body);

const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

function runs(values: readonly number[]): number[][] {
  const out: number[][] = [];
  for (const v of values) {
    const last = out.at(-1);
    if (last !== undefined && last[1] === v) last[0] = (last[0] ?? 0) + 1;
    else out.push([1, v]);
  }
  return out;
}
const entries = (rows: readonly (readonly number[])[]): number[] => [...u32(rows.length), ...rows.flat().flatMap(u32)];

interface Laid {
  readonly track: Track;
  readonly samples: readonly Sample[];
  readonly at: number[];
}

function trakBox(id: number, laid: Laid, kind: "vide" | "soun", movieScale: number, start: number): Uint8Array {
  const { track, samples, at } = laid;
  const media = samples.reduce((sum, s) => sum + s.duration, 0);
  const shown = Math.round(((media - start) / track.timescale) * movieScale);
  const video = kind === "vide";
  const { width, height } = video ? sizeOf(track.entry) : { width: 0, height: 0 };
  const tkhd = full(
    "tkhd",
    0,
    3,
    [...u32(0), ...u32(0), ...u32(id), ...u32(0), ...u32(shown), ...u32(0), ...u32(0)],
    [...u16(0), ...u16(video ? 0 : 1), ...u16(video ? 0 : 0x100), ...u16(0)],
    MATRIX,
    [...u32(width << 16), ...u32(height << 16)],
  );
  const elst = full("elst", 0, 0, [...u32(1), ...u32(shown), ...u32(start), ...u16(1), ...u16(0)]);
  const mdhd = full("mdhd", 0, 0, [...u32(0), ...u32(0), ...u32(track.timescale), ...u32(media), ...u16(0x55c4), 0, 0]);
  const hdlr = full("hdlr", 0, 0, [...u32(0), ...ascii(kind), ...u32(0), ...u32(0), ...u32(0), ...ascii("Leaf"), 0]);
  const head = video ? full("vmhd", 0, 1, [0, 0, 0, 0, 0, 0, 0, 0]) : full("smhd", 0, 0, [0, 0, 0, 0]);
  const dinf = box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1)));
  const offsets = samples.map((s) => s.offset);
  const stbl = box(
    "stbl",
    full("stsd", 0, 0, u32(1), track.entry),
    full("stts", 0, 0, entries(runs(samples.map((s) => s.duration)))),
    ...(offsets.some((o) => o !== 0) ? [full("ctts", 0, 0, entries(runs(offsets)))] : []),
    ...(samples.every((s) => s.sync)
      ? []
      : [full("stss", 0, 0, entries(samples.flatMap((s, i) => (s.sync ? [[i + 1]] : []))))]),
    full("stsz", 0, 0, [...u32(0), ...entries(samples.map((s) => [s.data.length]))]),
    full("stsc", 0, 0, entries([[1, 1, 1]])),
    full("stco", 0, 0, entries(at.map((a) => [a]))),
  );
  return box("trak", tkhd, box("edts", elst), box("mdia", mdhd, hdlr, box("minf", head, dinf, stbl)));
}

/** The picture size an avc1 sample entry names. */
function sizeOf(entry: Uint8Array): { width: number; height: number } {
  const v = view(entry);
  return { width: v.getUint16(8 + 24), height: v.getUint16(8 + 26) };
}

function write(
  v0: Track,
  video: readonly Sample[],
  s0: Track | null,
  sound: readonly Sample[],
  order: readonly { readonly kind: "v" | "s"; readonly from: number; readonly to: number }[],
  delay: number,
): Uint8Array {
  const MOVIE = 1000;
  const ftyp = box("ftyp", ascii("isom"), u32(512), ascii("isomiso2avc1mp41"));
  const vAt = video.map(() => 0);
  const sAt = sound.map(() => 0);
  const moov = (): Uint8Array => {
    const vLaid = { track: v0, samples: video, at: vAt };
    const tracks = [trakBox(1, vLaid, "vide", MOVIE, delay)];
    if (s0 !== null && sound.length > 0)
      tracks.push(trakBox(2, { track: s0, samples: sound, at: sAt }, "soun", MOVIE, 0));
    const media = video.reduce((sum, s) => sum + s.duration, 0) - delay;
    const mvhd = full(
      "mvhd",
      0,
      0,
      [...u32(0), ...u32(0), ...u32(MOVIE), ...u32(Math.round((media / v0.timescale) * MOVIE))],
      [...u32(0x10000), ...u16(0x100), ...u16(0), ...u32(0), ...u32(0)],
      MATRIX,
      [...Array<number>(24).fill(0), ...u32(tracks.length + 1)],
    );
    return box("moov", mvhd, ...tracks);
  };
  const before = moov().length;
  let at = ftyp.length + before + 8;
  for (const { kind, from, to } of order) {
    const list = kind === "v" ? video : sound;
    const into = kind === "v" ? vAt : sAt;
    for (let i = from; i < to; i++) {
      into[i] = at;
      at += list[i]?.data.length ?? 0;
    }
  }
  const head = moov();
  if (head.length !== before) throw new Error("The moov changed size as its offsets were set");
  const out = new Out();
  out.put(ftyp);
  out.put(head);
  out.put([...u32(at - ftyp.length - head.length), ...ascii("mdat")]);
  for (const { kind, from, to } of order)
    for (let i = from; i < to; i++) out.put((kind === "v" ? video : sound)[i]?.data ?? []);
  return out.bytes();
}
