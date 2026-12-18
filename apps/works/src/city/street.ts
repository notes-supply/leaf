import { POSE } from "@sequoia-leaf/core/poses.ts";
import { facing, type Parking, type Wheels } from "@sequoia-leaf/country/city/buggy.ts";
import type { Dressed, Guard } from "@sequoia-leaf/country/city/combat.ts";
import { type Errand, errands, neighbours } from "@sequoia-leaf/country/city/errands.ts";
import { benches, board, lamps, trees, well as water } from "@sequoia-leaf/country/city/green.ts";
import { type Hat, hostName, passer } from "@sequoia-leaf/country/city/neighbours.ts";
import { enterClearing, near, rim } from "@sequoia-leaf/country/city/range.ts";
import type { Visitor } from "@sequoia-leaf/country/city/report.ts";
import { hostAt, type Streets, threshold, type Walk } from "@sequoia-leaf/country/city/walk.ts";
import { dressed as wearing, fighting, isPiece, type Outfit, specimens } from "@sequoia-leaf/factory/field.ts";
import { CREAM, GOLD, GREEN, INK, PAPER, SKY } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { bake, type Body, type Dir, FOOT_X, FOOT_Y, lookFor, paintSkin, posed } from "@sequoia-leaf/kit/skin.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type Building, REDWOOD, shop, WEST_GATE } from "@sequoia-leaf/world/city";

import { bench, crates, lamp, sign, well } from "../art/country/sprites.ts";
import { lantern } from "../art/machines.ts";
import { bush, fern } from "../art/nature.ts";
import { type Sprite } from "../art/pal.ts";
import { birch, giant, tree } from "../art/woods.ts";
import { SKINS } from "../figure/skins.ts";
import { beastShadow, catchSample, drawCreature, drawShot, flash, hand, paintTell, poseAt } from "./action.ts";
import { ageOf, laterFront } from "./ages.ts";
import { type Axles, axles, bearing } from "./buggy.ts";
import { litter, marker, trailSign } from "./clearing.ts";
import { clothing, hatHeight, headwear, weapon } from "./equipment.ts";
import type { Footsteps } from "./footsteps.ts";
import { front } from "./front.ts";
import { garageFront } from "./garage.ts";
import { room } from "./rooms.ts";
import { bed, flagstones, verge } from "./verge.ts";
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
interface Item {
  readonly y: number;
  readonly draw: () => void;
}

// Labels appear while the street and the people on it are still visible.
const LABELS_BELOW = 0.64;
const PEOPLE_FROM = 0.24;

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
// An apron, cap or work shirt identifies the person on both sides of the counter.
const outfits: Record<string, [string, string, "apron" | "scarf" | "belt" | "buttons"]> = {
  Winnie: ["#416661", GOLD[1], "belt"],
  Sid: ["#965240", PAPER[2], "apron"],
  Pearl: [GREEN[2], PAPER[1], "apron"],
  May: ["#634467", GOLD[1], "buttons"],
  Ada: ["#3a5263", "#c57642", "scarf"],
  Otis: ["#60443a", GOLD[1], "belt"],
  Marley: ["#455778", PAPER[2], "apron"],
  Rowan: ["#7f4036", "#cc8949", "belt"],
  Ira: ["#62653e", GOLD[1], "scarf"],
  Alba: ["#79384c", PAPER[2], "apron"],
};
function customer(id: string): Body {
  const look = lookFor(id);
  const kit = outfits[id];
  if (kit) {
    [look.top, look.trim, look.detail] = kit;
    look.style = id === "Winnie" || id === "Sid" || id === "Marley" || id === "Ada" ? "cap" : "short";
    look.sleeves = "short";
    look.hair = id === "Pearl" || id === "Ira" ? WOOD[3] : WOOD[1];
    look.light = WOOD[4];
    if (id === "May") look.glasses = true;
  } else if (neighbours.some((n) => n === id)) {
    look.detail = id === "porter" || id === "weaver" ? "scarf" : id === "cook" || id === "baker" ? "apron" : "belt";
    look.sleeves = "short";
    look.trim = look.detail === "apron" ? PAPER[1] : GOLD[1];
  }
  if (id === "inn1")
    Object.assign(look, { style: "cap", top: "#455778", detail: "apron", trim: "#b67648", hair: WOOD[2] });
  if (id === "garden0")
    Object.assign(look, { style: "long", top: GREEN[2], detail: "apron", trim: PAPER[1], hair: WOOD[1] });
  if (id === "inn0")
    Object.assign(look, { style: "long", top: "#88403d", detail: "apron", trim: PAPER[1], hair: WOOD[2] });
  return bake(paintSkin(look));
}
const ease = (t: number) => t * t * (3 - 2 * t);
/** The map and the street use the same lots. Roofs at map scale cost a tiny shared picture each.
 * The player, pedestrians, street furniture and fronts are sorted together at walking height. */
