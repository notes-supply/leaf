/** The floor and shadows change when somebody edits this room. The people,
 * fish and other small moving things share one pass ordered by their feet. */
import {
  type Building,
  type Fitting,
  FITTINGS,
  footprint,
  gap,
  type Rect,
  REPAIRS,
  type Room,
  type Tile,
} from "@sequoia-leaf/core/interiors.ts";
import { GOLD, INK, SKY } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { IRON } from "../art/pal.ts";
import { corners, SIDE, TOP } from "../interiors/floor.ts";
import { clue, passage, pixels } from "./doors.ts";
import { cast, centre, paint } from "./furniture.ts";
import { garden, rubble } from "./glass.ts";
import { starlight } from "./stars.ts";
import type { Storey } from "./storey.ts";
import { railCentre, rim, workfloor } from "./workfloor.ts";

export function marks(g: Ctx, piece: Fitting, blocked = false) {
  const { w, h } = footprint(piece);
  for (let i = 0; i < w; i++)
    for (let j = 0; j < h; j++) corners(g, (piece.x + i) * TILE, (piece.y + j) * TILE, blocked);
}

export function repairMarker(g: Ctx, p: Tile, t: number) {
  const x = p.x * TILE,
    y = p.y * TILE - 23 + Math.round(1.5 * Math.sin(t * 4));
  R(g, x - 4, y - 4, 9, 10, INK);
  R(g, x - 5, y - 3, 11, 8, INK);
  R(g, x - 4, y - 3, 9, 7, GOLD[1]);
  R(g, x - 3, y - 4, 7, 9, GOLD[1]);
  R(g, x - 1, y + 5, 3, 2, GOLD[1]);
  R(g, x, y - 3, 1, 4, INK);
  R(g, x, y + 2, 1, 1, INK);
}

/** The storey's own fabric round its rooms: dark coursed stone, laid in courses
 * of a few heights with stones of any length, as the depot's foot is laid. */
const MASON = { w: 272, h: 178 } as const;
const masonry: { tile: HTMLCanvasElement | null } = { tile: null };
const patterns = new WeakMap<Ctx, CanvasPattern>();
function stonePattern(g: Ctx) {
  let fill = patterns.get(g);
  if (!fill) {
    fill = g.createPattern(stonework(), "repeat") ?? undefined;
    if (fill) patterns.set(g, fill);
  }
  return fill ?? INK;
}
function stonework() {
  if (masonry.tile) return masonry.tile;
  const { w, h } = MASON;
  const { c, g } = makeCanvas(w, h);
  R(g, 0, 0, w, h, INK);
  // Course heights that add up to the tile, so the wall carries on past its edge.
  const courses = [7, 6, 8, 6, 7, 5, 8, 7, 6, 7, 8, 6, 5, 7, 6, 8, 7, 6, 7, 6, 8, 7, 6, 6, 5, 7, 6];
  let y = 0;
  for (const [r, tall] of courses.entries()) {
    if (y >= h) break;
    const high = Math.min(tall, h - y);
    let x = Math.floor(hash(r, 0, 91) * 20);
    while (x < w + 20) {
      const long = 9 + Math.floor(hash(x, r, 92) ** 1.3 * 18);
      const v = hash(r, x, 93);
      const face = v > 0.94 ? IRON[2] : v > 0.5 ? IRON[1] : IRON[0];
      for (const a of [x, x - w]) {
        R(g, a + 1, y + 1, long - 1, high - 1, face);
        if (v > 0.78) R(g, a + 1, y + 1, long - 2, 1, v > 0.94 ? IRON[3] : IRON[2]);
        if (v < 0.12) R(g, a + 3, y + high - 2, Math.min(5, long - 4), 1, SKY[0]);
      }
      x += long;
    }
    y += high;
  }
  masonry.tile = c;
  return c;
}

