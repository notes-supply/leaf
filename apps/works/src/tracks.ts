/** A belt's footprint and its material stay on the card until the yard changes. All belts of
 * each grade share the same march. Moving the view only changes the rectangle of tiles to draw. */
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { compiled, link } from "@sequoia-leaf/kit/program.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { beltTile, designKey, designOf, marksOf, TILE, woodOf } from "./art/belts.ts";
import type { Box } from "./art/ground.ts";
import type { Art } from "./art/index.ts";
import { Cargo } from "./cargo.ts";
import type { Layout } from "./layout.ts";
import { dirAt } from "./tiles.ts";
import { trackFragment, trackVertex } from "./track-shader.ts";

function texture(card: WebGL2RenderingContext): WebGLTexture {
  const tex = card.createTexture();
  card.bindTexture(card.TEXTURE_2D, tex);
  card.texParameteri(card.TEXTURE_2D, card.TEXTURE_MIN_FILTER, card.NEAREST);
  card.texParameteri(card.TEXTURE_2D, card.TEXTURE_MAG_FILTER, card.NEAREST);
  return tex;
}

function storage(card: WebGL2RenderingContext, w: number, h: number, bytes: Uint8Array | null): void {
  card.texImage2D(card.TEXTURE_2D, 0, card.RGBA8UI, w, h, 0, card.RGBA_INTEGER, card.UNSIGNED_BYTE, bytes);
}

/** One 16 by 16 mask per design, shared by every matching piece however far its march has come. */
function materials(layout: Layout) {
  const yard = layout.yard;
  const cells = new Uint8Array(yard.kind.length * 4);
  const masks: Uint8Array[] = [];
  const slots = new Map<number, number>();
  for (let i = 0; i < layout.arms.length; i++) {
    const arms = layout.arms[i];
    if (!arms) continue;
    const grade = yard.grade[i] ?? 1;
    const wood = woodOf(grade);
    const dir = dirAt(yard, i);
    const marks = marksOf(grade);
    const tint = yard.tint[i] ?? 0;
    const key = designKey(arms, dir, wood, tint, marks);
    let slot = slots.get(key);
    if (slot === undefined) {
      slot = masks.push(designOf(arms, dir, wood, tint, marks).bytes);
      slots.set(key, slot);
    }
    cells[i * 4] = slot & 255;
    cells[i * 4 + 1] = slot >> 8;
    cells[i * 4 + 2] = grade;
  }
  const width = 64 * TILE;
  const height = Math.max(1, Math.ceil(masks.length / 64)) * TILE;
  const art = new Uint8Array(width * height * 4);
  masks.forEach((mask, i) => {
    const at = (Math.floor(i / 64) * TILE * width + (i % 64) * TILE) * 4;
    for (let y = 0; y < TILE; y++) art.set(mask.subarray(y * TILE * 4, (y + 1) * TILE * 4), at + y * width * 4);
  });
  return { cells, art, width, height };
}

class Tracks {
  readonly #card: WebGL2RenderingContext;
  readonly #p: Painter;
  readonly #program: WebGLProgram;
  readonly #vao: WebGLVertexArrayObject;
  readonly #tiles: WebGLTexture;
  readonly #art: WebGLTexture;
  readonly #grid: WebGLUniformLocation | null;
  readonly #view: WebGLUniformLocation | null;
  readonly #steps: WebGLUniformLocation | null;
  readonly #loads: WebGLTexture;
  readonly #fittings: WebGLTexture;
  readonly #sprites: WebGLTexture;
  readonly #mode: WebGLUniformLocation | null;
  readonly #lead: WebGLUniformLocation | null;
  #cargo: Cargo | null = null;
  #artwork: Art | null = null;
  #fraction = 0;
  #layout: Layout | null = null;
  #box: Box | null = null;
  #march: readonly number[] = [];
  readonly #stepBuf = new Int32Array(9);
  #on: Layout | null = null;
  bytes = 0;

  static async open(card: WebGL2RenderingContext, painter: Painter, sc: Scope): Promise<Tracks | null> {
    const program = link(card, trackVertex, trackFragment, true);
    if (!program) return null;
    await compiled(card, program, sc);
    if (card.isContextLost() || !card.getProgramParameter(program, card.LINK_STATUS)) {
      card.deleteProgram(program);
      return null;
    }
    return new Tracks(card, painter, program);
  }

  private constructor(card: WebGL2RenderingContext, painter: Painter, program: WebGLProgram) {
    this.#card = card;
    this.#p = painter;
    this.#program = program;
    this.#vao = card.createVertexArray();
    this.#tiles = texture(card);
    this.#art = texture(card);
    this.#loads = texture(card);
    this.#fittings = texture(card);
    this.#sprites = texture(card);
    this.#mode = card.getUniformLocation(program, "uMode");
    this.#lead = card.getUniformLocation(program, "uLead");
    this.#grid = card.getUniformLocation(program, "uGrid");
    this.#view = card.getUniformLocation(program, "uView");
    this.#steps = card.getUniformLocation(program, "uSteps");
    painter.pass(() => {
      card.useProgram(program);
      card.uniform1i(card.getUniformLocation(program, "uTiles"), 0);
      card.uniform1i(card.getUniformLocation(program, "uArt"), 1);
      card.uniform1i(card.getUniformLocation(program, "uLoads"), 2);
      card.uniform1i(card.getUniformLocation(program, "uFittings"), 3);
      card.uniform1i(card.getUniformLocation(program, "uSprites"), 4);
    });
  }

  draw(layout: Layout, view: Box, steps: readonly number[], art: Art, lead: number): readonly number[] {
    this.#artwork = art;
    this.#fraction = lead;
    this.#on = layout;
    this.#box = view;
    this.#march = steps;
    this.#p.pass(this.#draw);
    return this.#cargo?.blocked ?? [];
  }

