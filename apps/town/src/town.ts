import { DAILY_CHEST, type Thing } from "@sequoia-leaf/core";
import { BARK, CREAM, EARTH, GOLD, GREEN, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { hush, noise, sfx, tone } from "@sequoia-leaf/kit/sound.ts";
import { clamp, dist, type Pt } from "@sequoia-leaf/kit/util.ts";
import { bannerAt, boardAt, crabAt as crabByClock, type Fought, hiding, HOME } from "@sequoia-leaf/town/clock.ts";
import { BOUNDS, FIREFLIES, hedgeY, lightOf, piece, place, pondD, STRINGS } from "@sequoia-leaf/town/map/map.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";
import { stretchOf } from "@sequoia-leaf/town/stretch.ts";

import { goSit, onScreen, sitsOn } from "./actors.ts";
import { csfx } from "./campsfx.ts";
import { pickLanterns } from "./draw-helpers.ts";
import { bit, burst, float, flutter, puff, ring, sparkle } from "./fx.ts";
import { type Actor, G, hooks, SEATS, SEED, today } from "./game.ts";
import { memo2 } from "./gpu.ts";
import { ask, doNow, ok, town } from "./leaf.ts";
import { type Light, makeProp, type Prop, propUnder } from "./props.ts";
import type { Sprite } from "./sprites.ts";
import { wire } from "./strings.ts";

export const props: Prop[] = [];
export const lights: Light[] = [];

export function add(kind: Thing, sprite: Sprite | null, x: number, y: number, o: Partial<Prop> = {}): Prop {
  const p = makeProp(kind, sprite, x, y, o);
  props.push(p);
  return p;
}
export function light(x: number, y: number, r: number, power: number, phase: number): Light {
  const l = { x, y, r, power, boost: 0, phase };
  lights.push(l);
  return l;
}

export const doorLights: { door: Light | null; table: Light | null } = { door: null, table: null };

const FIRE = piece("fire");
const WORKS = piece("works");
const PILE = piece("pile");
const POND = piece("pond");
const STUMP = piece("great-stump");

export const fire = { x: FIRE.x, y: FIRE.y - 5, boost: 0 };
const flame = lightOf("fire", "flame");
export const fireLight: Light = { x: flame.x, y: flame.y, r: flame.r, power: flame.power, boost: 0, phase: 0 };

export const belt = {
  off: 0,
  boost: 0,
  crates: [8, 30],
  next: 3,
  fly: -1,
  fresh: 2,
};

export const BANNERS: readonly (readonly [string, string])[] = [
  [SKY[4], "#9c3f73"],
  [WATER[2], WATER[1]],
  [SKY[3], SKY[2]],
  [GREEN[3], GREEN[2]],
];

export const banner = { x: piece("banner-pole").x, y: piece("banner-pole").y, flutter: 0 };

type Moments = ReturnType<typeof hooks.deeds>["moments"];
/** The guild's wars, as the banner goes by them, made again only when the moments change. */
const fought: { of: Moments | null; wars: Fought[] } = { of: null, wars: [] };
function warsOf(moments: Moments): Fought[] {
  if (fought.of !== moments) {
    fought.of = moments;
    fought.wars = moments.flatMap((m) =>
      m.kind === "war" ? [{ land: m.what || "new ground", happened: m.happened, at: m.at }] : [],
    );
  }
  return fought.wars;
}
const flownMemo = memo2((now: number, moments: Moments) => bannerAt(warsOf(moments), now));

export const flown = (now = G.now): ReturnType<typeof bannerAt> => flownMemo(now, hooks.deeds().moments);

export const tree = { x: piece("lantern-tree").x, y: piece("lantern-tree").y, shakeAt: -9 };
export const SLOTS: readonly Pt[] = [
  { x: -20, y: -37 },
  { x: -12, y: -31 },
  { x: -4, y: -27 },
  { x: 6, y: -26 },
  { x: 14, y: -29 },
  { x: 22, y: -35 },
  { x: -27, y: -45 },
];
// In milliseconds.
export const RISE = 900;
export const DRIFT = 9000;

const raised = (): ReturnType<typeof today> => today("party", HOME.hang);
const lanternsMemo = memo2((_now: number, _deeds: unknown) => {
  const { n, at } = raised();
  return pickLanterns(SLOTS, n, at);
});

export const lanterns = (): { n: number; at: Pt; hung: number }[] => lanternsMemo(G.now, hooks.deeds());

export const chest = { openUntil: 0 };

export const door = { open: 0, goal: 0 };

export const table = { x: STUMP.x, y: STUMP.y, played: false, jumpAt: -9, moved: 0, lit: 0, goal: 0 };

export interface Crab {
  n: number;
  hx: number;
  hy: number;
  x: number;
  y: number;
  aside: number;
  shyTo: number;
  shyUntil: number;
  moving: boolean;
  hop: number;
  clack: number;
  lost: boolean;
  bolt: number;
  z: number;
  perched: boolean;
}

export const crabs: Crab[] = [];
// In pixels.
const SCUTTLE = 12;
export const BOLT = 1.2;
let scared: { stretch: number; at: number } | null = null;

const QUIPS = [
  "You almost had it.",
  "It was right there.",
  "It looked you in the eye.",
  "Gone again. Classic 7.",
  "It waved. Rudely.",
  "So close.",
];

interface Glint {
  x: number;
  y: number;
  ph: number;
}
export const glints: Glint[] = [];

interface Str {
  wire: Pt[];
  bulbs: { x: number; y: number; c: number }[];
  chase: number;
}
export const BULBS = [GOLD[2], SKY[5], CREAM, SKY[4]] as const;

function strung(w: Pt[]): Str {
  const bulbs = w.filter((_, i) => i % 7 === 3).map((p, k) => ({ x: p.x, y: p.y + 1, c: k % BULBS.length }));
  return { wire: w, bulbs, chase: -9 };
}
export const strings: Str[] = STRINGS.map((s) => strung(wire(s)));

export const tipOf = (id: PlaceId): readonly [string, string] => [place(id).name, place(id).about ?? ""];

const mid = (p: Prop): Pt => ({ x: p.x, y: p.y - (p.sprite ? p.sprite.c.height * 0.55 : 5) });

export function nudge(p: Prop): void {
  p.bumpAt = G.t;
}

export function tapLeafy(p: Prop): void {
  nudge(p);
  const m = mid(p);
  flutter(m.x, m.y, 6, [GREEN[3], GREEN[4], GREEN[2]], 6, 26);
  sfx.rustle();
  if (Math.random() < 0.35)
    for (let i = 0; i < 3; i++)
      bit({
        x: m.x,
        y: m.y,
        vx: (Math.random() - 0.5) * 20,
        vy: -8 - Math.random() * 12,
        ttl: 2.5 + Math.random() * 2,
        col: GOLD[2],
        glow: true,
        flutter: 2,
      });
}

export function tapFlower(p: Prop, col: string): void {
  nudge(p);
  flutter(p.x, p.y - 5, 4, [col, col, CREAM], 3, 30);
  sfx.pluck(Math.floor(p.x / 23) % 10);
}

export function tapMushroom(p: Prop): void {
  nudge(p);
  sfx.boing();
  for (let i = 0; i < 7; i++)
    bit({
      x: p.x + (Math.random() - 0.5) * 8,
      y: p.y - 7,
      vx: (Math.random() - 0.5) * 14,
      vy: -10 - Math.random() * 18,
      drag: 1.2,
      ttl: 0.9 + Math.random() * 0.8,
      col: CREAM,
      flutter: 1.5,
    });
}

export function tapStone(p: Prop): void {
  nudge(p);
  sfx.knock();
  puff(p.x, p.y, 4, STONE[2]);
}

let knocks = 0;
export function tapTrunk(p: Prop, wx: number, wy: number): void {
  nudge(p);
  sfx.knock();
  puff(wx, wy, 3, BARK[3]);
  flutter(wx, G.cam.y - 2, 9, [GREEN[2], GREEN[1], BARK[3]], 34, 0);
  knocks++;
  if (knocks % 3 === 0) {
    sfx.hoo();
    float(wx, G.cam.y + 34, "hoo.", CREAM, 2);
  }
}

export function tapPost(p: Prop, l: Light): void {
  nudge(p);
  l.boost = 1;
  sfx.pluck(4 + (Math.floor(p.x / 31) % 5));
  burst(l.x, l.y, 5, [GOLD[2], CREAM], 26);
}

export function tapChest(p: Prop, _x: number, _y: number, own: boolean): void {
  nudge(p);
  chest.openUntil = G.t + 1.4;
  sparkle(p.x, p.y - 8, 8, 5);
  sfx.coin(2);
  if (own)
    void (async () => {
      if (ok(await ask({ do: "openChest" }))) float(p.x, p.y - 16, `+${DAILY_CHEST} Coins`, GOLD[1]);
    })();
}

export function tapSeat(_p: Prop, wx: number, wy: number, own: boolean): void {
  if (!own) return;
  let best = null;
  let bd = 20;
  for (const s of SEATS) {
    const d = dist(wx, wy, s.x, s.y - 6);
    if (d < bd && !s.taken) {
      bd = d;
      best = s;
    }
  }
  if (best && goSit(best)) sfx.tap();
  else sfx.knock();
}

export function flare(): void {
  fire.boost = 1;
  sfx.whoosh();
  burst(fire.x, fire.y - 8, 16, [GOLD[1], SKY[5], CREAM], 46);
}

export function ringBell(counter: Prop): void {
  sfx.ding();
  sparkle(counter.x + 37, counter.y - 16, 5, 3);
}

export function tapTree(p: Prop): void {
  nudge(p);
  tree.shakeAt = G.t;
  flutter(tree.x, tree.y - 52, 14, [GOLD[1], GOLD[0], SKY[5]], 24, 10);
  sfx.twinkle();
  const { n } = raised();
  float(tree.x, tree.y - 70, `${n} lantern${n === 1 ? "" : "s"}, one a raid`, GOLD[2], 2.2);
}

export function tapPole(): void {
  banner.flutter = 1;
  sfx.pluck(6);
  const b = flown();
  if (b && b.up > 0.5) float(banner.x, banner.y - 78, b.land, GOLD[2], 2);
  else float(banner.x, banner.y - 40, "No banner yet", CREAM, 2);
}

export function tapTable(p: Prop): void {
  table.jumpAt = G.t;
  csfx.knock();
  nudge(p);
}

export function openDoor(open: boolean): void {
  door.goal = open ? 1 : 0;
  if (!open) return;
  csfx.door();
  smoke(5);
}

export function lightTable(lit: boolean): void {
  table.goal = lit ? 1 : 0;
  if (!lit) return;
  table.jumpAt = G.t;
  sfx.twinkle();
}

function tapWater(wx: number, wy: number): void {
  ring(wx, wy, WATER[3], 13, true);
  ring(wx, wy, WATER[2], 8, true);
  sfx.plop();
  for (const c of crabs) if (!c.lost && dist(c.x, c.y, wx, wy) < 44) c.hop = 0.3;
}

function tapSky(wx: number, wy: number): void {
  sfx.star();
  for (let i = 0; i < 14; i++)
    bit({
      x: wx - i * 2.2,
      y: wy - i * 1.1,
      vx: 70,
      vy: 34,
      ttl: 0.5 + i * 0.03,
      life: i * 0.012,
      col: i < 3 ? CREAM : GOLD[2],
      glow: true,
    });
}

export function twinkleAll(): void {
  strings.forEach((s, i) => {
    s.chase = G.t + i * 0.12;
  });
  for (const l of lights) l.boost = Math.max(l.boost, 0.6);
}

const stringAt = (wx: number, wy: number): Str | undefined =>
  strings.find((s) => s.bulbs.some((b) => dist(b.x, b.y, wx, wy) < 5));

function tapCrab(c: Crab, own: boolean): void {
  if (c.bolt > 0) return;
  c.hop = 0.3;
  c.clack = 0.5;
  sfx.clack();
  if (!c.lost) {
    float(c.x, c.y - 12, `No. ${c.n}`, CREAM, 1.2);
    return;
  }
  if (!own) return;
  if (ok(doNow({ do: "spotCrab" }, G.now))) {
    float(c.x, c.y - 14, QUIPS[town().sightings % QUIPS.length] ?? "", SKY[5], 2.2);
    hooks.feed(`You spotted crab No. ${c.n}. It got away.`, "coral");
  }
  scared = { stretch: stretchOf(G.now), at: G.now };
  c.bolt = 0.01;
  puff(c.x, c.y, 5, EARTH[2]);
}

export function placeCrabs(dt = 0): void {
  for (const c of crabs) {
    if (c.lost) {
      const h = hiding(SEED, G.now);
      const found = scared?.stretch === h.stretch ? scared : null;
      const leaving = !found && scared?.stretch !== h.stretch - 1 && h.since < BOLT * 1000;
      const from = leaving ? h.was : h.at;
      c.bolt = found ? Math.max(0.01, (G.now - found.at) / 1000) : leaving ? Math.max(0.01, h.since / 1000) : 0;
      c.x = from.x + (from.x < BOUNDS.x + BOUNDS.w / 2 ? -1 : 1) * 90 * c.bolt;
      c.y = from.y - 20 * c.bolt;
      c.z = from.z;
      continue;
    }
    const w = crabByClock(SEED, c.n, G.now);
    const reach = c.perched ? 4 : 12;
    const far = Math.abs(w.to - w.from) * reach;
    const gone = Math.min(far, (SCUTTLE * (G.now - w.at)) / 1000);
    const x = c.hx + w.from * reach + Math.sign(w.to - w.from) * gone;
    const step = clamp((G.t < c.shyUntil ? c.shyTo - x : 0) - c.aside, -SCUTTLE * dt, SCUTTLE * dt);
    c.aside += step;
    c.moving = gone < far || step !== 0;
    c.x = x + c.aside;
  }
}

export function crabAt(wx: number, wy: number): Crab | null {
  for (const c of crabs) if (c.bolt === 0 && Math.abs(wx - c.x) < 8 && wy > c.y - 11 && wy < c.y + 4) return c;
  return null;
}

export const thingName = (what: string, ...at: readonly number[]): string =>
  at.length > 0 ? `${what}:${at.map(Math.floor).join(",")}` : what;

export const LOG = thingName("fire", fire.x, fire.y - 6);

export interface Touched {
  x: number;
  y: number;
  play(own: boolean): void;
}

export function touchedBy(name: string): Touched | null {
  const [what = "", where = ""] = name.split(":");
  if (what === "roll") return { x: POND.x, y: POND.y - 3, play: rollCall };
  const [x = NaN, y = NaN] = where.split(",").map(Number);
  const c = what === "crab" ? crabs.find((k) => k.n === x) : undefined;
  if (c) return { x: c.x, y: c.y, play: (own) => tapCrab(c, own) };
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  const at = (play: () => void): Touched => ({ x, y, play });
  const s = what === "lights" ? stringAt(x, y) : undefined;
  if (s)
    return at(() => {
      s.chase = G.t;
      sfx.twinkle();
    });
  if (what === "water") return pondD(x, y) < 1 ? at(() => tapWater(x, y)) : null;
  if (what === "sky") return y < hedgeY(x) ? at(() => tapSky(x, y)) : null;
  const p = propUnder(
    props.filter((q) => q.kind === what),
    x,
    y,
  );
  return p ? { x, y, play: (own) => p.tap?.(p, x, y, own) } : null;
}

export const lastTouches: { name: string; own: boolean }[] = [];

export function touchThing(name: string, own = true): boolean {
  const t = touchedBy(name);
  if (!t) return false;
  if (!own && typeof document !== "undefined" && document.hidden) return true;
  if (own || onScreen(t.x, t.y)) t.play(own);
  else hush(() => t.play(own));
  if (own) hooks.tell(name);
  lastTouches.push({ name, own });
  if (lastTouches.length > 20) lastTouches.shift();
  return true;
}

export const hung = (): number => raised().n;

export const hangs = (at: number): boolean => lanterns().some((l) => l.hung === at);

export function landLantern(at: number): void {
  const l = lanterns().find((o) => o.hung === at);
  if (!l) return;
  sparkle(tree.x + l.at.x, tree.y + l.at.y + 4, 12, 6);
  if (G.home) sfx.bell();
}

export function crownBanner(): void {
  burst(banner.x + 8, banner.y - 64, 22, [GOLD[1], SKY[4], CREAM, SKY[5]], 60);
  sparkle(banner.x + 8, banner.y - 60, 10, 10);
}

function rollCall(own: boolean): void {
  crabs.forEach((c, i) => calls.push({ at: G.t + i * 0.38, n: c.n, own }));
}
const calls: { at: number; n: number; own: boolean }[] = [];

export function smoke(count: number): void {
  for (let i = 0; i < count; i++)
    bit({
      x: WORKS.x + 82 + (Math.random() - 0.5) * 6,
      y: WORKS.y - 100,
      vx: 5 + Math.random() * 6,
      vy: -12 - Math.random() * 8,
      drag: 0.4,
      ttl: 2 + Math.random() * 1.6,
      col: i % 2 ? STONE[2] : STONE[1],
      size: 2 + (i % 2),
    });
}

let smokeIn = 0;
let emberIn = 0;
let driftIn = 2;
let cricketIn = 5;

function brushPast(walkers: readonly Actor[]): void {
  for (const p of walkers) {
    if (!p.moving || p.away) continue;
    for (const q of props) {
      if (Math.abs(q.x - p.x) > 16 || Math.abs(q.y - p.y) > 30) continue;
      if (q.kind === "post") {
        const l = lamps.get(q);
        if (l) l.boost = Math.max(l.boost, 0.4);
      } else if ((q.kind === "flower" || q.kind === "fern" || q.kind === "reeds") && G.t - q.bumpAt > 1.2) {
        if (Math.abs(q.x - p.x) < 5 && Math.abs(q.y - p.y) < 4) q.bumpAt = G.t;
      }
    }
    for (const c of crabs) {
      if (c.lost || dist(c.x, c.y, p.x, p.y) > 18) continue;
      c.shyTo = c.hx + (c.hx >= p.x ? 1 : -1) * (c.perched ? 2 : 9);
      c.shyUntil = G.t + 2.2;
    }
  }
}
export const lamps = new Map<Prop, Light>();

export function stepTown(dt: number, walkers: readonly Actor[]): void {
  for (const l of lights) l.boost = Math.max(0, l.boost - dt * 1.4);
  brushPast(walkers);

  fire.boost = Math.max(0, fire.boost - dt * 0.7);
  emberIn -= dt;
  if (emberIn <= 0) {
    emberIn = 0.12 + Math.random() * 0.2 - fire.boost * 0.08;
    bit({
      x: fire.x + (Math.random() - 0.5) * 6,
      y: fire.y - 8,
      vx: (Math.random() - 0.5) * 10,
      vy: -18 - Math.random() * 20,
      ttl: 0.7 + Math.random() * 0.9,
      col: Math.random() < 0.5 ? GOLD[1] : SKY[5],
      glow: true,
      flutter: 1.2,
    });
    if (G.home && Math.random() < 0.3 && onScreen(fire.x, fire.y)) sfx.crackle();
  }

  smokeIn -= dt;
  if (smokeIn <= 0) {
    smokeIn = 0.5;
    smoke(1);
  }
  belt.boost = Math.max(0, belt.boost - dt);
  const speed = 9 * (1 + (belt.boost > 0 ? 2.2 : 0));
  belt.off = (belt.off + speed * dt) % 6;
  for (let i = belt.crates.length - 1; i >= 0; i--) {
    const at = (belt.crates[i] ?? 0) + speed * dt;
    belt.crates[i] = at;
    if (at >= 50) {
      belt.crates.splice(i, 1);
      belt.fly = 0;
    }
  }
  belt.next -= dt * (speed / 9);
  if (belt.next <= 0) {
    belt.next = 5.5;
    belt.crates.push(0);
  }
  if (belt.fly >= 0) {
    belt.fly += dt / 0.36;
    if (belt.fly >= 1) {
      belt.fly = -1;
      belt.fresh = belt.fresh >= 4 ? 1 : belt.fresh + 1;
      if (onScreen(PILE.x + 8, PILE.y - 17)) {
        puff(PILE.x + 8, PILE.y - 17, 3, EARTH[2]);
        if (G.home) sfx.pop();
      }
    }
  }

  door.open += Math.sign(door.goal - door.open) * Math.min(Math.abs(door.goal - door.open), dt * 4);
  if (doorLights.door) doorLights.door.boost = Math.max(doorLights.door.boost, door.open);
  table.lit += Math.sign(table.goal - table.lit) * Math.min(Math.abs(table.goal - table.lit), dt * 3);
  if (doorLights.table) doorLights.table.boost = Math.max(doorLights.table.boost, table.lit);
  stepTable(walkers);

  banner.flutter = (flown()?.up ?? 1) < 1 ? 1 : Math.max(0, banner.flutter - dt * 0.5);

  for (let i = calls.length - 1; i >= 0; i--) {
    const call = calls[i];
    if (!call || G.t < call.at) continue;
    calls.splice(i, 1);
    const c = crabs.find((k) => k.n === call.n);
    if (!c) continue;
    const loud = call.own || onScreen(c.x, c.y);
    if (c.lost) {
      if (loud) sfx.cricket();
      float(POND.x, POND.y - 21, `No. ${c.n}?  ...`, SKY[5], 1.6);
    } else {
      c.hop = 0.3;
      c.clack = 0.35;
      if (loud) sfx.clack();
      float(c.x, c.y - 10, `${c.n}`, CREAM, 0.9);
    }
  }
  for (const c of crabs) {
    c.hop = Math.max(0, c.hop - dt);
    c.clack = Math.max(0, c.clack - dt);
  }
  placeCrabs(dt);

  driftIn -= dt;
  if (driftIn <= 0) {
    driftIn = 0.9 + Math.random() * 1.6;
    if (Math.random() < 0.5) {
      flutter(G.cam.x + Math.random() * G.view.w, G.cam.y - 4, 1, [GOLD[0], GREEN[3], BARK[4]], 2, 0);
    } else {
      const over = FIREFLIES[Math.random() < 0.6 ? 0 : 1];
      bit({
        x: over.x + Math.random() * over.w,
        y: over.y + Math.random() * over.h,
        vx: (Math.random() - 0.5) * 8,
        vy: -3 - Math.random() * 4,
        ttl: 3 + Math.random() * 3,
        col: GOLD[2],
        glow: true,
        flutter: 1.6,
      });
    }
  }
  cricketIn -= dt;
  if (cricketIn <= 0) {
    cricketIn = 3 + Math.random() * 6;
    if (G.home) sfx.cricket();
  }
}

function atTable(list: readonly Actor[]): boolean {
  for (const a of list) {
    if (a.away || a.moving || a.dozing !== null) continue;
    if (a.doing === "table" || SEATS.some((s) => s.at === "table" && sitsOn(a, s))) return true;
  }
  return false;
}

function stepTable(walkers: readonly Actor[]): void {
  const played = atTable(walkers) || atTable(G.visitors);
  table.played = played;
  const moved = played ? boardAt(SEED, G.now).moved?.at : undefined;
  if (moved === undefined || moved === table.moved) return;
  table.moved = moved;
  if (G.home && onScreen(table.x, table.y)) {
    noise(0.025, 2100, { vol: 0.05, q: 5 });
    tone(392, 0.05, { vol: 0.04, type: "square", at: 0.2 });
  }
}