/** The stone gives way to the page's own dark at the edge of the canvas, wherever the canvas stops. */
const PAGE = "#120e1c";
function fade(g: Ctx, { x, y, w, h }: Rect) {
  const edge = 28;
  // Each strip is filled only where it shades, so the whole view is not painted four more times a frame.
  for (const [x0, y0, x1, y1, bx, by, bw, bh] of [
    [x, 0, x + edge, 0, x, y, edge, h],
    [x + w, 0, x + w - edge, 0, x + w - edge, y, edge, h],
    [0, y, 0, y + edge, x, y, w, edge],
    [0, y + h, 0, y + h - edge, x, y + h - edge, w, edge],
  ] as const) {
    const shade = g.createLinearGradient(x0, y0, x1, y1);
    shade.addColorStop(0, PAGE);
    shade.addColorStop(1, PAGE + "00");
    g.fillStyle = shade;
    g.fillRect(bx, by, bw, bh);
  }
}

export interface Actor {
  readonly y: number;
  draw(): void;
}

function cover(g: Ctx, w: number, h: number) {
  R(g, -7, -36, w + 14, h + 43, INK);
  R(g, -5, -34, w + 10, h + 39, "#43304a");
  R(g, -4, -33, w + 8, h + 37, "#251d34");
  for (let y = -30; y < h; y += 8)
    for (let x = 0; x < w; x += 16) {
      R(g, x, y, 15, 7, (x / 16 + y) % 3 ? "#2d233b" : "#31263f");
      R(g, x, y, 14, 1, "#3e2e48");
      R(g, x + 14, y + 1, 1, 6, "#291f38");
    }
  for (const x of [0, w - 5]) R(g, x, -30, 5, h + 30, "#1f162a6b");
  for (const y of [-31, h - 4]) R(g, 0, y, w, 4, "#21172b84");
  const x = w / 2,
    y = h / 2 - 16;
  for (let i = 0; i < 10; i++) {
    R(g, x - i, y - 9 + i, 2 * i + 1, 1, "#42334e");
    R(g, x - i, y + 9 - i, 2 * i + 1, 1, "#42334e");
  }
  ell(g, x, y - 2, 3, 3, INK);
  R(g, x - 1, y, 3, 5, INK);
}

const includes = (a: Rect, b: Rect) =>
  a.x + a.w >= b.x - 8 && a.x <= b.x + b.w + 8 && a.y + a.h >= b.y - TOP && a.y <= b.y + b.h + 24;

export function roomArt(plan: Building, at: number, seed: number, frame = rim(plan, at)) {
  const room = plan.rooms[at];
  if (!room) throw Error("Missing room");
  const { w, h } = pixels(room.plot);
  const { rise } = frame;
  const floor = workfloor(plan, at, seed + at * 37, frame);
  const base = floor.getContext("2d");
  if (!base) throw Error("Missing canvas");
  base.setTransform(1, 0, 0, 1, SIDE, TOP);
  base.save();
  base.beginPath();
  base.rect(0, -rise, w, h + rise);
  base.clip();
  const props = room.items
    .flatMap((piece, index) => (FITTINGS[piece.kind].flat ? [] : [{ piece, index, ...centre(piece) }]))
    .toSorted((a, b) => a.y - b.y);
  const lamp = props.find((a) => a.piece.kind === "orrery" && a.piece.on);
  if (lamp) {
    R(base, 0, 0, w, h, "#17174751");
    glow(base, lamp.x, lamp.y - 13, 102, "#6675f386");
  }
  for (const a of props) cast(base, a.piece, a.x, a.y);
  for (const fault of room.damage) rubble(base, fault);
  base.restore();
  function draw(g: Ctx, x: number, y: number, show: boolean) {
    const foot = at === 0 ? 24 : 8;
    g.drawImage(floor, SIDE - 8, TOP - rise, w + 16, h + rise + foot, x - 8, y - rise, w + 16, h + rise + foot);
    if (show) for (const a of props) paint(g, a.piece, x + a.x, y + a.y, 0);
  }
  const water = room.damage.includes("pump") ? [] : frame.fixtures.filter((m) => m.kind === "basin").map(railCentre);
  return { draw, props, rise, lamp, water, key: frame.key };
}

/** Dragging a room can make many short-lived plans. Keep one canvas and
 * the unchanged walls only for the lifetime of that draft. A new shadowing
 * room changes the height of its neighbour’s back wall. */
