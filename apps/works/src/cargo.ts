/** The pictures laid over the beds, in draw order. A fitting changes with a command, a load or
 * splitter vane on a simulation tick. The vertex shader moves each load between those ticks. */
import { ACROSS, ALL_ITEMS, isItem, type Item, NONE, SPANS, type Yard } from "@sequoia-leaf/factory";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import type { Art } from "./art/index.ts";
import { pageOf } from "./kinds/index.ts";
import type { Layout } from "./layout.ts";
import { dirAt, loadByte } from "./tiles.ts";

const COLS = 32;
interface Icon {
  pic: HTMLCanvasElement;
  x: number;
  y: number;
}
function fitting(yard: Yard, i: number): number {
  const width = yard.land.w;
  const hood = SPANS[yard.kind[i] ?? NONE] === 1 ? ((yard.span[i] ?? 0) > 0 ? 1 : 2) : 0;
  const left = i % width !== 0 && pageOf(yard.kind[i - 1] ?? NONE)?.top;
  const above = i >= width && pageOf(yard.kind[i - width] ?? NONE)?.top;
  return hood | (left ? 4 : 0) | (above ? 8 : 0);
}

function capAt(art: Art, layout: Layout, i: number): Icon[] {
  const w = layout.yard;
  const page = pageOf(w.kind[i] ?? NONE);
  const parts: Icon[] = [];
  if (!page?.top) return parts;
  const add = (pic: HTMLCanvasElement | undefined): void => {
    if (pic) parts.push({ pic, x: 0, y: 0 });
  };
  const d = dirAt(w, i);
  if (page.laid) page.laid(art, w, i, d, layout.arms[i] ?? 0, add);
  else add(page.top(art, w, i, d, false));
  add(art.m.tilePips[(w.grade[i] ?? 0) - 2]);
  return parts;
}

export class Cargo {
  readonly fixtures: Uint8Array;
  readonly loads: Uint8Array;
  readonly sprites: HTMLCanvasElement;
  readonly blocked: number[] = [];
  readonly #carriers: number[] = [];
  readonly #vanes = new Map<HTMLCanvasElement, number>();
  readonly #sizes = new Uint8Array(ALL_ITEMS.length);
  #tick = -1;
  hasCaps = false;
  moving = false;
  lapping = false;
  hasVanes = false;

  readonly layout: Layout;
  constructor(layout: Layout, art: Art) {
    this.layout = layout;
    const w = layout.yard;
    this.fixtures = new Uint8Array(w.kind.length * 4);
    this.loads = new Uint8Array(w.kind.length * 4);
    const icons: Icon[][] = [[]];
    for (const item of ALL_ITEMS) {
      const pic = art.item(item);
      icons[item + 1] = [{ pic, x: 0, y: 0 }];
      this.#sizes[item] = (pic.width - 1) | ((pic.height - 1) << 4);
    }
    for (const pic of art.m.vane) this.#vanes.set(pic, icons.push([{ pic, x: 5, y: 5 }]) - 1);
    const ids = new Map<HTMLCanvasElement, number>();
    const caps = new Map<string, number>();
    for (let i = 0; i < w.kind.length; i++) {
      const a = layout.arms[i];
      if (!a) continue;
      this.#carriers.push(i);
      this.fixtures[i * 4 + 2] = fitting(w, i);
      const parts = capAt(art, layout, i);
      if (parts.length === 0) continue;
      const key = parts
        .map(({ pic }) => {
          if (!ids.has(pic)) ids.set(pic, ids.size);
          return ids.get(pic);
        })
        .join(",");
      let cap = caps.get(key);
      if (cap === undefined) caps.set(key, (cap = icons.push(parts) - 1));
      this.fixtures[i * 4] = cap & 255;
      this.fixtures[i * 4 + 1] = cap >> 8;
      this.hasCaps = true;
    }
    const { c, g } = makeCanvas(COLS * TILE, Math.ceil(icons.length / COLS) * TILE);
    icons.forEach((layers, n) => {
      for (const icon of layers)
        g.drawImage(icon.pic, (n % COLS) * TILE + icon.x, Math.floor(n / COLS) * TILE + icon.y);
    });
    this.sprites = c;
  }

  update(art: Art): boolean {
    const w = this.layout.yard;
    if (this.#tick === w.tick) return false;
    this.#tick = w.tick;
    this.blocked.length = 0;
    this.moving = this.lapping = this.hasVanes = false;
    for (let k = 0; k < this.#carriers.length; k++) {
      const i = this.#carriers[k] ?? 0;
      const n = w.item[i] ?? NONE;
      if (isItem(n)) this.#ride(i, n);
      else this.#vane(i, art);
    }
    return true;
  }

  #ride(i: number, n: Item): void {
    const w = this.layout.yard;
    const at = i * 4;
    const flags = this.fixtures[at + 2] ?? 0;
    const prog = w.prog[i] ?? 0;
    const page = pageOf(w.kind[i] ?? NONE);
    const dir = page?.rides?.(w, i, this.layout.arms[i] ?? 0, n) ?? dirAt(w, i);
    this.moving = true;
    if (flags & 12) this.lapping = true;
    this.loads[at] = n + 1;
    this.loads[at + 1] = prog;
    this.loads[at + 2] = loadByte(w, i, dir);
    this.loads[at + 3] = this.#sizes[n] ?? 0;
    if (prog >= ACROSS && (flags & 3) !== 1) this.blocked.push(i);
  }

  #vane(i: number, art: Art): void {
    const w = this.layout.yard;
    const page = pageOf(w.kind[i] ?? NONE);
    const vane = page?.vane?.(art, w, i, this.layout.arms[i] ?? 0);
    this.loads[i * 4] = vane ? (this.#vanes.get(vane) ?? 0) : 0;
    this.loads[i * 4 + 1] = 255;
    if (vane) this.hasVanes = true;
  }
}
