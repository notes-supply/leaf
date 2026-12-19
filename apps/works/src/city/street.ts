import {
  addresses,
  barrows,
  callers,
  frontOf,
  hawkers,
  type Look,
  PLACES,
  workshop,
} from "@sequoia-leaf/core/places.ts";
import { POSE } from "@sequoia-leaf/core/poses.ts";
import { facing, type Parking, type Wheels } from "@sequoia-leaf/country/city/buggy.ts";
import type { Dressed, Guard } from "@sequoia-leaf/country/city/combat.ts";
import { type Errand, errands, neighbours } from "@sequoia-leaf/country/city/errands.ts";
import { benches, board, lamps, trees, well as water } from "@sequoia-leaf/country/city/green.ts";
import { type Hat, passer } from "@sequoia-leaf/country/city/neighbours.ts";
import { type Clearing, enterClearing, near, rim } from "@sequoia-leaf/country/city/range.ts";
import type { Visitor } from "@sequoia-leaf/country/city/report.ts";
import { STOPS } from "@sequoia-leaf/country/city/stops.ts";
import { hostAt, type Streets, threshold, type Walk } from "@sequoia-leaf/country/city/walk.ts";
import {
  dressed as wearing,
  fighting,
  isPiece,
  type Outfit,
  patterns,
  specimens,
} from "@sequoia-leaf/factory/field.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { CREAM, GOLD, INK, PAPER, SKY } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { bake, type Body, type Dir, FOOT_X, FOOT_Y, lookFor, paintSkin, posed } from "@sequoia-leaf/kit/skin.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type Building, elevation, REDWOOD, shop, WEST_GATE } from "@sequoia-leaf/world/city";

import { brush } from "../art/brush.ts";
import { bench, crates, sign, well } from "../art/country/sprites.ts";
import { lantern } from "../art/machines.ts";
import { bush, fern } from "../art/nature.ts";
import { type Sprite } from "../art/pal.ts";
import { birch, giant, tree } from "../art/woods.ts";
import { SKINS } from "../figure/skins.ts";
import { beastShadow, catchSample, drawCreature, drawShot, flash, hand, paintTell, poseAt } from "./action.ts";
import { ageOf, laterFront } from "./ages.ts";
import { type Axles, axles, bearing } from "./buggy.ts";
import { litter, marker as flag, trailSign } from "./clearing.ts";
import { clothing, hatHeight, headwear, weapon } from "./equipment.ts";
import type { RoomArt } from "./fittings.ts";
import type { Footsteps } from "./footsteps.ts";
import { front, styleOf } from "./front.ts";
import { garageFront } from "./garage.ts";
import { room } from "./rooms.ts";
import { displayAt, thresholdDoor, wisp } from "./shopfront.ts";
import { bed, flagstones, streetLamp, verge } from "./verge.ts";
import { roofOf, WOOD } from "./woodwork.ts";

export interface Surface {
  stretch(c: HTMLCanvasElement, x: number, y: number, w: number, h: number, alpha?: number): void;
  rect(x: number, y: number, w: number, h: number, colour: string, alpha?: number): void;
}
export interface Window {
  left: number;
  top: number;
  w: number;
  h: number;
  k: number;
  dpr?: number;
}
export interface StreetSprite {
  x: number;
  y: number;
  art: Sprite;
  marker: number | undefined;
}

export type Traffic = (win: Window) => readonly StreetSprite[];

function project(p: Surface, win: Window) {
  const { left, top, k } = win;
  return (s: Sprite, x: number, y: number, a = 1, scale = 1) => {
    const u = Math.round((x - left - s.ax * scale) * k),
      v = Math.round((y - top - s.ay * scale) * k);
    p.stretch(s.c, u, v, s.c.width * k * scale, s.c.height * k * scale, a);
  };
}

export function paintRoad(p: Surface, win: Window, traffic: readonly StreetSprite[]) {
  const put = project(p, win);
  for (const { x, y, art, marker } of traffic.toSorted((a, b) => a.y - b.y)) put(art, x, y, 1, marker);
}

interface Item {
  readonly y: number;
  readonly draw: () => void;
}

// Labels appear while the street and the people on it are still visible.
const LABELS_BELOW = 0.64;
const PEOPLE_FROM = 0.24;

function streetTree(i: number, size: number) {
  return i % 4 === 0 ? giant(size + 6, 319 + i) : i % 4 === 1 ? birch(size + 4, 319 + i) : tree(size, 319 + i);
}

function handLamp() {
  const { c, g } = makeCanvas(7, 11);
  lantern(g, 1, 2, GOLD[1], CREAM);
  R(g, 2, 1, 3, 1, GOLD[0]);
  return { c, ax: 3, ay: 6 };
}
/** The glass and its light hang from the same hand, including on another walker. */
function carrying(walk: Walk, guard: Guard, x: number, y: number, dir: Dir, pose: number) {
  if (
    pose === POSE.sit ||
    guard.pvp ||
    guard.motion ||
    (guard === walk.field?.self ? walk.field.place !== undefined : near(walk.streets.places, { x, y }))
  )
    return null;
  const swing = pose === POSE.stepA || pose === POSE.runA ? 1 : pose === POSE.stepB || pose === POSE.runB ? -1 : 0;
  return { x: x + (dir === 1 || dir === 3 ? -1 : 1) * (6 + swing), y: y - 6 - Math.abs(swing) };
}