export function drawingBoard() {
  const cache = new Map<number, { room: Room; art: ReturnType<typeof roomArt> }>();
  let page: ReturnType<typeof makeCanvas> | undefined;
  return {
    surface(w: number, h: number) {
      if (!page) page = makeCanvas(w, h);
      else {
        const { c, g } = page;
        if (c.width !== w) c.width = w;
        if (c.height !== h) c.height = h;
        g.resetTransform();
        g.clearRect(0, 0, w, h);
      }
      return page;
    },
    render(plan: Building, at: number, seed: number) {
      const known = cache.get(at),
        room = plan.rooms[at];
      const frame = rim(plan, at);
      if (room && room === known?.room && known.art.key === frame.key) return known.art;
      const art = roomArt(plan, at, seed, frame);
      if (room) cache.set(at, { room, art });
      return art;
    },
  };
}

/** The wall and floor of each room are stamped onto a single static canvas.
 * Only visible actors and interactive pieces have to be drawn on every step. */
export function scene(storey: Storey, seed: number, board?: ReturnType<typeof drawingBoard>) {
  const { box, plan, level, paths } = storey;
  const area = pixels(box);
  const width = area.w + 32,
    height = area.h + TOP + 32;
  const { c: floor, g: base } = board ? board.surface(width, height) : makeCanvas(width, height);
  const left = area.x - 16,
    top = area.y - TOP;
  base.translate(-left, -top);
  const stars: { floor: Rect; x: number; y: number }[] = [];
  const streams: Tile[] = [];
  const objects: { piece: Fitting; x: number; y: number }[] = [];
  const spaces = storey.rooms.map((entry) => ({ ...entry, ...pixels(entry.room.plot) })).toSorted((a, b) => a.y - b.y);
  for (const { room, at, open, x, y, w, h } of spaces) {
    if (room.seal === "hidden") {
      base.save();
      base.translate(x, y);
      cover(base, w, h);
      base.restore();
      continue;
    }
    const art = board ? board.render(plan, at, seed) : roomArt(plan, at, seed);
    art.draw(base, x, y, !open);
    if (!open) {
      R(base, x - 8, y - art.rise, w + 16, h + art.rise + 8, room.seal ? "#15152b90" : "#10122bb5");
      continue;
    }
    for (const mid of art.water) streams.push({ x: x + mid - 9, y: y - 19 });
    if (art.lamp) stars.push({ floor: { x, y, w, h }, x: x + art.lamp.x, y: y + art.lamp.y - 12 });
    for (const a of art.props) objects.push({ piece: a.piece, x: x + a.x, y: y + a.y });
  }
  for (const path of paths) passage(base, plan, path, level);
  objects.sort((a, b) => a.y - b.y);
  const mysteries = paths.filter((e) => plan.rooms[e.b]?.seal === "hidden").map(gap);
  return {
    draw(g: Ctx, view: Rect, t: number, actors: readonly Actor[]) {
      g.setTransform(1, 0, 0, 1, -view.x, -view.y);
      g.fillStyle = stonePattern(g);
      g.fillRect(view.x, view.y, view.w, view.h);
      fade(g, view);
      g.drawImage(floor, left, top);
      for (const { x, y } of streams) {
        for (let i = 0; i < 3; i++) R(g, x, y + ((Math.floor(t * 15) + i * 4) % 10), 1, 2, "#b6f9ee");
      }
      for (const light of stars) {
        const { x, y, w, h } = light.floor;
        if (!includes(view, light.floor)) continue;
        g.save();
        g.beginPath();
        g.rect(x, y, w, h);
        g.clip();
        starlight(g, light.x, light.y, t);
        g.restore();
      }
      let next = 0;
      for (const { piece, x, y } of objects) {
        if (y < view.y || y > view.y + view.h + 94 || x < view.x - 44 || x > view.x + view.w + 44) continue;
        while ((actors[next]?.y ?? Infinity) < y) actors[next++]?.draw();
        paint(g, piece, x, y, t);
      }
      while (next < actors.length) actors[next++]?.draw();
      for (const space of spaces) {
        if (!space.open || !includes(view, space)) continue;
        const { room, x, y, w, h } = space;
        g.save();
        g.translate(x, y);
        if (room.wall === "glass") {
          g.beginPath();
          g.rect(0, -TOP, w, h + TOP);
          g.clip();
          garden(g, room, w / 2, t);
        }
        for (const fault of room.damage) repairMarker(g, REPAIRS[fault], t);
        g.restore();
      }
      for (const r of mysteries) clue(g, r, t);
    },
  };
}