  #upload(layout: Layout, artwork: Art): Cargo {
    const card = this.#card;
    const { w, h } = layout.yard.land;
    if (layout !== this.#layout || !this.#cargo) {
      const { cells, art, width, height } = materials(layout);
      const cargo = new Cargo(layout, artwork);
      card.pixelStorei(card.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      storage(card, w, h, cells);
      card.activeTexture(card.TEXTURE1);
      storage(card, width, height, art);
      card.activeTexture(card.TEXTURE3);
      storage(card, w, h, cargo.fixtures);
      card.activeTexture(card.TEXTURE2);
      storage(card, w, h, null);
      card.pixelStorei(card.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      card.activeTexture(card.TEXTURE4);
      card.texImage2D(card.TEXTURE_2D, 0, card.RGBA, card.RGBA, card.UNSIGNED_BYTE, cargo.sprites);
      this.bytes = cells.byteLength * 3 + art.byteLength + cargo.sprites.width * cargo.sprites.height * 4;
      this.#layout = layout;
      this.#cargo = cargo;
    }
    const cargo = this.#cargo;
    if (cargo.update(artwork)) {
      card.activeTexture(card.TEXTURE2);
      card.pixelStorei(card.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      card.texSubImage2D(card.TEXTURE_2D, 0, 0, 0, w, h, card.RGBA_INTEGER, card.UNSIGNED_BYTE, cargo.loads);
      card.pixelStorei(card.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    }
    card.activeTexture(card.TEXTURE0);
    return cargo;
  }

  readonly #draw = (): void => {
    const layout = this.#on;
    const view = this.#box;
    if (!layout || !view || !this.#artwork) return;
    const card = this.#card;
    const { w, h } = layout.yard.land;
    card.useProgram(this.#program);
    card.bindVertexArray(this.#vao);
    card.activeTexture(card.TEXTURE4);
    card.bindTexture(card.TEXTURE_2D, this.#sprites);
    card.activeTexture(card.TEXTURE3);
    card.bindTexture(card.TEXTURE_2D, this.#fittings);
    card.activeTexture(card.TEXTURE2);
    card.bindTexture(card.TEXTURE_2D, this.#loads);
    card.activeTexture(card.TEXTURE1);
    card.bindTexture(card.TEXTURE_2D, this.#art);
    card.activeTexture(card.TEXTURE0);
    card.bindTexture(card.TEXTURE_2D, this.#tiles);
    const cargo = this.#upload(layout, this.#artwork);
    const x = Math.max(0, Math.floor(view.x / TILE) - 1);
    const y = Math.max(0, Math.floor(view.y / TILE) - 1);
    const cols = Math.min(w, Math.ceil((view.x + view.w) / TILE) + 1) - x;
    const rows = Math.min(h, Math.ceil((view.y + view.h) / TILE) + 1) - y;
    if (cols <= 0 || rows <= 0) return;
    const m = this.#march;
    for (let g = 0; g < 9; g++) this.#stepBuf[g] = m[g + 1] ?? 0;
    card.uniform1iv(this.#steps, this.#stepBuf);
    card.uniform4i(this.#grid, x, y, cols, rows);
    card.uniform4f(this.#view, view.x, view.y, 2 / view.w, -2 / view.h);
    card.uniform1f(this.#lead, this.#fraction);
    const n = cols * rows;
    this.#pass(0, n);
    if (cargo.moving) this.#pass(1, n);
    if (cargo.hasCaps) this.#pass(2, n);
    if (cargo.lapping) this.#pass(3, n);
    if (cargo.hasVanes) this.#pass(4, n);
  };
  #pass(mode: number, n: number): void {
    const card = this.#card;
    card.uniform1i(this.#mode, mode);
    card.drawArraysInstanced(card.TRIANGLE_STRIP, 0, 4, n);
    this.#p.sent.batches++;
    this.#p.sent.boxes += n;
  }
}

const retained = new WeakMap<Painter, Tracks>();

/** Give the belts their textures back when the card returns, using the ordinary tiles until ready. */
export async function openTracks(canvas: HTMLCanvasElement, p: Painter, sc: Scope): Promise<void> {
  const restore = async (): Promise<void> => {
    retained.delete(p);
    const card = canvas.getContext("webgl2");
    const tracks = card && (await Tracks.open(card, p, sc));
    if (tracks) retained.set(p, tracks);
  };
  p.restored(() => void restore());
  await restore();
}

export const trackBytes = (p: Painter): number => retained.get(p)?.bytes ?? 0;

/** Drivers that decline the belt program draw the same marching tile from its CPU picture. */
export function drawTracks(
  p: Painter,
  layout: Layout,
  view: Box,
  steps: readonly number[],
  art: Art,
  lead: number,
): readonly number[] | null {
  const tracks = retained.get(p);
  if (tracks) return tracks.draw(layout, view, steps, art, lead);
  const yard = layout.yard;
  const x0 = Math.max(0, Math.floor(view.x / TILE));
  const y0 = Math.max(0, Math.floor(view.y / TILE));
  const x1 = Math.min(yard.land.w, Math.ceil((view.x + view.w) / TILE));
  const y1 = Math.min(yard.land.h, Math.ceil((view.y + view.h) / TILE));
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = y * yard.land.w + x;
      const arms = layout.arms[i];
      if (!arms) continue;
      const grade = yard.grade[i] ?? 0;
      const tile = beltTile(arms, dirAt(yard, i), steps[grade] ?? 0, woodOf(grade), yard.tint[i] ?? 0, marksOf(grade));
      p.pic(tile, x * TILE - view.x, y * TILE - view.y);
    }
  return null;
}