function shadow(): Sprite {
  const { c, g } = makeCanvas(18, 9);
  ell(g, 9, 4, 8, 3, "#1b0e2540");
  ell(g, 9, 4, 6, 2, "#1b0e255e");
  return { c, ax: 9, ay: 4 };
}
function icon(draw: (g: Ctx) => void): Sprite {
  const { c, g } = makeCanvas(32, 32);
  draw(g);
  return { c, ax: 16, ay: 16 };
}
/** A point just above the walker, in the same colours as their dot on the map. */
function pointer(): Sprite {
  return icon((g) => {
    for (let i = 0; i < 7; i++) R(g, 9 + i, 12 + i, 15 - 2 * i, 3, INK);
    for (let i = 0; i < 6; i++) R(g, 11 + i, 13 + i, 11 - 2 * i, 1, CREAM);
    for (let i = 0; i < 3; i++) R(g, 14 + i, 14 + i, 5 - 2 * i, 1, SKY[4]);
  });
}
function small(l: Building): Sprite {
  const w = l.w * 2,
    h = l.h * 2,
    r = roofOf(l);
  const { c, g } = makeCanvas(w + 2, h + 6);
  R(g, 1, 2, w, h + 3, INK);
  R(g, 2, 5, w - 2, h - 1, WOOD[3]);
  R(g, 3, 2, w - 4, h - 4, r[3]);
  R(g, 1, 4, w, h - 6, r[2]);
  R(g, 0, h - 2, w + 2, 2, r[0]);
  R(g, w / 2, h - 1, 3, 5, INK);
  for (let x = 3; x < w - 1; x += 5) R(g, x, h + 1, 2, 1, GOLD[1]);
  return { c, ax: w / 2 + 1, ay: h + 4 };
}
const looks = new Map<string, Look>();
for (const place of Object.values(PLACES)) place.rooms.forEach((f, i) => looks.set(place.id + i, f.person.look));
for (const [id, c] of Object.entries(callers)) looks.set(id, c.look);
for (const c of barrows) looks.set(c.who, c.look);
for (const seller of hawkers) for (const name of seller.names) looks.set(name, seller.look);
for (const c of STOPS) looks.set(c.hand, c.look);
looks.set(workshop.host, workshop.look);
function customer(id: string): Body {
  return bake(paintSkin(Object.assign(lookFor(id), looks.get(id))));
}
const ease = (t: number) => t * t * (3 - 2 * t);
/** The map and the street use the same lots. Roofs at map scale cost a tiny shared picture each.
 * The player, pedestrians, street furniture and fronts are sorted together at walking height. */
