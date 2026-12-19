import { teachers } from "@sequoia-leaf/core/places.ts";
import { TILE_PX as T } from "@sequoia-leaf/factory";
import type { Point } from "@sequoia-leaf/world";
import type { Shop } from "@sequoia-leaf/world/city";

import { along, plan } from "../plan.ts";
import type { Clearing } from "../range.ts";
import type { Streets, Walk } from "../walk.ts";
import { hostAt } from "./houses.ts";
import type { Choice, Dialogue, Fixture, Line, Prompt, Speaker, Trader } from "./kind.ts";
import * as list from "./list.ts";

const interactions = Object.values(list);
const furnishings = interactions.flatMap((i) => (i.fitting ? [i.fitting] : []));
export const services = new Map(
  interactions.flatMap((i) => (i.service ? [[i.service.id, i.service.open] as const] : [])),
);
export function speak(speaker: Speaker, w: Walk, line: Line): Dialogue {
  const choices: Choice[] = [];
  for (const [label, respond] of line.replies ?? []) choices.push({ label, select: respond });
  for (const c of line.offers ?? []) choices.push(c);
  if (!line.focused)
    for (const interaction of interactions) {
      const extra = interaction.offer?.(speaker, w, line);
      if (extra) choices.push(extra);
    }
  const above = { ...speaker.above };
  if (line.object && w.room) above.y = Math.min(above.y, hostAt(w.room, w.floor).y - 29);
  return {
    who: line.who,
    text: line.text,
    above,
    choices,
    ...(speaker.bench ? { bench: speaker.bench } : {}),
    ...(line.object ? { object: true } : {}),
    ...(line.notes ? { notes: line.notes } : {}),
    ...(line.reading ? { reading: line.reading } : {}),
    ...(line.work ? { work: line.work } : {}),
  };
}

const cell = (pixel: number) => Math.floor(pixel / 192);
const key = (x: number, y: number) => x + y * 65536;
/** Index permanent places once. Per-frame work touches one block, or the
 * current storey. A moving target never invalidates the static index. */
export class Actions {
  readonly guides = new Map<number, Prompt>();
  readonly byAddress = new Map<string, Prompt>();
  readonly traders: Trader[] = [];
  readonly fixtures: (Point & { art: Fixture })[] = [];
  readonly outdoors: Prompt[] = [];
  readonly #cells = new Map<number, Prompt[]>();
  readonly #rooms = new Map<Shop, Prompt[][]>();
  readonly #moving = interactions.flatMap((i) => (i.moving ? [i.moving] : []));
  readonly #streets: Streets;
  constructor(streets: Streets) {
    this.#streets = streets;
  }
  survey(places: readonly Clearing[]) {
    this.byAddress.clear();
    this.guides.clear();
    this.traders.length = 0;
    this.fixtures.length = 0;
    this.outdoors.length = 0;
    this.#cells.clear();
    this.#rooms.clear();
    const streets = this.#streets;
    const map = { streets, add: (p: Prompt) => this.#add(p) };
    for (const i of interactions) {
      i.prepare?.(map);
      if (i.stand) for (const a of streets.furniture) i.stand(map, a, { x: (a.x + a.w / 2) * 16, y: (a.y + a.h) * 16 });
      if (i.building) for (const b of streets.shops) i.building(map, b);
      if (i.clearing) for (const p of places) i.clearing(map, p);
    }
    for (const shop of streets.shops) {
      for (let floor = 0; floor < shop.floors; floor++) {
        const p = plan(shop, floor);
        for (const f of p.fittings) {
          const at = { x: shop.x * T + along(p, f.x + f.w / 2), y: shop.y * T + f.y + f.h };
          for (const apply of furnishings) apply(map, shop, floor, f, at);
        }
      }
    }
  }
  #add(p: Prompt) {
    if (p.bench) this.guides.set(teachers[p.bench].trail, p);
    if (p.trail !== undefined) this.guides.set(p.trail, p);
    if (p.address) this.byAddress.set(p.address, p);
    if (p.trader) this.traders.push(p.trader);
    if (p.inside) {
      const building = this.#rooms.get(p.inside) ?? [];
      (building[p.floor ?? 0] ??= []).push(p);
      this.#rooms.set(p.inside, building);
      return;
    }
    this.outdoors.push(p);
    if (p.fixture) this.fixtures.push({ x: p.x, y: p.y, art: p.fixture });
    const r = p.footprint ?? 112;
    for (let y = cell(p.y - r); y <= cell(p.y + r); y++)
      for (let x = cell(p.x - r); x <= cell(p.x + r); x++) {
        const k = key(x, y),
          row = this.#cells.get(k) ?? [];
        row.push(p);
        this.#cells.set(k, row);
      }
  }
  find(w: Walk, point: Point | null): Prompt | null {
    if (w.conversation) return null;
    const at = point ?? w.body;
    const row = w.room ? this.#rooms.get(w.room)?.[w.floor] : this.#cells.get(key(cell(at.x), cell(at.y)));
    let score = Infinity,
      best: Prompt | null = null;
    const consider = (p: Prompt) => {
      if (p.available && !p.available(w, point)) return;
      const cost = point ? (p.hit(point) ? (p.priority ?? 0) : Infinity) : p.score(w);
      if (cost < score) {
        score = cost;
        best = p;
      }
    };
    if (!w.room)
      for (const live of this.#moving) {
        const p = live(w);
        if (p) consider(p);
      }
    if (row) for (const p of row) if (!w.car?.driving || (point && p.fromSeat)) consider(p);
    return best;
  }
}