export class CityPaint {
  feet: Footsteps | null = null;
  readonly #sprites = new Map<string, Sprite>();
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
  /** The person in a conversation has the same face and work clothes as on the street. */
  portrait(walk: Walk, who: string): HTMLCanvasElement | undefined {
    const id =
      walk.room && hostName(walk.room.use, walk.floor) === who
        ? walk.room.use + walk.floor
        : (this.#streets.traders.find((a) => a.who === who)?.who ?? neighbours.find((n) => passer(n) === who));
    if (!id) return;
    const frame = posed(this.face(id), 0, POSE.stand);
    if (!frame) return;
    const { c, g } = makeCanvas(12, 14);
    g.drawImage(frame, 0, -1);
    return c;
  }
  #house(l: Building, far: boolean, stage = this.#streets.stage): Sprite {
    const age = far ? 0 : ageOf(l, stage);
    const books = far ? this.#distant : this.#nearest[age];
    const old = books?.get(l);
    if (old) return old;
    const id = `${far ? "mini" : "front" + age}/${l.use}/${l.w}/${l.floors}/${l.use === "cottage" ? l.look % 6 : roofOf(l)[2]}`;
    const sprite = this.#keep(id, () =>
      far ? small(l) : l.use === "garage" ? garageFront(age) : age ? laterFront(l, age) : front(l),
    );
    books?.set(l, sprite);
    return sprite;
  }
  *prepare(): Generator<void> {
    for (const l of this.#streets.shops) {
      this.#house(l, false);
      yield;
    }
    for (const id of ["traveller", ...neighbours, "inn0"]) {
      this.face(id);
      yield;
    }
    for (const trader of this.#streets.traders) {
      this.face(trader.who);
      yield;
    }
    yield* errands(this.#streets);
    for (const l of this.#streets.lots) {
      this.#house(l, true);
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
  hint(walk: Walk, x: number, y: number): string {
    return this.#hit(walk, x, y)?.label ?? "";
  }
  tap(walk: Walk, x: number, y: number): void {
    const target = this.#hit(walk, x, y);
    if (!target) return walk.input({ kind: "tap", x, y });
    if ("resident" in target) return walk.input({ kind: "hail", index: target.resident.id });
    if (target.action === "hunt") {
      const m = target.m;
      if (walk.field?.place === m.id) return walk.input({ kind: "strike", x: 0, y: 0 });
      const den = walk.streets.places[m.id];
      if (den) return walk.input({ kind: "tap", ...enterClearing(den, walk.body) });
      return;
    }
    if (target.action === "bout") {
      const dx = target.rival.x - walk.body.x,
        dy = target.rival.y - walk.body.y;
      const d = Math.hypot(dx, dy) || 1;
      return walk.input({ kind: "strike", x: dx / d, y: dy / d });
    }
    if (target.action === "enter") {
      const door = threshold(target.lot);
      return walk.input({ kind: "tap", x: door.x, y: door.y - 8 });
    }
    walk.input({ kind: "tap", x, y });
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
    for (const l of this.#nearby(left, top, left + w, top + h)) {
      if (l.stage > this.#streets.stage) continue;
      const x = (l.x + l.w / 2) * 16 - left,
        y = (l.y + l.h) * 16 - top;
      if (l.use === "garage") {
        glow(x - 14, y - 36, 36, 0.86);
        glow(x + 42, y - 36, 36, 0.86);
        glow(x + 12, y - 11, 28, 0.53);
      } else if (shop(l)) {
        glow(x - 19, y - 20, 35, 0.74);
        glow(x + 19, y - 20, 35, 0.74);
        if (l.use !== "inn") glow(x - 8 * l.w + 6, y - 5, 44, 0.9);
      } else if (l.use === "cottage") {
        glow(x + (l.look % 6 === 1 ? -11 : 11), y - 14, 22, 0.63);
      } else glow(x, y - 20, 42, 0.42);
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
    for (const hand of this.#streets.traders)
      if (hand.action === "stall") glow(hand.x - left - 24, hand.y - top - 30, 55, 1);
    glow(REDWOOD.x * 16 - left, (REDWOOD.y - 11) * 16 - top - 20, 62, 0.93);
    for (const [dx, dy] of lamps) glow(WEST_GATE.x * 16 - left + dx, WEST_GATE.y * 16 - top + dy - 18, 49, 0.96);
  }
  #scene(p: Surface, win: Window, walk: Walk | null, t: number) {
    const now = (walk?.clock?.() ?? t) * 1000;
    const { left, top, k } = win;
    const put = (s: Sprite, x: number, y: number, a = 1, scale = 1) => {
      const u = Math.round((x - left - s.ax * scale) * k),
        v = Math.round((y - top - s.ay * scale) * k);
      p.stretch(s.c, u, v, s.c.width * k * scale, s.c.height * k * scale, a);
    };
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
  draw(p: Surface, win: Window, t: number, walk: Walk | null): void {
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
      const key = car.paint + heading;
      const bump = Math.abs(speed) > 32 ? Math.round(Math.sin(t * 37) * 0.66) : 0;
      put(
        this.#keep("chassis", () => {
          const { c, g } = makeCanvas(54, 32);
          ell(g, 27, 17, 21, 11, "#1b0e2540");
          ell(g, 27, 17, 16, 9, "#1b0e255e");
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
          const across = (i % 2 === 0 ? -1 : 1) * (9 + 4 * a);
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
            pieces = axles(car.paint, heading);
            this.#cars.set(key, pieces);
          }
          put(pieces.rear, x, y + bump);
          if (driver) {
            const frame = posed(driver, facing(car.angle), POSE.sit);
            if (frame) put({ c: frame, ax: FOOT_X, ay: FOOT_Y }, x, y - 6 + bump);
            if (wear) put(headwear(wear), x, y - 23 + bump);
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
    const light = close ? walk?.reveal : null;
    for (const l of this.#nearby(left, top, right, bottom)) {
      const y = (l.y + l.h) * 16,
        x = (l.x + l.w / 2) * 16;
      if (
        x + 8 * l.w + 20 < left ||
        x - 8 * l.w - 20 > right ||
        y + 24 < top ||
        y - 220 > bottom ||
        l.stage > this.#streets.stage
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
        // A patch of light appears in the doorway as the walker approaches.
        if (body && Math.abs(body.x - x) < 24 && Math.abs(body.y - y) < 31) {
          p.rect(Math.round((x - 11 - left) * k), Math.round((y - 25 - top) * k), 22 * k, 25 * k, WOOD[0]);
          p.rect(Math.round((x - 10 - left) * k), Math.round((y - 5 - top) * k), 20 * k, 5 * k, GOLD[0]);
        }
        if (ageOf(l, this.#streets.stage) > 0 || (l.use !== "inn" && l.use !== "kitchen" && l.use !== "bakery")) return;
        const chimney = x - 8 * l.w + Math.floor(l.w * 16 * (l.use === "inn" ? 0.14 : 0.18)) + 4;
        for (let i = 0; i < 4; i++) {
          const a = (t * 0.32 + i / 4) % 1;
          const size = 2 + Math.floor(a * 7);
          p.rect(
            Math.round((chimney - left + 14 * a + 3 * Math.sin(t + i)) * k),
            Math.round((y - top - 106 - (l.floors - 2) * 16 - 30 * a) * k),
            size * k,
            size * k,
            PAPER[1],
            0.26 * (1 - a),
          );
        }
      };
      if (l !== light)
        put(
          this.#keep("shade" + l.w, () => {
            const { c, g } = makeCanvas(l.w * 16 + 20, 29);
            ell(g, 8 * l.w + 10, 14, 8 * l.w + 9, 13, "#160d2836");
            ell(g, 8 * l.w + 8, 13, 8 * l.w, 10, "#160d2840");
            return { c, ax: 8 * l.w + 10, ay: 12 };
          }),
          x + 3,
          y - 1,
        );
      if (street)
        put(
          this.#keep("verge/" + (shop(l) ? l.use : l.w) + "/" + (l.look % 4), () => verge(l)),
          x,
          y,
        );
      if (l !== light) actors.push({ y, draw: facade });
      if (!street) continue;
      if (shop(l)) {
        if (l.use === "inn" || l.use === "bakery") object("crates", crates, x + 8 * l.w - 9, y + 6);
        if (l.use !== "inn") object("lamp", lamp, x - 8 * l.w + 6, y + 14);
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
        object(
          "tree" + i,
          () => (i % 4 === 0 ? giant(size + 6, 319 + i) : i % 4 === 1 ? birch(size + 4, 319 + i) : tree(size, 319 + i)),
          a + dx,
          b + dy,
        );
        object("bush" + (i % 4), () => bush(17 + (i % 4) * 3, 11 + (i % 4), 385 + (i % 4)), a + dx - 12, b + dy + 4);
        object("fern" + (i % 3), () => fern(10 + (i % 3) * 2, 53 + (i % 3)), a + dx + 14, b + dy + 6);
      }
      for (const [dx, dy] of lamps) object("lamp", lamp, a + dx, b + dy);
      for (const [dx, dy] of benches) object("bench", bench, a + dx, b + dy);
      if (seen(a, b, 144)) put(this.#keep("flagstones", flagstones), a + water[0], b + water[1]);
      object("well", well, a + water[0], b + water[1]);
      object("sign", sign, a + board[0], b + board[1]);
    }
    this.#people.length = 0;
    if (street && !light) {
      const time = walk?.clock?.() ?? t;
      for (const trader of this.#streets.traders) {
        const { who, y } = trader;
        const x =
          trader.x +
          (trader.action === "garage"
            ? -23
            : trader.action === "work"
              ? trader.stop.side * 20
              : trader.seller.place === "garden"
                ? -16
                : 16);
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
        actors.push({ y: y + 3, draw: () => person(who, x, y + 3, face, pose) });
      }
      for (const { home, resident } of this.#streets.residents.values()) {
        if (
          home.stage > this.#streets.stage ||
          !seen((home.x + home.w / 2) * 16, (home.y + home.h) * 16, resident.steps.length * 16 + 32)
        )
          continue;
        const { x, y, dir, pose } = resident.pose(time, this.#streets.pauses.by.get(resident.id));
        if (!seen(x, y, 32)) continue;
        if (walk) this.#people.push({ resident, x, y });
        actors.push({ y, draw: () => person(resident.who, x, y, dir, pose) });
      }
    }
    if (walk && !light && !far) {
      const now = (walk.clock?.() ?? t) * 1000;
      for (const place of this.#streets.places) {
        if (!seen(place.x, place.y, place.radius * 1.16 + 72)) continue;
        put(
          this.#keep("den/" + place.id, () => litter(place)),
          place.x,
          place.y,
        );
        object("trail/" + place.id, () => trailSign(place), place.post.x, place.post.y);
        const count = Math.ceil((Math.PI * 2 * place.radius) / (place.danger ? 54 : 88));
        for (let i = 0; i < count; i++) {
          const a = (i * Math.PI * 2) / count,
            r = rim(place, a);
          const x = place.x + Math.round(r * Math.cos(a)),
            y = place.y + Math.round(r * Math.sin(a));
          const f = (Math.floor(t * 8) + i * 3) % 10;
          object("flag/" + place.danger + f, () => marker(place.danger, f), x, y);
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
    {
      const d = threshold(light);
      const f = walk.floor;
      const landing = ease(walk.landing);
      const supper = light.use === "kitchen" && walk.visit.supper;
      const drawRoom = (floor: number, fade: number, slide: number) => {
        if (fade <= 0) return;
        const age = ageOf(light, this.#streets.stage);
        const s = this.#keep(`${light.use}/${age}/${floor}/${supper}`, () => room(light, floor, supper, age));
        put(s, d.x, d.y + Math.round(slide), fade * openness);
        const host = hostAt(light, floor);
        person(
          light.use + floor,
          host.x,
          host.y + Math.round(slide),
          0,
          Math.floor(t * 2) % 7 === 0 ? 1 : 0,
          null,
          openness * fade,
        );
      };
      if (openness < 1) put(this.#house(light, false), d.x, d.y - Math.round(openness * 24), 1 - openness);
      const offset = walk.fromFloor < f ? 1 : -1;
      p.rect(0, 0, win.w, win.h, INK, 0.52 * openness);
      drawRoom(walk.fromFloor, 1 - landing, landing * offset * 20);
      drawRoom(f, landing, (landing - 1) * offset * 20);
    }

    if (walk.room) for (const other of walk.others) if (other.y <= body.drawY) visitor(other, openness);
    person("traveller", body.drawX, body.drawY - body.lift, body.way, body.pose, walk.visit.hat);
    if (walk.room) for (const other of walk.others) if (other.y > body.drawY) visitor(other, openness);
  }
}