export class CityPaint {
  feet: Footsteps | null = null;
  readonly #sprites = new Map<string, Sprite>();
  readonly #rooms = new Map<string, RoomArt>();
  readonly #cars = new Map<string, Axles>();
  readonly #bodies = new Map<string, Body>();
  readonly #streets: Streets;
  readonly #nearest = Array.from({ length: 4 }, () => new WeakMap<Building, Sprite>());
  readonly #distant = new WeakMap<Building, Sprite>();
  readonly #people: { resident: Errand; x: number; y: number }[] = [];
  #onScreen: readonly Building[] = [];
  #bounds = { left: 0, top: 0, right: 0, bottom: 0 };
  readonly #mine: () => Body | null;
  constructor(streets: Streets, mine: () => Body | null = () => null) {
    this.#mine = mine;
    this.#streets = streets;
  }
  #keep(id: string, make: () => Sprite): Sprite {
    const had = this.#sprites.get(id);
    if (had) return had;
    const made = make();
    this.#sprites.set(id, made);
    return made;
  }
  face(id: string): Body {
    const had = this.#bodies.get(id);
    if (had) return had;
    const made = customer(id);
    this.#bodies.set(id, made);
    return made;
  }
  mannequin(hat: Hat | null, gear: Outfit, pose: number): HTMLCanvasElement | undefined {
    const frame = posed(this.#mine() ?? this.face("traveller"), 0, pose);
    if (!frame) return;
    const { c, g } = makeCanvas(34, 30);
    const x = 12,
      y = 27;
    const put = (s: Sprite, px = x, py = y) => g.drawImage(s.c, px - s.ax, py - s.ay);
    put(this.#keep("shade", shadow));
    g.drawImage(frame, x - FOOT_X, y - FOOT_Y);
    const coat = clothing(gear, 0, pose);
    if (coat) put(coat);
    if (hat) put(headwear(hat), x, y - hatHeight(0, pose));
    const held = wearing(gear).attack;
    if (isPiece(held)) put(weapon(held, -0.79), x + 6, y - 8 + (pose === POSE.breath ? 1 : 0));
    return c;
  }
  #house(l: Building, far: boolean, stage = this.#streets.age(l.town)): Sprite {
    const age = far ? 0 : ageOf(l, stage);
    const books = far ? this.#distant : this.#nearest[age];
    const old = books?.get(l);
    if (old) return old;
    const id = `${far ? "mini" : "front" + age}/${l.use}/${l.w}/${l.floors}/${frontOf(l.use).detached ? l.look % 6 : roofOf(l)[2]}/${age || far ? 0 : styleOf(l)}`;
    const sprite = this.#keep(id, () =>
      far ? small(l) : frontOf(l.use).bay ? garageFront(age) : age ? laterFront(l, age) : front(l),
    );
    books?.set(l, sprite);
    return sprite;
  }
  #opening(n: number, age: number) {
    return this.#keep("door/" + age + "/" + n, () => thresholdDoor(n, age));
  }
  #parcel(who: Errand["who"]): Sprite {
    return this.#keep("parcel/" + who, () => {
      const { c, g } = makeCanvas(16, 16);
      g.translate(8, 12);
      callers[who].parcel(brush(g));
      return { c, ax: 8, ay: 12 };
    });
  }
  #shade(l: Building): Sprite {
    return this.#keep("shade" + l.w, () => {
      const { c, g } = makeCanvas(l.w * 16 + 20, 29);
      ell(g, 8 * l.w + 10, 14, 8 * l.w + 9, 13, "#160d2836");
      ell(g, 8 * l.w + 8, 13, 8 * l.w, 10, "#160d2840");
      return { c, ax: 8 * l.w + 10, ay: 12 };
    });
  }
  #verge(l: Building): Sprite {
    return this.#keep("verge/" + (shop(l) ? l.use : l.w) + "/" + (l.look % 4), () => verge(l));
  }
  #den(place: Clearing): Sprite {
    return this.#keep("den/" + place.id, () => litter(place));
  }
  #ahead?: { key: string; pictures: Generator<Sprite> };
  *#surroundings(x: number, y: number, w: number, h: number): Generator<Sprite> {
    for (const place of this.#streets.places) {
      const edge = place.radius * 1.16 + 72;
      if (Math.abs(x - place.x) <= w + edge && Math.abs(y - place.y) <= h + edge) yield this.#den(place);
    }
    const seen = new Set<Sprite>();
    for (const l of this.#streets.lots) {
      if (
        !this.#streets.active(l) ||
        Math.abs((l.x + l.w / 2) * 16 - x) > w + 8 * l.w + 20 ||
        Math.abs((l.y + l.h) * 16 - y) > h + 220
      )
        continue;
      for (const pic of [this.#house(l, false), this.#shade(l), this.#verge(l), this.#house(l, true)]) {
        if (seen.has(pic)) continue;
        seen.add(pic);
        yield pic;
      }
    }
  }
  ahead(p: Painter, walk: Walk, until: number) {
    if (walk.room || walk.map || p.behind || performance.now() >= until) return;
    const block = 512;
    const x = Math.round(walk.body.x / block) * block,
      y = Math.round(walk.body.y / block) * block;
    const w = Math.ceil(p.canvas.width / (2 * PEOPLE_FROM)) + block,
      h = Math.ceil(p.canvas.height / (2 * PEOPLE_FROM)) + block;
    const key = [x, y, w, h, this.#streets.revision, p.atlas.turns].join("/");
    if (this.#ahead?.key !== key) this.#ahead = { key, pictures: this.#surroundings(x, y, w, h) };
    const stop = Math.min(until, performance.now() + 1.5);
    for (let i = 0; i < 6 && performance.now() < stop; i++) {
      const next = this.#ahead.pictures.next();
      if (next.done) return;
      p.prepare(next.value.c);
    }
  }
  *prepare(): Generator<void> {
    for (const l of this.#streets.shops) {
      if (l.town !== undefined) continue;
      this.#house(l, false);
      yield;
    }
    for (const id of ["traveller", ...neighbours, ...addresses.slice(0, 1).map((a) => a.id + 0)]) {
      this.face(id);
      yield;
    }
    for (const trader of this.#streets.actions.traders) {
      this.face(trader.who);
      yield;
    }
    for (const id of neighbours) this.#parcel(id);
    yield* errands(this.#streets);
    for (const [i, [, , size]] of trees.entries()) {
      this.#keep("tree" + i, () => streetTree(i, size));
      yield;
    }
    for (const l of this.#streets.lots) {
      if (l.town !== undefined) continue;
      this.#house(l, true);
      this.#shade(l);
      this.#verge(l);
      for (let stage = l.stage; stage <= 3; stage++) {
        this.#house(l, false, stage);
        yield;
      }
    }
  }
  /** Hit the same sign or neighbour that was painted, even during a camera change. */
  #hit(walk: Walk, x: number, y: number) {
    if (walk.conversation) return null;
    if (walk.car?.driving) return walk.hit(x, y);
    if (!walk.room) {
      if (!walk.map) {
        const m = walk.field?.creatures.find((m) => m.life && Math.abs(m.x - x) < 23 && Math.abs(m.y - 14 - y) < 24);
        if (m)
          return {
            action: "hunt" as const,
            m,
            label: (walk.field?.place === m.id ? "Strike " : "Approach ") + specimens[m.beast].name,
          };
        const now = (walk.clock?.() ?? 0) * 1000;
        const rival = walk.others.find(
          (v) =>
            v.gear?.guard.pvp !== undefined &&
            v.gear.guard.pvp <= now &&
            (walk.field?.self.pvp ?? Infinity) <= now &&
            Math.abs(v.x - x) < 12 &&
            Math.abs(v.y - y - 10) < 15 &&
            (!walk.field?.challenge || walk.field.challenge.tag === v.gear.guard.tag),
        );
        if (rival) return { action: "bout" as const, rival, label: "Strike" };
      }
      const who = this.#people.find((a) => Math.abs(x - a.x) < 11 && Math.abs(y - a.y + 10) < 14);
      if (who) return { ...who, label: "Talk to " + passer(who.resident.who) };
    }
    return walk.hit(x, y);
  }
  hint(walk: Walk, x: number, y: number) {
    const target = this.#hit(walk, x, y);
    if (!target) return null;
    const { label } = target;
    if ("glyph" in target) return { label, at: target.glyph };
    const p = "m" in target ? target.m : "rival" in target ? target.rival : target;
    return { label, at: { x: p.x, y: p.y - 30 } };
  }
  tap(walk: Walk, x: number, y: number): void {
    const target = this.#hit(walk, x, y);
    if (!target) return walk.input({ kind: "tap", x, y });
    if ("resident" in target) return walk.input({ kind: "hail", index: target.resident.id });
    if ("m" in target) {
      const m = target.m;
      if (walk.field?.place === m.id) return walk.input({ kind: "strike", x: 0, y: 0 });
      const den = walk.streets.places[m.id];
      if (den) return walk.input({ kind: "tap", ...enterClearing(den, walk.body) });
      return;
    }
    if ("rival" in target) {
      const dx = target.rival.x - walk.body.x,
        dy = target.rival.y - walk.body.y;
      const d = Math.hypot(dx, dy) || 1;
      return walk.input({ kind: "strike", x: dx / d, y: dy / d });
    }
    const aim = target.aim ?? { x, y };
    walk.input({ kind: "tap", x: aim.x, y: aim.y });
  }
  // Keep the depth order across blocks. Refill only when the camera leaves the spare strip.
  #nearby(left: number, top: number, right: number, bottom: number): readonly Building[] {
    const b = this.#bounds;
    if (
      left < b.left ||
      top < b.top ||
      right > b.right ||
      bottom > b.bottom ||
      b.right - b.left > right - left + 1024 ||
      b.bottom - b.top > bottom - top + 1024
    ) {
      b.left = left - 192;
      b.top = top - 192;
      b.right = right + 192;
      b.bottom = bottom + 192;
      this.#onScreen = this.#streets.lots.filter(
        (l) =>
          (l.x + l.w) * 16 + 96 > b.left &&
          l.x * 16 - 96 < b.right &&
          (l.y + l.h) * 16 + 96 > b.top &&
          (l.y + l.h) * 16 - 180 < b.bottom,
      );
    }
    return this.#onScreen;
  }
  /** Place each light at the glass, flame or glowing creature that casts it. */
  lights(
    left: number,
    top: number,
    w: number,
    h: number,
    light: (x: number, y: number, r: number, power: number) => void,
    walk: Walk | null,
  ): void {
    const glow = (x: number, y: number, r: number, power: number) => {
      if (x > -r && y > -r && x < w + r && y < h + r) light(x, y, r, power);
    };
    const lanternAt = (x: number, y: number) => {
      glow(x, y - 22, 38, 0.51);
      glow(x, y - 22, 15, 0.8);
    };
    for (const l of this.#nearby(left, top, left + w, top + h)) {
      if (!this.#streets.active(l)) continue;
      const x = (l.x + l.w / 2) * 16 - left,
        y = (l.y + l.h) * 16 - top;
      if (frontOf(l.use).bay) {
        glow(x - 14, y - 36, 36, 0.86);
        glow(x + 42, y - 36, 36, 0.86);
        glow(x + 12, y - 11, 28, 0.53);
      } else if (shop(l)) {
        glow(x - 8 * l.w + displayAt(l), y - 21, 33, 0.69);
        glow(x - 19, y - 20, 35, 0.74);
        glow(x + 19, y - 20, 35, 0.74);
        glow(x, y - 7, 32, 0.48);
        if (!frontOf(l.use).tree) lanternAt(x - 8 * l.w + 6, y + 14);
      } else if (frontOf(l.use).detached) {
        glow(x + (l.look % 6 === 1 ? -11 : 11), y - 14, 22, 0.63);
      } else {
        const a = l.w * 4;
        glow(x - a - 2, y - 19, 25, 0.31);
        glow(x + a + 2, y - 19, 25, 0.31);
      }
    }
    if (walk?.car?.driving) {
      const { angle } = walk.car;
      const x = walk.body.drawX - left,
        y = walk.body.drawY - top;
      glow(x + Math.cos(angle) * 23, y + Math.sin(angle) * 23 - 6, 23, 0.88);
      glow(x + Math.cos(angle) * 43, y + Math.sin(angle) * 43 - 4, 38, 0.51);
    }
    if (walk && !walk.room) {
      if (!walk.map) {
        const cast = (g: Guard, x: number, y: number, dir: Dir, pose: number) => {
          const at = carrying(walk, g, x, y, dir, pose);
          if (at) glow(at.x - left, at.y - top, 42, 0.76);
        };
        const b = walk.body;
        if (walk.field && !walk.car?.driving && !walk.seat)
          cast(walk.field.self, b.drawX, b.drawY - b.lift, b.way, b.pose);
        for (const v of walk.others) if (v.gear && !v.driving) cast(v.gear.guard, v.x, v.y, v.way, v.pose);
      }
      for (const g of walk.gates) {
        const site = this.#streets.site(g.site);
        if (site && (site.faces === "s" || site.faces === "n"))
          glow(site.gate.x * 16 - 6 - left, site.gate.y * 16 - 15 - top, 58, 1);
      }
      for (const q of this.#streets.places) {
        glow(q.post.x - left, q.post.y - top - 32, 56, 1);
        if (q.id === walk.field?.place) glow(q.x - left, q.y - top, q.radius * 1.52, 0.46);
      }
      for (const m of walk.field?.creatures ?? []) {
        if (!m.life) continue;
        const radius = specimens[m.beast].glow;
        if (radius) glow(m.x - left, m.y - top - 18, radius, 0.66);
        if (m.tell) {
          const d = m.tell;
          glow(d.x - left, d.y - top, d.radius + 32, 0.65);
          if (d.shape === "lane") glow(d.from.x - left, d.from.y - top - 8, 48, 0.72);
        }
      }
    }
    if (walk && !walk.map) for (const { x, y } of this.#people) glow(x - left, y - top - 14, 17, 0.22);
    for (const { x, y, art } of this.#streets.actions.fixtures)
      if (art.light) glow(x - left + art.light.x, y - top + art.light.y, art.light.radius, 0.8);
    for (const seller of this.#streets.actions.traders)
      if (seller.light) glow(seller.light.x - left, seller.light.y - top, seller.light.radius, 1);
    glow(REDWOOD.x * 16 - left, (REDWOOD.y - 11) * 16 - top - 20, 62, 0.93);
    for (const [dx, dy] of lamps) lanternAt(WEST_GATE.x * 16 - left + dx, WEST_GATE.y * 16 - top + dy);
  }
  #scene(p: Surface, win: Window, walk: Walk | null, t: number) {
    const now = (walk?.clock?.() ?? t) * 1000;
    const put = project(p, win);
    const person = (
      name: string,
      x: number,
      y: number,
      dir: Dir,
      pose: number,
      wear?: Hat | null,
      opacity = 1,
      visitor?: Body,
      dressed?: Dressed,
    ) => {
      const own = name === "traveller";
      const gear = own ? walk?.book.outfit : dressed?.outfit;
      const guard = own ? walk?.field?.self : dressed?.guard;
      const act = gear ? poseAt(dir, pose, gear, guard, now) : undefined;
      const skin = visitor || (own && this.#mine()) || this.face(name);
      const frame = posed(skin, dir, act?.pose ?? pose);
      if (!frame) return;
      const px = x + (act?.dx ?? 0),
        py = y + (act?.dy ?? 0) - (act?.lift ?? 0);
      put(this.#keep("shade", shadow), px, y + (act?.dy ?? 0), opacity);
      const person = { c: frame, ax: FOOT_X, ay: FOOT_Y };
      if (act && guard?.motion?.kind === "roll" && now - guard.motion.at < 180) {
        const { dx, dy } = guard.motion;
        put(person, px - 0.18 * dx, py - 0.18 * dy, 0.23);
      }
      put(person, px, py, opacity);
      const coat = gear && clothing(gear, dir, act?.pose ?? pose);
      if (coat) put(coat, px, py, opacity);
      if (wear) put(headwear(wear), px, py - hatHeight(dir, act?.pose ?? pose), opacity);
      if (guard?.hit && now - guard.hit.at < 115) put(flash(person), px, py, 0.68);
      if (gear && act && guard && walk && !walk.room) {
        const glass = carrying(walk, guard, x, y, dir, pose);
        if (glass && !walk.map) put(this.#keep("hand-lamp", handLamp), glass.x, glass.y, opacity);
        hand(put, p, win, now, x, y, gear, guard, act, !glass && pose !== POSE.sit, own);
      }
    };
    const visitor = (a: Visitor, opacity = 1) => {
      const skin = SKINS.of(a.player, a.seed) ?? SKINS.plain();
      if (skin) person("", a.x, a.y, a.way, a.pose, a.hat, opacity, skin, a.gear);
    };
    return { put, person, visitor };
  }
  draw(
    p: Surface,
    win: Window,
    t: number,
    walk: Walk | null,
    parked?: Parking | null,
    traffic: readonly StreetSprite[] = [],
  ): void {
    const { left, top, w, h, k } = win,
      right = left + w / k,
      bottom = top + h / k;
    const far = k < PEOPLE_FROM;
    const close = k >= LABELS_BELOW;
    const street = k >= 0.5;
    const actors: Item[] = [];
    const { put, person, visitor } = this.#scene(p, win, walk, t);
    const seen = (x: number, y: number, r: number) => x > left - r && x < right + r && y > top - r && y < bottom + r;
    const body = walk?.body;
    const vehicle = (x: number, y: number, car: Parking | Wheels, driver?: Body | null, wear?: Hat | null) => {
      if (!seen(x, y, 44)) return;
      const speed = "speed" in car ? car.speed : 0;
      const heading = bearing(car.angle);
      const key = car.model + "/" + car.paint + heading;
      const bodywork = patterns[car.model].vehicle.body;
      const bump = Math.abs(speed) > 32 ? Math.round(Math.sin(t * 37) * 0.66) : 0;
      put(
        this.#keep("chassis/" + car.model, () => {
          const { c, g } = makeCanvas(54, 32);
          const [wide, deep] = bodywork.shadow;
          ell(g, 27, 17, wide, deep, "#1b0e2540");
          ell(g, 27, 17, Math.round(wide * 0.77), Math.round(deep * 0.81), "#1b0e255e");
          return { c, ax: 27, ay: 16 };
        }),
        x,
        y,
      );
      if (Math.abs(speed) > 100 && close) {
        const c = Math.cos(car.angle),
          s = Math.sin(car.angle);
        for (let i = 0; i < 6; i++) {
          const a = (t * 4 + i / 6) % 1;
          const across = (i % 2 === 0 ? -1 : 1) * (bodywork.tracks + 4 * a);
          const along = (12 + a * 22) * Math.sign(speed);
          const size = 1 + Math.floor(a * 4);
          p.rect(
            Math.round((x - left - along * c - across * s) * k),
            Math.round((y - top - along * s + across * c * 0.62 - 6 * a) * k),
            size * k,
            size * k,
            PAPER[0],
            0.33 * (1 - a),
          );
        }
      }
      actors.push({
        y: y + 8,
        draw: () => {
          let pieces = this.#cars.get(key);
          if (!pieces) {
            pieces = axles(car.model, car.paint, heading);
            this.#cars.set(key, pieces);
          }
          put(pieces.rear, x, y + bump);
          if (driver) {
            const frame = posed(driver, facing(car.angle), POSE.sit);
            if (frame) put({ c: frame, ax: FOOT_X, ay: FOOT_Y }, x, y - bodywork.seatHeight + bump);
            if (wear) put(headwear(wear), x, y - bodywork.seatHeight - 17 + bump);
          }
          put(pieces.front, x, y + bump);
        },
      });
    };
    const object = (key: string, make: () => Sprite, x: number, y: number) => {
      if (!seen(x, y, 90)) return;
      actors.push({
        y,
        draw: () =>
          put(
            this.#keep(key, make),
            x,
            y,
            body && body.y < y && body.y > y - 55 && Math.abs(body.x - x) < 23 ? 0.44 : 1,
          ),
      });
    };
    for (const { x, y, art, marker } of traffic) {
      const covered =
        body &&
        !marker &&
        body.drawY < y &&
        body.drawY > y - art.ay - 2 &&
        body.drawX > x - art.ax - 5 &&
        body.drawX < x + art.c.width - art.ax + 5;
      actors.push({ y: marker ? Infinity : y, draw: () => put(art, x, y, covered ? 0.36 : 1, marker) });
    }
    const light = close ? walk?.reveal : null;
    if (!light && k >= 0.25)
      for (const { x, y, art } of this.#streets.actions.fixtures) {
        if (!seen(x, y, Math.max(art.w, art.h))) continue;
        const pic = this.#keep("fixture/" + art.key, () => {
          const { c, g } = makeCanvas(art.w, art.h);
          const ax = art.w >> 1,
            ay = art.h - 3;
          g.translate(ax, ay);
          art.paint(brush(g));
          return { c, ax, ay };
        });
        actors.push({ y, draw: () => put(pic, x, y) });
      }
    const roadside = (x: number, y: number, stage = this.#streets.stage) =>
      object("post/" + stage, () => streetLamp(stage), x, y);
    for (const l of this.#nearby(left, top, right, bottom)) {
      const y = (l.y + l.h) * 16,
        x = (l.x + l.w / 2) * 16;
      if (
        x + 8 * l.w + 20 < left ||
        x - 8 * l.w - 20 > right ||
        y + 24 < top ||
        y - 220 > bottom ||
        !this.#streets.active(l)
      )
        continue;
      if (far) {
        if (k < 0.06) {
          const leftEdge = Math.round((x - l.w * 8 - left) * k);
          const base = Math.round((y - top) * k);
          const width = Math.max(1, Math.round(l.w * 16 * k)),
            height = Math.max(1, Math.round((l.h * 16 + 8) * k));
          const ramp = roofOf(l);
          p.rect(leftEdge, base - height, width, height, ramp[2]);
          if (width > 1) p.rect(leftEdge, base - height, width, 1, ramp[3]);
          if (height > 2) p.rect(leftEdge, base - 1, width - 1, 1, WOOD[4]);
          continue;
        }
        put(this.#house(l, true), x, y, 1, 8);
        continue;
      }
      const near =
        body &&
        Math.abs(x - body.x) < 8 * l.w + 8 &&
        body.y < y - l.h * 16 &&
        body.y > y - this.#house(l, false).ay - 8;
      const facade = () => {
        put(this.#house(l, false), x, y, near ? 0.34 : 1);
        if (!close || !shop(l) || light === l) return;
        const age = ageOf(l, this.#streets.age(l.town));
        const approaching = (u: number, v: number) =>
          v < y - 2 ? 0 : Math.min(7, Math.max(0, Math.round((31 - Math.hypot((u - x) * 1.5, v - y)) * 0.45)));
        let opened = body && !walk.car?.driving ? approaching(body.x, body.y) : 0;
        for (const who of this.#people) opened = Math.max(opened, approaching(who.x, who.y));
        if (opened) put(this.#opening(opened, age), x, y);
        if (age || !frontOf(l.use).flue || lessMotion()) return;
        const { peak, chimney } = elevation(l);
        for (let i = 0; i < 4; i++) {
          const a = (t * 0.28 + i / 4) % 1;
          const size = 0.32 + 0.68 * a;
          const dx = Math.round(18 * a * a + 3 * a * Math.sin(t + i));
          const form = i % 2;
          put(
            this.#keep("wisp/" + form, () => wisp(form)),
            x - 8 * l.w + chimney + 4 + dx,
            y - peak - 11 - Math.floor(a * 32),
            0.34 * (1 - a),
            size,
          );
        }
      };
      if (l !== light) put(this.#shade(l), x + 3, y - 1);
      if (street) put(this.#verge(l), x, y);
      if (l !== light) actors.push({ y, draw: facade });
      if (!street) continue;
      if (shop(l)) {
        if (frontOf(l.use).crates) {
          const side = displayAt(l) > 8 * l.w ? -1 : 1;
          object("crates", crates, x + side * (8 * l.w - 14), y + 5);
        }
        if (!frontOf(l.use).tree) roadside(x - 8 * l.w + 6, y + 14, this.#streets.age(l.town));
      }
    }
    const a = WEST_GATE.x * 16,
      b = WEST_GATE.y * 16;
    if (street && seen(a + 410, b, 790)) {
      for (const [i, [dx, dy, size]] of trees.entries()) {
        if (seen(a + dx, b + dy, 64))
          put(
            this.#keep("bed/" + (i % 5), () => bed(i % 5)),
            a + dx,
            b + dy,
          );
        object("tree" + i, () => streetTree(i, size), a + dx, b + dy);
        object("bush" + (i % 4), () => bush(17 + (i % 4) * 3, 11 + (i % 4), 385 + (i % 4)), a + dx - 12, b + dy + 4);
        object("fern" + (i % 3), () => fern(10 + (i % 3) * 2, 53 + (i % 3)), a + dx + 14, b + dy + 6);
      }
      for (const [dx, dy] of lamps) roadside(a + dx, b + dy);
      for (const [dx, dy] of benches) object("bench", bench, a + dx, b + dy);
      if (seen(a, b, 144)) put(this.#keep("flagstones", flagstones), a + water[0], b + water[1]);
      object("well", well, a + water[0], b + water[1]);
      object("sign", sign, a + board[0], b + board[1]);
    }
    this.#people.length = 0;
    if (street && !light) {
      const time = walk?.clock?.() ?? t;
      for (const trader of this.#streets.actions.traders) {
        const {
          who,
          at: { x, y },
        } = trader;
        if (!seen(x, y, 36)) continue;
        const face =
          body && Math.abs(body.y - y) < 44 && Math.abs(body.x - x) < 54
            ? Math.abs(body.x - x) < 14
              ? 0
              : body.x < x
                ? 1
                : 2
            : 0;
        const pose = (time + who.charCodeAt(0) * 0.3) % 4.3 < 0.14 ? POSE.blink : POSE.stand;
        const hide = trader.counter;
        if (!hide) {
          actors.push({ y, draw: () => person(who, x, y, face, pose) });
          continue;
        }
        actors.push({
          y,
          draw: () => {
            const sprite = this.#keep("counter/" + who + "/" + face + "/" + pose + "/" + hide, () => {
              const frame = posed(this.face(who), face, pose);
              const { c, g } = makeCanvas(FOOT_X * 2 + 2, FOOT_Y - hide);
              if (frame) g.drawImage(frame, 0, 0);
              return { c, ax: FOOT_X, ay: FOOT_Y };
            });
            put(sprite, x, y);
          },
        });
      }
      for (const { home, resident } of this.#streets.residents.values()) {
        if (
          !this.#streets.active(home) ||
          !seen((home.x + home.w / 2) * 16, (home.y + home.h) * 16, resident.steps.length * 16 + 32)
        )
          continue;
        const { x, y, dir, pose, loaded, opacity } = resident.pose(time, this.#streets.pauses.by.get(resident.id));
        if (!opacity || !seen(x, y, 32)) continue;
        if (walk && opacity >= 0.6) this.#people.push({ resident, x, y });
        const look =
          body && walk?.caller?.resident === resident && Math.abs(body.x - x) > 10 ? (body.x > x ? 2 : 1) : dir;
        actors.push({
          y,
          draw: () => {
            person(resident.who, x, y, look, pose, undefined, opacity);
            if (close && loaded) {
              const height = pose === POSE.stepA || pose === POSE.stepB ? 6 : 5;
              put(
                this.#parcel(resident.who),
                x + (look === 1 ? -6 : look === 2 ? 6 : look === 3 ? -5 : 4),
                y - height,
                opacity,
              );
            }
          },
        });
      }
    }
    if ((!walk || walk.connecting) && parked && !far) vehicle(parked.x, parked.y, parked);
    if (walk && !light && !far) {
      const now = (walk.clock?.() ?? t) * 1000;
      for (const place of this.#streets.places) {
        if (!seen(place.x, place.y, place.radius * 1.16 + 72)) continue;
        put(this.#den(place), place.x, place.y);
        object("trail/" + place.id, () => trailSign(place), place.post.x, place.post.y);
        const count = Math.ceil((Math.PI * 2 * place.radius) / (place.danger ? 54 : 88));
        for (let i = 0; i < count; i++) {
          const a = (i * Math.PI * 2) / count,
            r = rim(place, a);
          const x = place.x + Math.round(r * Math.cos(a)),
            y = place.y + Math.round(r * Math.sin(a));
          const f = (Math.floor(t * 8) + i * 3) % 10;
          object("flag/" + place.danger + f, () => flag(place.danger, f), x, y);
        }
      }
      for (const round of walk.field?.shots ?? [])
        if (seen(round.x, round.y, 64)) {
          actors.push({ y: round.y + 12, draw: () => drawShot(round, p, win, now) });
        }
      for (const m of walk.field?.creatures ?? []) {
        if (!seen(m.x, m.y, 200)) continue;
        if (m.tell) paintTell(m, p, win, put, now);
        actors.push({ y: m.y, draw: () => drawCreature(m, p, win, put, now, this.#keep("beast-shadow", beastShadow)) });
      }
    }
    if (walk?.others.length) SKINS.frame();
    if (body && walk && !light && !far) {
      for (const other of walk.others) {
        if (!seen(other.x, other.y, 44)) continue;
        if (other.driving)
          vehicle(other.x, other.y, other.driving, SKINS.of(other.player, other.seed) ?? SKINS.plain(), other.hat);
        else
          actors.push({
            y: other.y,
            draw: () => {
              visitor(other);
              const ask = walk.field?.challenge;
              if (!ask || ask.tag !== other.gear?.guard.tag || ask.kind === "spar") return;
              put(
                this.#keep("challenger", () =>
                  icon((g) => {
                    for (let i = 0; i < 5; i++) {
                      R(g, 10 + i, 12 + i, 12 - i * 2, 3, INK);
                      R(g, 11 + i, 12 + i, 10 - i * 2, 1, GOLD[2]);
                    }
                  }),
                ),
                other.x,
                other.y - 35 + Math.round(1.5 * Math.sin(t * 5)),
              );
            },
          });
      }
      for (const car of walk.parked) vehicle(car.x, car.y, car);
      if (walk.car && !walk.car.driving) vehicle(walk.car.x, walk.car.y, walk.car);
      const goal = walk.car?.driving ? walk.drive.goal : body.goingTo;
      if (goal)
        put(
          this.#keep("goal", () =>
            icon((g) => {
              for (let i = 0; i < 14; i++) {
                const angle = (i / 7) * Math.PI;
                R(g, Math.round(16 + Math.cos(angle) * 9), Math.round(16 + Math.sin(angle) * 5), 2, 1, GOLD[2]);
              }
            }),
          ),
          goal.x,
          goal.y,
        );
      const seat = walk.seat;
      if (close && !walk.map) this.feet?.draw(p, win);
      if (walk.car?.driving)
        vehicle(body.drawX, body.drawY, walk.car, this.#mine() ?? this.face("traveller"), walk.visit.hat);
      else
        actors.push({
          y: walk.room ? Infinity : seat ? seat.y + 1 : body.drawY,
          draw: () =>
            person(
              "traveller",
              seat?.x ?? body.drawX,
              seat?.y ?? body.drawY - body.lift,
              body.way,
              seat ? POSE.sit : body.pose,
              walk.visit.hat,
            ),
        });
    }
    for (const actor of actors.toSorted((one, other) => one.y - other.y)) actor.draw();
  }

  /** Room walls, the people indoors and their lights share one exposure, independent of the street's dusk. */
  over(p: Surface, win: Window, t: number, walk: Walk): void {
    const { put, person, visitor } = this.#scene(p, win, walk, t);
    const { body } = walk;
    const light = walk.reveal;
    const prize = walk.field?.notice;
    if (!light && win.k >= LABELS_BELOW && prize && (prize.kind === "find" || prize.kind === "rank")) {
      const m = walk.field?.creatures.find((m) => m.back === prize.at + fighting.return);
      if (m) catchSample(m, put, p, win, (walk.clock?.() ?? t) * 1000, body.drawX, body.drawY, prize.kind === "rank");
    }
    if (win.k < LABELS_BELOW) {
      const dpi = win.dpr ?? 1;
      const pixel = Math.max(1, Math.round(dpi));
      const dot = win.k < PEOPLE_FROM;
      const xHere = walk.seat?.x ?? body.drawX;
      const yHere = walk.seat?.y ?? body.drawY - body.lift;
      const above = dot ? 0 : (walk.car?.driving ? 32 : FOOT_Y) * win.k + 8 * pixel;
      if (dot) {
        const pin = this.#keep("pin", () =>
          icon((g) => {
            ell(g, 16, 16, 7, 7, INK);
            ell(g, 16, 16, 5, 5, CREAM);
            ell(g, 16, 16, 3, 3, SKY[4]);
          }),
        );
        put(pin, xHere, yHere, 1, pixel / win.k);
      } else put(this.#keep("pointer", pointer), xHere, yHere - above / win.k, 1, pixel / win.k);
      return;
    }
    if (!light) return;
    const openness = ease(walk.open);
    const me = () => person("traveller", body.drawX, body.drawY - body.lift, body.way, body.pose, walk.visit.hat);
    {
      const d = threshold(light);
      const f = walk.floor;
      const landing = ease(walk.landing);
      const supper = !!PLACES[light.use].services?.includes("supper") && walk.visit.supper;
      const drawRoom = (floor: number, fade: number, slide: number) => {
        if (fade <= 0) return;
        const stage = this.#streets.age(light.town);
        const age = ageOf(light, stage);
        const key = `${light.use}/${age}/${stage}/${floor}/${supper}`;
        let scene = this.#rooms.get(key);
        if (!scene) {
          scene = room(light, floor, supper, age, stage);
          this.#rooms.set(key, scene);
        }
        const y = d.y + Math.round(slide);
        put(scene.base, d.x, y, fade * openness);
        const host = hostAt(light, floor);
        const here: Item[] = [
          {
            y: host.y,
            draw: () =>
              person(
                light.use + floor,
                host.x,
                host.y + Math.round(slide),
                0,
                Math.floor(t * 2) % 7 === 0 ? 1 : 0,
                null,
                openness * fade,
              ),
          },
        ];
        if (floor === f && walk.room) {
          for (const other of walk.others) here.push({ y: other.y, draw: () => visitor(other, openness) });
          here.push({ y: body.drawY, draw: me });
          here.sort((a, b) => a.y - b.y);
        }
        let next = 0;
        const clock = lessMotion() ? 0 : t;
        for (const { feet, frames, hz } of scene.layers) {
          const at = light.y * 16 + feet;
          while ((here[next]?.y ?? Infinity) < at) here[next++]?.draw();
          const frame = frames[Math.floor(clock * hz) % frames.length];
          if (frame) put(frame, d.x, y, fade * openness);
        }
        while (next < here.length) here[next++]?.draw();
      };
      if (openness < 1) {
        const base = d.y - Math.round(openness * 24);
        put(this.#house(light, false), d.x, base, 1 - openness);
        put(this.#opening(7, ageOf(light, this.#streets.age(light.town))), d.x, base, 1 - openness);
      }
      const offset = walk.fromFloor < f ? 1 : -1;
      p.rect(0, 0, win.w, win.h, INK, 0.52 * openness);
      drawRoom(walk.fromFloor, 1 - landing, landing * offset * 20);
      drawRoom(f, landing, (landing - 1) * offset * 20);
      if (!walk.room || !landing) me();
    }
  }
}
