import { PAL } from "@sequoia-leaf/figures/pal.ts";
import { readRows } from "@sequoia-leaf/figures/rows.ts";
import { INK, PAPER, SKY } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined, paint } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type BoonId, boonIn } from "@sequoia-leaf/raid/content/boons.ts";
import { type Catalog, catalogAt } from "@sequoia-leaf/raid/content/catalog.ts";
import {
  type ComponentId,
  type EmblemId,
  emblemTrait,
  halvesOf,
  isEmblemId,
  isFinishedId,
} from "@sequoia-leaf/raid/content/items.ts";
import { LAST_ERA } from "@sequoia-leaf/raid/content/releases.ts";
import type { RoomKind } from "@sequoia-leaf/raid/content/rooms.ts";
import type { RackItem } from "@sequoia-leaf/raid/content/tools.ts";
import type { TraitId } from "@sequoia-leaf/raid/content/traits.ts";
import type { RuleId } from "@sequoia-leaf/raid/content/wilds.ts";

import text from "./icons.txt";
import { COMPONENT_TONE, TRAIT_COLOUR } from "./pal.ts";

const NOW = catalogAt(LAST_ERA);
const grantedOf = (id: EmblemId): TraitId => emblemTrait(NOW, id);

const ROWS = readRows(text);
const rowsOf = (kind: "trait" | "item" | "held" | "room" | "rule" | "glyph" | "level", id: string): readonly string[] =>
  ROWS.get(`${kind} ${id}`) ?? [];

export const GLYPHS = [
  "acorn",
  "rustle",
  "pin",
  "up",
  "play",
  "fast",
  "skip",
  "book",
  "help",
  "door",
  "swords",
  "hand",
  "figure",
  "brush",
  "leaf",
  "coin",
  "flame",
  "frost",
  "ring",
  "eye",
] as const;
export type Glyph = (typeof GLYPHS)[number];

const baked = new Map<string, HTMLCanvasElement>();
function bakedOf(key: string, rows: readonly string[], edge = true, pal = PAL): HTMLCanvasElement {
  let c = baked.get(key);
  if (!c) {
    const pic = bitmap(rows, pal);
    c = edge ? outlined(pic, INK) : pic;
    baked.set(key, c);
  }
  return c;
}
function copy(src: HTMLCanvasElement): HTMLCanvasElement {
  const { c, g } = makeCanvas(src.width, src.height);
  g.drawImage(src, 0, 0);
  return c;
}

export type Grid = readonly (readonly (string | null)[])[];
const widthOf = (grid: Grid): number => grid.reduce((w, row) => Math.max(w, row.length), 0);
function gridOf(rows: readonly string[]): Grid {
  const w = rows.reduce((m, row) => Math.max(m, row.length), 0);
  return rows.map((row) => Array.from({ length: w }, (_, x) => PAL[row.charAt(x)] ?? null));
}
function baking(key: string, grid: () => Grid, colour: string): HTMLCanvasElement {
  let c = baked.get(key);
  if (!c) {
    const g = grid();
    c = outlined(
      paint(widthOf(g), g.length, (x, y) => g[y]?.[x] ?? null),
      colour,
    );
    baked.set(key, c);
  }
  return c;
}

const square = (n: number, at: (x: number, y: number) => string | null): Grid =>
  Array.from({ length: n }, (_row, y) => Array.from({ length: n }, (_pixel, x) => at(x, y)));

export const FRAME_GROUND = "#211228";
export const FRAMED = 12;
export function framed(inner: Grid, a: string, b: string): Grid {
  const ox = Math.floor((FRAMED - widthOf(inner)) / 2);
  const oy = Math.floor((FRAMED - inner.length) / 2);
  const last = FRAMED - 1;
  return square(FRAMED, (x, y) => {
    if (x === 0 || y === 0 || x === last || y === last) return x + y <= last ? a : b;
    return inner[y - oy]?.[x - ox] ?? FRAME_GROUND;
  });
}
const lightOf = (id: ComponentId): string => COMPONENT_TONE[id].light;

export function itemGrid(id: RackItem): Grid {
  if (isEmblemId(id)) {
    const trait = grantedOf(id);
    return framed(gridOf(rowsOf("trait", trait)), TRAIT_COLOUR[trait], TRAIT_COLOUR[trait]);
  }
  if (isFinishedId(id)) {
    const [a, b] = halvesOf(NOW, id);
    return framed(gridOf(rowsOf("item", id)), lightOf(a), lightOf(b));
  }
  return gridOf(rowsOf("item", id));
}

