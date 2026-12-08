import { BARK, CREAM, LEAF, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { bake, type Body, lookFor, paintSkin, SIT, skinOf } from "@sequoia-leaf/kit/skin.ts";
import { type Ctx, makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";
import { dozing, SITS_AFTER, zAt } from "@sequoia-leaf/town/clock.ts";
import { piece, type Spot, TOWN } from "@sequoia-leaf/town/map/map.ts";
import type { Stand } from "@sequoia-leaf/town/map/rows.ts";

import { feet, makeActor, onScreen, putAs, sitsOn, stepPassing } from "./actors.ts";
import { bit, float } from "./fx.ts";
import { type Actor, G, type Seat, SEATS, SEED } from "./game.ts";
import { guild, type Person } from "./guild.ts";
import { VISITORS_MOST } from "./live.ts";
import { crate, type Standing } from "./props.ts";
import {
  type Box,
  clearOf,
  crateAt,
  further,
  keepClear,
  LAID,
  makeSpots,
  meet,
  poseAt,
  sits,
  strings,
} from "./spots.ts";
import { props } from "./town.ts";
import { awaySince } from "./where.ts";

// In seconds.
export const FADE = 0.5;

type Put = { at: Stand; n: number; spot: Spot } | { seat: Seat };

const samePut = (a: Put, b: Put): boolean =>
  "seat" in a ? "seat" in b && a.seat === b.seat : !("seat" in b) && a.at === b.at && a.n === b.n;

interface Visiting {
  a: Actor;
  open: Body;
  shut: Body | null;
  z: number;
  seat: Seat;
  put: Put;
  blow: number;
  kit: Standing[];
}

const here = new Map<string, Visiting>();

let live: {
  ids(): ReadonlySet<string>;
  actor(id: string): Actor | null;
  body?: (id: string, name: string) => Body;
  load?: (target: { open: Body; shut: Body | null }, id: string, name: string) => void;
} = {
  ids: () => new Set(),
  actor: () => null,
};
export function followLive(l: typeof live): void {
  live = l;
}

function pixel(d: Uint8ClampedArray, w: number, x: number, y: number): [number, number, number, number] {
  const i = (y * w + x) * 4;
  return [d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0, d[i + 3] ?? 0];
}
const far = (a: readonly number[], b: readonly number[]): number =>
  Math.abs((a[0] ?? 0) - (b[0] ?? 0)) + Math.abs((a[1] ?? 0) - (b[1] ?? 0)) + Math.abs((a[2] ?? 0) - (b[2] ?? 0));

function shutEyes(c: HTMLCanvasElement, hx: number, hy: number): HTMLCanvasElement {
  const out = makeCanvas(c.width, c.height);
  out.g.drawImage(c, 0, 0);
  const img = out.g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const at = (x: number, y: number): [number, number, number, number] => pixel(d, c.width, hx + x, hy + y);
  const skin = at(2, 6);
  let row = 4;
  let most = -1;
  for (let r = 3; r <= 5; r++) {
    const [a, b, e, f] = [at(1, r), at(2, r), at(5, r), at(6, r)];
    const score = 3 * (far(a, b) + far(e, f)) + far(a, skin) + far(b, skin) + far(e, skin) + far(f, skin);
    if (score > most) {
      most = score;
      row = r;
    }
  }
  const [r, g, b, alpha] = skin;
  if (alpha < 200) return c;
  for (const x of [1, 2, 5, 6]) {
    const i = ((hy + row) * c.width + hx + x) * 4;
    d[i] = r * 0.6;
    d[i + 1] = g * 0.55;
    d[i + 2] = b * 0.6;
    d[i + 3] = 255;
  }
  out.g.putImageData(img, 0, 0);
  return out.c;
}

export function dozy(body: Body): Body {
  const frames = body.frames.map((row) => [...row]);
  const front = frames[0];
  const sat = front?.[SIT];
  if (front && sat) front[SIT] = shutEyes(sat, 2, 5);
  return { ...body, frames, face: shutEyes(body.face, 0, 0) };
}

function figure(p: { id: string; name: string; rank?: string | null }, put: Put): Visiting {
  const had = here.get(p.id);
  if (had) {
    if (p.rank) had.a.who = { ...had.a.who, rank: p.rank };
    return had;
  }
  const a = makeActor({ name: p.name, rank: p.rank ?? "", level: 0, voice: 0 }, null, 0, 0);
  a.id = p.id;
  a.alpha = 0;
  const v: Visiting = {
    a,
    open: live.body ? live.body(p.id, p.name) : bake(paintSkin(lookFor(p.name))),
    shut: null,
    z: 0,
    seat: { x: 0, y: 0, dir: 0, from: { x: 0, y: 0 }, at: "table", taken: false },
    put,
    blow: 0,
    kit: [],
  };
  here.set(p.id, v);
  G.visitors.push(a);
  if (live.load) {
    live.load(v, p.id, p.name);
  } else {
    const img = new Image();
    img.addEventListener("load", () => {
      try {
        v.open = bake(img);
        v.shut = null;
      } catch {}
    });
    img.src = skinOf(p.id);
  }
  return v;
}

function sitAt(v: Visiting, at: Spot): void {
  const a = v.a;
  const s = v.seat;
  if (a.seat !== s || s.x !== at.x || s.y !== at.y || s.dir !== at.dir) {
    Object.assign(s, { x: at.x, y: at.y, dir: at.dir, from: { x: at.x, y: at.y } });
    a.sat = -9;
  }
  putAs(a, s);
  a.x = at.x;
  a.y = at.y;
  a.dir = at.dir;
  a.moving = false;
  a.dozing = null;
}

function standAt(v: Visiting, at: Pt, dir: Spot["dir"]): void {
  const a = v.a;
  putAs(a, null);
  a.dozing = null;
  a.body = v.open;
  a.x = at.x;
  a.y = at.y;
  a.dir = dir;
  a.moving = false;
}

function breathe(v: Visiting): void {
  const a = v.a;
  const z = zAt(SEED, a.id, G.now);
  if (z === v.z) return;
  v.z = z;
  const at = feet(a);
  if (a.alpha > 0.5 && onScreen(at.x, at.y)) float(at.x + 4, at.y - 20, "z", CREAM, 1.4);
}

function nap(v: Visiting, at: Spot): void {
  sitAt(v, at);
  v.a.body = v.shut ??= dozy(v.open);
  breathe(v);
}

const MOTE_MS = 2400;
let mote = 0;

function stoneLight(): void {
  const k = Math.floor(G.now / MOTE_MS);
  if (k === mote) return;
  mote = k;
  const stone = piece("grove");
  if (!onScreen(stone.x, stone.y)) return;
  bit({ x: stone.x - 2 + (k % 5), y: stone.y - 10, vx: 0, vy: -9, drag: 0.3, ttl: 1.9, col: LEAF, glow: true });
}

function asleep(v: Visiting, s: Seat, seen: number): void {
  const a = v.a;
  if (a.seat !== s) a.sat = -9;
  putAs(a, s);
  a.x = s.from.x;
  a.y = s.from.y;
  a.dir = s.dir;
  a.moving = false;
  a.dozing = seen;
  a.doing = "home";
  a.carry = false;
  a.body = v.shut ??= dozy(v.open);
  breathe(v);
}

const seatAt = (p: Pt): Seat | undefined => SEATS.find((s) => s.x === p.x && s.y === p.y);

const STANDS: readonly Stand[] = ["works", "table", "grove"];

const MOST = VISITORS_MOST + 4;

let spotsLaid: Map<Stand, readonly Spot[]> | null = null;
function spotsOf(at: Stand): readonly Spot[] {
  if (!spotsLaid) {
    const taken: Box[] = [...keepClear(), ...strings()];
    const offThings = clearOf(props.flatMap((p) => (p.hit ? [{ box: p.hit, z: p.z }] : [])));
    const out = new Map<Stand, readonly Spot[]>();
    for (const place of STANDS) {
      const others = taken.slice();
      const spots = further(
        place,
        MOST,
        (p) => !TOWN.footBlocked(p.x, p.y),
        (b) => offThings(b) && others.every((t) => !meet(b, t)),
      );
      out.set(place, spots);
      for (const s of spots)
        taken.push({ x: s.x - 5, y: s.y - 21, w: 10, h: 21 }, ...(place === "works" ? [crateAt(s)] : []));
    }
    spotsLaid = out;
  }
  return spotsLaid.get(at) ?? LAID[at];
}

export const spotsNow = (): { at: Stand; x: number; y: number; dir: number; laid: boolean }[] =>
  STANDS.flatMap((at) => spotsOf(at).map((s, n) => ({ at, x: s.x, y: s.y, dir: s.dir, laid: n < LAID[at].length })));

const spots = makeSpots(spotsOf);

let tools: Standing[] = [];

function hammer(g: Ctx, x: number, y: number, dir: Spot["dir"], up: boolean): void {
  const s = dir === 1 ? -1 : 1;
  const at = (dx: number, dy: number, w: number, h: number, col: string): void =>
    R(g, s > 0 ? x + dx : x - dx - w + 1, y + dy, w, h, col);
  if (up) {
    at(5, -16, 1, 4, BARK[3]);
    at(4, -18, 3, 2, STONE[2]);
  } else {
    at(2, -11, 1, 1, BARK[3]);
    at(3, -10, 1, 1, BARK[3]);
    at(4, -9, 1, 1, BARK[3]);
    at(4, -8, 3, 2, STONE[2]);
  }
}

function work(v: Visiting, n: number, s: Spot, w: NonNullable<ReturnType<typeof poseAt>["work"]>): void {
  standAt(v, s, w.dir);
  v.a.carry = w.held;
  if (!w.held) v.kit.push(crateOf(s));
  if (w.hammer) {
    const up = w.hammer === "up";
    const a = v.a;
    v.kit.push({
      z: s.y + 0.1,
      paint: (g, cx, cy) => {
        const f = feet(a);
        hammer(g, Math.round(f.x) - cx, Math.round(f.y) - cy, w.dir, up);
      },
    });
  }
  if (w.blow !== v.blow) {
    const first = v.blow === 0;
    v.blow = w.blow;
    const c = crateAt(s);
    if (!first && !w.held && v.a.alpha > 0.5 && onScreen(s.x, s.y))
      bit({
        x: c.x + 3,
        y: c.y,
        vx: (s.dir === 1 ? -1 : 1) * (6 + (n % 3) * 3),
        vy: -18,
        pull: 60,
        ttl: 0.5,
        col: PAPER[1],
      });
  }
}

function busy(v: Visiting, at: Stand, got: { spot: Spot; n: number }, isAway: boolean): void {
  const pose = poseAt({ id: v.a.id, at, spot: got.spot, n: got.n, away: isAway, now: G.now });
  v.a.carry = false;
  if (pose.dozing) {
    nap(v, { ...got.spot, dir: pose.dir });
    if (at === "works") v.kit.push(crateOf(got.spot));
  } else {
    v.a.body = v.open;
    if (pose.work) work(v, got.n, got.spot, pose.work);
    else if (pose.seated) sitAt(v, got.spot);
    else standAt(v, got.spot, pose.dir);
  }
  v.a.doing = at;
}

function lingers(v: Visiting, at: Stand, got: { spot: Spot; n: number }): void {
  const s = got.spot;
  if (sits(at, got.n)) sitAt(v, s);
  else standAt(v, s, s.dir);
  v.a.carry = false;
  v.a.doing = at;
  if (at === "works") v.kit.push(crateOf(s));
}

interface Wanted {
  who: { id: string; name: string; rank?: string | null };
  put: Put;
  pose: (v: Visiting) => void;
}

function fadeVisitors(dt: number, wanted: ReadonlyMap<string, Wanted>): void {
  const by = dt / FADE;
  for (const [id, w] of wanted) if (!here.has(id)) figure(w.who, w.put);
  for (const [id, v] of here) {
    const w = wanted.get(id);
    if (w && samePut(v.put, w.put)) {
      figure(w.who, w.put);
      v.a.alpha = Math.min(1, v.a.alpha + by);
      v.kit = [];
      w.pose(v);
      tools.push(...v.kit);
      continue;
    }
    v.a.alpha = Math.max(0, v.a.alpha - by);
    tools.push(...v.kit);
    if (v.a.alpha > 0) continue;
    if (w) {
      v.put = w.put;
      v.kit = [];
      w.pose(v);
      continue;
    }
    here.delete(id);
    G.visitors = G.visitors.filter((a) => a !== v.a);
  }
}

const isQuiet = (v: readonly unknown[], r: readonly unknown[]): boolean =>
  v.length === 0 && r.length === 0 && here.size === 0;

export function stepVisitors(dt: number, awake: readonly Actor[]): void {
  const now = G.now;
  tools.length = 0;
  const allVisitors = guild.visitors();
  const allResting = guild.resting();
  if (isQuiet(allVisitors, allResting)) return;
  for (const v of here.values()) stepPassing(v.a, dt);
  const liveNow = live.ids();
  const wanted = new Map<string, Wanted>();

  const visitors = allVisitors.filter((w) => !liveNow.has(w.id));
  const resting = allResting.filter((r) => !liveNow.has(r.id));
  const held = (p: Pt): boolean => {
    const seat = seatAt(p);
    return seat !== undefined && (seat.taken || awake.some((a) => sitsOn(a, seat)));
  };
  const placed = new Map(
    STANDS.map((at) => [
      at,
      spots.place(
        at,
        [
          ...visitors.filter((w) => w.at === at).map((w) => w.id),
          ...resting.filter((r) => r.at === at && now < r.seen + SITS_AFTER).map((r) => r.id),
        ],
        held,
      ),
    ]),
  );
  const sat = [...placed].flatMap(([at, got]) => [...got.values()].filter((g) => sits(at, g.n)).map((g) => g.spot));

  let atStone = false;
  for (const w of visitors) {
    const got = placed.get(w.at)?.get(w.id);
    if (!got) continue;
    const isAway = awaySince(w.acted, now);
    wanted.set(w.id, { who: w, put: { at: w.at, ...got }, pose: (v) => busy(v, w.at, got, isAway) });
    if (w.at === "grove") atStone = true;
  }
  if (atStone) stoneLight();

  const seats = dozing(
    resting.filter((r) => r.stays),
    SEATS.filter((s) => !s.taken && awake.every((a) => !sitsOn(a, s)) && sat.every((p) => seatAt(p) !== s)),
  );
  for (const r of resting) {
    const at = r.at;
    if (now < r.seen + SITS_AFTER) {
      const got = at === "town" ? undefined : placed.get(at)?.get(r.id);
      if (at !== "town" && got) wanted.set(r.id, { who: r, put: { at, ...got }, pose: (v) => lingers(v, at, got) });
      continue;
    }
    const seat = seats.get(r.id);
    if (seat) wanted.set(r.id, { who: r, put: { seat }, pose: (v) => asleep(v, seat, r.seen) });
  }

  fadeVisitors(dt, wanted);
}

function crateOf(s: Spot): Standing {
  const c = crateAt(s);
  return { z: s.y - 0.1, paint: (g, cx, cy) => crate(g, c.x - cx, c.y - cy) };
}

export const worksTools = (): readonly Standing[] => tools;

export const isVisitor = (a: Actor): boolean => G.visitors.includes(a);

export function visitorOf(p: Person): Actor | null {
  const v = here.get(p.id);
  return live.actor(p.id) ?? (v && v.a.dozing === null ? v.a : null);
}

export function drawnAs(id: string): Actor | null {
  return live.actor(id) ?? here.get(id)?.a ?? null;
}

export function members(): {
  name: string;
  x: number;
  y: number;
  doing: string;
  dozing: boolean;
  nodded: boolean;
  walking: boolean;
  carry: boolean;
  alpha: number;
  spot: string | null;
}[] {
  return [...here.values()].map((v) => {
    const { a } = v;
    const at = a.seat ?? a;
    return {
      name: a.who.name,
      x: Math.round(at.x),
      y: Math.round(at.y),
      doing: a.doing,
      dozing: a.dozing !== null,
      nodded: a.dozing === null && v.shut !== null && a.body === v.shut,
      walking: a.moving,
      carry: a.carry,
      alpha: Math.round(a.alpha * 100) / 100,
      spot: "seat" in v.put ? `seat ${v.put.seat.at} ${SEATS.indexOf(v.put.seat)}` : `${v.put.at} ${v.put.n}`,
    };
  });
}
