import { describe, expect, test } from "bun:test";

import { join, readClip, type Sample, soundPlan, type Track } from "./mp4.ts";

const SCALE = 15_360;
const FRAME = SCALE / 30;

/** An avc1 sample entry naming a 1280 by 720 picture, with a stand-in config after it. */
function videoEntry(config: number): Uint8Array {
  const e = new Uint8Array(8 + 78 + 9);
  const v = new DataView(e.buffer);
  v.setUint32(0, 8 + 78);
  e.set([0x61, 0x76, 0x63, 0x31], 4);
  v.setUint16(8 + 24, 1280);
  v.setUint16(8 + 26, 720);
  v.setUint32(86, 9);
  e.set([0x66, 0x72, 0x65, 0x65, config], 90);
  return e;
}

/** An mp4a sample entry at 48 kHz, whose esds names a bitrate and the decoder's config. */
function soundEntry(bitrate: number): Uint8Array {
  const hi = bitrate >> 8;
  const lo = bitrate & 255;
  // Version and flags; ES descriptor; decoder config with its bitrates; the decoder's own config; SL config.
  const esds = [0, 0, 0, 0, 0x03, 25, 0, 1, 0, 0x04, 17, 0x40, 0x15, 0, 0, 0, 0, 0, hi, lo, 0, 0, hi, lo];
  esds.push(0x05, 2, 0x11, 0x88, 0x06, 1, 2);
  const size = 8 + 28 + 8 + esds.length;
  const e = new Uint8Array(size);
  const v = new DataView(e.buffer);
  v.setUint32(0, size);
  e.set([0x6d, 0x70, 0x34, 0x61], 4);
  v.setUint16(8 + 16, 1);
  v.setUint16(8 + 18, 16);
  v.setUint32(8 + 24, 48_000 << 16);
  v.setUint32(36, 8 + esds.length);
  e.set([0x65, 0x73, 0x64, 0x73], 40);
  e.set(esds, 44);
  return e;
}

const bytes = (...n: number[]): Uint8Array => Uint8Array.from(n);
const frames = (from: number, n: number, offset = 0): Sample[] =>
  Array.from({ length: n }, (_, i) => ({ data: bytes(from + i, from + i), duration: FRAME, offset, sync: i === 0 }));
const packets = (from: number, n: number): Sample[] =>
  Array.from({ length: n }, (_, i) => ({ data: bytes(200, from + i), duration: 1024, offset: 0, sync: true }));
const video = (samples: Sample[], start = 0, config = 1): Track => ({
  entry: videoEntry(config),
  timescale: SCALE,
  start,
  samples,
});
const sound = (samples: Sample[], bitrate = 48): Track => ({
  entry: soundEntry(bitrate),
  timescale: 48_000,
  start: 1024,
  samples,
});
const datas = (t: Track | null): number[][] => (t?.samples ?? []).map((s) => Array.from(s.data));

describe("joining kept clips", () => {
  test("lays their pictures end to end and starts each one's sound after its priming packet", () => {
    // Clips of 1.0 s: 30 pictures, and 1 priming packet then 48 of sound (47 cover the second).
    const a = { video: video(frames(0, 30)), sound: sound(packets(0, 48)) };
    const b = { video: video(frames(100, 30)), sound: sound(packets(100, 48), 64) };
    const joined = readClip(join([a, b]));
    expect(datas(joined.video)).toEqual([...datas(a.video), ...datas(b.video)]);
    const heard = datas(joined.sound).map(([, n]) => n);
    expect(heard[0]).toBe(1);
    expect(heard).toContain(101);
    expect(heard).not.toContain(100);
    expect(joined.sound?.start).toBe(0);
  });

  test("holds a part's last picture as long as it is asked to", () => {
    const joined = readClip(join([{ video: video(frames(0, 1)), sound: null, hold: 3.5 }]));
    expect(joined.video?.samples.map((s) => s.duration)).toEqual([FRAME + 3.5 * SCALE]);
  });

  test("shows every part from its first picture when their B-frame delays differ", () => {
    const delayed = video(frames(0, 3, 2 * FRAME), 2 * FRAME);
    const plain = video(frames(10, 1, 0), 0);
    const joined = readClip(
      join([
        { video: delayed, sound: null },
        { video: plain, sound: null },
      ]),
    );
    expect(joined.video?.start).toBe(2 * FRAME);
    expect(joined.video?.samples.map((s) => s.offset)).toEqual([2 * FRAME, 2 * FRAME, 2 * FRAME, 2 * FRAME]);
  });

  test("refuses clips whose pictures were encoded otherwise", () => {
    expect(() =>
      join([
        { video: video(frames(0, 1)), sound: null },
        { video: video(frames(1, 1), 0, 2), sound: null },
      ]),
    ).toThrow("Clips encoded with other settings cannot be joined");
  });
});

describe("the joined sound", () => {
  test("never strays more than half a packet from the pictures", () => {
    // Clips as the ceremony's are: 2.6 s, then 1.3 s, 1.9 s and 3.4 s reveals, each with sound to spare.
    const parts = [2.6, 1.3, 1.3, 1.9, 1.3, 3.4, 1.3, 1.9].map((seconds) => ({
      seconds,
      packets: Math.ceil((seconds * 48_000) / 1024) + 3,
    }));
    const takes = soundPlan(parts, 48_000);
    let pictures = 0;
    let heard = 0;
    for (const [k, part] of parts.entries()) {
      pictures += part.seconds * 48_000;
      heard += (takes[k] ?? 0) * 1024;
      expect(Math.abs(pictures - heard)).toBeLessThanOrEqual(512);
    }
  });
});