function halved(rows: readonly string[]): string[] {
  const out: string[] = [];
  for (let y = 0; y < rows.length; y += 2) {
    let line = "";
    for (let x = 0; x < (rows[0]?.length ?? 0); x += 2) {
      const seen = new Map<string, number>();
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        const ch = rows[y + dy]?.[x + dx] ?? ".";
        if (ch !== ".") seen.set(ch, (seen.get(ch) ?? 0) + 1);
      }
      let best = ".";
      let most = 0;
      for (const [ch, n] of seen) {
        if (n <= most) continue;
        best = ch;
        most = n;
      }
      line += best;
    }
    out.push(line);
  }
  return out;
}

export function heldGrid(id: RackItem): Grid {
  const drawn = rowsOf("held", id);
  if (drawn.length > 0) return gridOf(drawn);
  return gridOf(halved(isEmblemId(id) ? rowsOf("trait", grantedOf(id)) : rowsOf("item", id)));
}
export const HELD_BOX = 7;
const HELD_GROUND = SKY[1];
export function heldBox(id: RackItem): Grid {
  const inner = heldGrid(id);
  const ox = 1 + Math.floor((HELD_BOX - 2 - widthOf(inner)) / 2);
  const oy = 1 + Math.floor((HELD_BOX - 2 - inner.length) / 2);
  const last = HELD_BOX - 1;
  return square(HELD_BOX, (x, y) =>
    x === 0 || y === 0 || x === last || y === last ? INK : (inner[y - oy]?.[x - ox] ?? HELD_GROUND),
  );
}

// The kept picture, shared, for drawing on the table: do not put it on the page.
export const traitPic = (id: TraitId): HTMLCanvasElement => bakedOf(`t:${id}`, rowsOf("trait", id));
export const traitIcon = (id: TraitId): HTMLCanvasElement => copy(traitPic(id));
// The kept picture, shared, for drawing on the table: do not put it on the page.
export const itemPic = (id: RackItem): HTMLCanvasElement => baking(`i:${id}`, () => itemGrid(id), INK);
export const itemIcon = (id: RackItem): HTMLCanvasElement => copy(itemPic(id));
// The kept picture, shared, for drawing on the table: do not put it on the page.
export function heldPic(id: RackItem): HTMLCanvasElement {
  const key = `h:${id}`;
  let c = baked.get(key);
  if (!c) {
    const g = heldBox(id);
    c = paint(HELD_BOX, HELD_BOX, (x, y) => g[y]?.[x] ?? null);
    baked.set(key, c);
  }
  return c;
}
export const glyphPic = (id: Glyph): HTMLCanvasElement => bakedOf(`g:${id}`, rowsOf("glyph", id), id !== "hand");
export const glyph = (id: Glyph): HTMLCanvasElement => copy(glyphPic(id));
export const levelPic = (level: number): HTMLCanvasElement => bakedOf(`l:${level}`, rowsOf("level", String(level)));
export const roomIcon = (kind: RoomKind): HTMLCanvasElement => copy(bakedOf(`r:${kind}`, rowsOf("room", kind)));
const BOARD_PAL: Readonly<Record<string, string>> = { ...PAL, F: PAPER[1], Q: PAPER[0] };
export const ruleIcon = (id: RuleId): HTMLCanvasElement =>
  copy(bakedOf(`u:${id}`, rowsOf("rule", id), true, BOARD_PAL));

export function boonGrid(cat: Catalog, id: BoonId): Grid | null {
  const rows = ROWS.get(`boon ${id}`);
  if (!rows) return null;
  const made = boonIn(cat, id).made;
  return made ? framed(gridOf(rows), lightOf(made[0]), lightOf(made[1])) : gridOf(rows);
}

export function boonIcon(cat: Catalog, id: BoonId): HTMLCanvasElement {
  const made = boonIn(cat, id).made;
  const own = ROWS.has(`boon ${id}`)
    ? baking(`b:${id}:${made?.join("+") ?? ""}`, () => boonGrid(cat, id) ?? [], INK)
    : null;
  if (own) return copy(own);
  if (!isEmblemId(id)) return copy(glyphPic("acorn"));
  const sign = traitPic(grantedOf(id));
  const { c, g } = makeCanvas(sign.width, sign.height + 3);
  g.fillStyle = PAL.c ?? "#e9d8b8";
  g.fillRect(Math.floor(sign.width / 2) - 1, 0, 1, 3);
  g.fillRect(Math.floor(sign.width / 2) + 1, 0, 1, 3);
  g.fillRect(Math.floor(sign.width / 2), 0, 1, 1);
  g.drawImage(sign, 0, 3);
  return c;
}
