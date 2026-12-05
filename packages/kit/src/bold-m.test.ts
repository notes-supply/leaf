import { afterEach, expect, test } from "bun:test";
import { brotliDecompressSync } from "node:zlib";

import { fontsReady } from "./text.ts";

/**
 * Minecraft Bold's m reads as n, so the kit sets an m of its own over it (`fonts/minecraft-bold-m.woff2`,
 * drawn by `tools/bold-m.py`). It must be that one letter and no other, and take exactly the room
 * Bold's m takes, or every bold line with an m in it would be a different width than before.
 */

/** WOFF2's known tables, by the index a table's flags give: the first eight, all this reads. */
const KNOWN = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post"];

/** A WOFF2 font's tables, by tag. Its tables must be stored whole, as CFF fonts' are (no `glyf`). */
async function tables(path: string): Promise<Map<string, DataView>> {
  const file = await Bun.file(path).bytes();
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  expect(view.getUint32(0)).toBe(0x774f4632); // "wOF2"
  let at = 48;
  const base128 = (): number => {
    let n = 0;
    for (;;) {
      const b = file[at++] ?? 0;
      n = n * 128 + (b & 0x7f);
      if (b < 0x80) return n;
    }
  };
  const listed: { tag: string; length: number }[] = [];
  for (let i = 0; i < view.getUint16(12); i++) {
    const flags = file[at++] ?? 0;
    let tag = KNOWN[flags & 0x3f] ?? `#${flags & 0x3f}`;
    if ((flags & 0x3f) === 0x3f) {
      tag = new TextDecoder().decode(file.subarray(at, at + 4));
      at += 4;
    }
    if (flags >> 6 !== 0) throw new Error(`${path}: ${tag} is transformed, which this does not read`);
    listed.push({ tag, length: base128() });
  }
  const data = brotliDecompressSync(file.subarray(at, at + view.getUint32(20)));
  const out = new Map<string, DataView>();
  let offset = 0;
  for (const { tag, length } of listed) {
    out.set(tag, new DataView(data.buffer, data.byteOffset + offset, length));
    offset += length;
  }
  return out;
}

function table(font: Map<string, DataView>, tag: string): DataView {
  const t = font.get(tag);
  if (t === undefined) throw new Error(`No ${tag} table`);
  return t;
}

/** Every character the font draws, with its glyph, from its Windows Unicode `cmap` (format 4). */
function characters(font: Map<string, DataView>): Map<number, number> {
  const cmap = table(font, "cmap");
  const subtables = cmap.getUint16(2);
  let at = -1;
  for (let i = 0; i < subtables; i++)
    if (cmap.getUint16(4 + i * 8) === 3 && cmap.getUint16(6 + i * 8) === 1) at = cmap.getUint32(8 + i * 8);
  expect(cmap.getUint16(at)).toBe(4);
  const segments = cmap.getUint16(at + 6) / 2;
  const ends = at + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const ranges = deltas + segments * 2;
  const out = new Map<number, number>();
  for (let s = 0; s < segments; s++) {
    const end = cmap.getUint16(ends + s * 2);
    const delta = cmap.getInt16(deltas + s * 2);
    const range = cmap.getUint16(ranges + s * 2);
    const start = cmap.getUint16(starts + s * 2);
    for (let c = start; c <= end && c !== 0xffff; c++) {
      // Through the glyph array when the segment has a range offset, else the character itself; then shifted.
      const looked = range === 0 ? c : cmap.getUint16(ranges + s * 2 + range + (c - start) * 2);
      const glyph = looked === 0 ? 0 : (looked + delta) & 0xffff;
      if (glyph !== 0) out.set(c, glyph);
    }
  }
  return out;
}

/** How far a glyph moves the pen, from `hmtx`. */
function advance(font: Map<string, DataView>, glyph: number): number {
  const metrics = table(font, "hhea").getUint16(34);
  return table(font, "hmtx").getUint16(Math.min(glyph, metrics - 1) * 4);
}

/** What sets the height of a line and where the letters sit in it. */
function lines(font: Map<string, DataView>): Record<string, number> {
  const hhea = table(font, "hhea");
  const os2 = table(font, "OS/2");
  return {
    unitsPerEm: table(font, "head").getUint16(18),
    ascent: hhea.getInt16(4),
    descent: hhea.getInt16(6),
    lineGap: hhea.getInt16(8),
    weight: os2.getUint16(4),
    typoAscender: os2.getInt16(68),
    typoDescender: os2.getInt16(70),
    typoLineGap: os2.getInt16(72),
    winAscent: os2.getUint16(74),
    winDescent: os2.getUint16(76),
    xHeight: os2.getInt16(86),
    capHeight: os2.getInt16(88),
  };
}

const FONTS = `${import.meta.dir}/fonts`;
const M = "m".codePointAt(0) ?? 0;

test("bold's own m is one glyph, the m, as wide as Bold's m and set on the same lines", async () => {
  const [bold, m] = await Promise.all([
    tables(`${FONTS}/minecraft-bold.woff2`),
    tables(`${FONTS}/minecraft-bold-m.woff2`),
  ]);
  const drawn = characters(m);
  expect([...drawn.keys()]).toEqual([M]);
  // A font's glyph 0 is the one for a missing character; besides it, only the m.
  expect(table(m, "maxp").getUint16(4)).toBe(2);
  const glyph = characters(bold).get(M) ?? 0;
  expect(glyph).not.toBe(0);
  // Seven pixels of the ten to the em: six of ink and one of space, measured with fontTools as 700.
  expect(advance(bold, glyph)).toBe(700);
  expect(advance(m, drawn.get(M) ?? 0)).toBe(advance(bold, glyph));
  expect(lines(m)).toEqual(lines(bold));
});

/** What a rule's body says for a property, if it says it. */
const said = (body: string, name: string): string | undefined =>
  new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(body)?.[1]?.trim();

test("kit.css sets the m over Bold's, for the m alone", async () => {
  const css = await Bun.file(`${import.meta.dir}/kit.css`).text();
  const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body = ""]) => body);
  const at = (file: string): number => faces.findIndex((face) => face.includes(`/fonts/${file}"`));
  const bold = faces[at("minecraft-bold.woff2")] ?? "";
  const m = faces[at("minecraft-bold-m.woff2")] ?? "";
  // Of faces alike the last declared is tried first, so the m comes after the face it covers.
  expect(at("minecraft-bold.woff2")).toBeGreaterThanOrEqual(0);
  expect(at("minecraft-bold-m.woff2")).toBeGreaterThan(at("minecraft-bold.woff2"));
  for (const name of ["font-family", "font-weight", "font-display", "font-style"])
    expect(`${name}: ${said(m, name)}`).toBe(`${name}: ${said(bold, name)}`);
  expect(said(m, "unicode-range")).toBe("U+006D");
  expect(said(bold, "unicode-range")).toBeUndefined();
});

const real = globalThis.document;
afterEach(() => {
  Object.assign(globalThis, { document: real });
});

test("words on a canvas wait for bold's m, which is fetched only when an m is asked for", async () => {
  const asked: [string, string | undefined][] = [];
  const load = (font: string, text?: string): Promise<FontFace[]> => {
    asked.push([font, text]);
    return Promise.resolve([]);
  };
  Object.assign(globalThis, { document: { fonts: { load } } });
  await fontsReady();
  expect(asked).toContainEqual(["bold 10px Minecraft", "m"]);
});
