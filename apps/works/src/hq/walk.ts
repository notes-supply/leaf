/** The same character, camera and gestures as a Factory visit. A new
 * revision replaces the scenery under the character without moving the lens. */
import {
  arrange,
  type Change,
  type Decor,
  type Door,
  type Fitting,
  type Headquarters,
  occupant,
  REPAIRS,
  type Room,
  SHELLS,
  threshold,
  type Tile,
} from "@sequoia-leaf/core/interiors.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { TILE } from "../art/belts.ts";
import { sparks } from "../art/fittings.ts";
import { grid, SIDE, surface, TOP } from "../interiors/floor.ts";
import { visit, walker } from "../interiors/visit.ts";
import { doorAt } from "./doors.ts";
import { centre, paint } from "./furniture.ts";
import { footing, marks, scene } from "./scene.ts";

export interface InHand {
  kind: Decor;
  turned: boolean;
  index: number;
}

export function drop(room: number, tool: InHand, p: Tile): Change {
  const { kind, turned, index } = tool;
  const { x, y } = p;
  return index < 0 ? { action: "place", room, kind, x, y, turned } : { action: "move", room, index, x, y, turned };
}

/** Tall furniture overlaps the square just behind it. Prefer the footprint,
 * but let a press on a lampshade or the top shelf reach the same object. */
export function hit(room: Room, tile: Tile, pixel: Tile) {
  const index = occupant(room, tile);
  if (index !== -1) return index;
  if (pixel.y % TILE >= 5) {
    const upper = occupant(room, { x: tile.x, y: tile.y + 1 });
    const kind = room.items[upper]?.kind;
    if (kind && ["lamp", "bookcase", "citrus", "easel", "globe", "gramophone", "aquarium", "fern"].includes(kind))
      return upper;
  }
  return occupant(room, tile, true);
}

interface Actions {
  door(d: Door | "out"): void;
  tap(tile: Tile, pixel: Tile): boolean;
  key(key: string, point: Tile): void;
  moved(): void;
  readonly canWalk: () => boolean;
}

export function walk(
  life: Scope,
  stage: HTMLElement,
  first: Headquarters,
  at: number,
  firstRoom: Room,
  from: Door | "out",
  act: Actions,
) {
  let hq = first,
    room = firstRoom;
  let solid = footing(room, hq.rev);
  const size = SHELLS[room.kind];
  const { w, h } = size;
  const seed = hq.id * 37 + at;
  let art = scene(hq.building, at, seed);
  const { c, g, put, figure } = surface(art.floor);
  const mesh = grid(w, h);
  const start = threshold(room.kind, from);
  const person = walker(start.x * TILE + 8, start.y * TILE + 10);
  let hover: Tile | null = null,
    hand: InHand | null = null,
    selected = -1;
  let ghost: { piece: Fitting; blocked: boolean } | null = null;
  let shine: { at: number; x: number; y: number; big: boolean } | null = null;
  let lastDoor: Door | "out" | undefined = from;
  const still = lessMotion();
  c.className = "hq-canvas";
  stage.replaceChildren(c);
  function point(tile: Tile | null) {
    hover = tile;
    ghost = null;
    if (!hand || !tile) return;
    const piece = { kind: hand.kind, turned: hand.turned, on: room.items[hand.index]?.on ?? false, ...tile };
    const blocked = typeof arrange(hq.building, drop(at, hand, tile)) === "string";
    ghost = { piece, blocked };
  }
  const actor = {
    get y() {
      return person.drawY;
    },
    draw: () => figure(person),
  };
  const actors = [actor];
  const camera = visit(life, {
    w,
    h,
    stage,
    canvas: c,
    focus: size,
    person,
    solid: () => solid,
    key: (key, _e, last) =>
      act.key(key, last ?? { x: Math.floor(person.drawX / TILE), y: Math.floor(person.drawY / TILE) }),
    hover: point,
    tap(tile, pixel) {
      if (act.tap(tile, pixel)) return;
      if (tile.x >= 0 && tile.x < w && tile.y >= 0 && tile.y < h) camera.walk(tile.x, tile.y);
    },
    moved: () => act.moved(),
    draw(now) {
      const t = still ? 0 : now / 1000;
      put(art.floor, -SIDE, -TOP);
      if (hand) put(mesh, 0, 0);
      art.draw(g, t, actors, selected);
      if (ghost) {
        const { piece, blocked } = ghost;
        const { x, y } = centre(piece);
        g.globalAlpha = blocked ? 0.52 : 0.87;
        paint(g, piece, x, y, t);
        g.globalAlpha = 1;
        marks(g, piece, blocked);
      }
      if (shine) {
        const age = (now - shine.at) / 800;
        if (age > 1) shine = null;
        else sparks(g, shine.x, shine.y, age, shine.big);
      }
      const tile = { x: Math.floor(person.drawX / TILE), y: Math.floor(person.drawY / TILE) };
      const d = doorAt(hq.building, at, tile);
      const near =
        d && tile.x === threshold(room.kind, d).x && (d === "out" ? person.drawY > h * TILE - 6 : person.drawY < 9)
          ? d
          : undefined;
      const passed = near && near !== lastDoor && person.moving && act.canWalk();
      lastDoor = near;
      if (passed && near) act.door(near);
    },
  });
  camera.toggle();
  return {
    ...camera,
    update(next: Headquarters) {
      const current = next.building.rooms[at];
      if (!current) return;
      hq = next;
      room = current;
      art = scene(next.building, at, seed);
      solid = footing(current, hq.rev);
      point(hover);
    },
    tool(tool: InHand | null, index = -1) {
      hand = tool;
      selected = index;
      point(hover);
    },
    celebrate(change: Change) {
      if (still) return;
      const big = change.action === "repair" || change.action === "build";
      const item =
        room.items[change.action === "place" ? room.items.length - 1 : "index" in change ? change.index : -1];
      const p =
        change.action === "repair"
          ? REPAIRS[change.fault]
          : change.action === "build"
            ? threshold(room.kind, change.door)
            : null;
      const pos = p ? { x: p.x * TILE, y: p.y * TILE } : item && change.action !== "remove" ? centre(item) : null;
      if (pos) shine = { at: performance.now(), ...pos, big };
    },
  };
}
