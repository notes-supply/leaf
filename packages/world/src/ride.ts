// A ride in a trap over the world's graph. A ride is a value (where it left from, where it is going, when it left);
// where the trap is at any second is a function of the time since, so every frame rate and every watcher sees the
// same ride, and the seconds a player is told are the seconds the ride takes.
import {
  along,
  edgeLength,
  MIN_RADIUS,
  PACE,
  type Piece,
  pieceLength,
  type Point,
  type Rect,
  type World,
} from "./world.ts";

/** Tiles a second gained and lost each second; radians a second turning where it stands. */
export const ACCEL = 24;
export const BRAKE = 48;
export const PIVOT = 4;
/** Turning fastest at road pace on the tightest arc, a trap takes an arc of radius r at r × TURN tiles a second. */
export const TURN = PACE.road / MIN_RADIUS;
/** Radians a second it turns round a corner where ways meet: slower than on a road's own arcs, so a right angle is seen as slowing, turning and going on (about 8 tiles a second, half a second round). */
export const CORNER = 3.5;
/** Where ways meet, the corner is cut by an arc coming this near the node (tiles); a sharper turn is stood and turned at. */
export const CUT = 1;
const SHARP = (2 * Math.PI) / 3;
/** The sharpest turn taken across a town's square on a corner arc. */
const ACROSS = (17 * Math.PI) / 18;
/** A turn under this (radians) is driven straight through: the file's pieces of a way meet within it. */
const STRAIGHT = 1e-3;

/** Where a trap leaves from: `s` tiles along `edge` from its node a, going to b (dir 1) or a (-1); `lead`, the rest of a corner it is on. */
export type From = { edge: number; s: number; dir: 1 | -1; speed: number; heading: number; lead?: Piece };
/** `left` is the second it left, on the caller's clock. */
export type Ride = { readonly from: From; readonly to: number; readonly left: number };
/** `wheel`: tiles its wheels have rolled since it left. */
export type Seen = { x: number; y: number; heading: number; speed: number; wheel: number; arrived: boolean };

/** A piece of the way driven, its top pace, and where it lies on its edge (none on a corner's arc). */
type Bit = { p: Piece; len: number; top: number; on: { edge: number; e0: number; e1: number } | null };
/** Moving with steady acceleration over `d` tiles, or standing turning by `dh`. */
type Step = { s0: number; dur: number } & ({ v0: number; a: number; d: number } | { h0: number; dh: number });
type Plan = { bits: Bit[]; at: number[]; steps: Step[]; times: number[]; edges: number[] };
/** A start for the route: at `node`, heading `h`, going `v`, after `t` seconds and these bits ("turn": stood and turned). */
type Seed = { node: number; h: number; v: number; t: number; bits: (Bit | "turn")[] };

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const point = (p: Piece, s: number): Point & { heading: number } => along({ a: 0, b: 0, kind: "road", pieces: [p] }, s);
const headingOf = (b: Bit, end: boolean): number => point(b.p, end ? b.len : 0).heading;
/** The part of a piece from `u` to `v` tiles along it, reversed where v < u. */
function cut(p: Piece, u: number, v: number): Piece {
  if ("line" in p) return { line: [point(p, u).x, point(p, u).y, point(p, v).x, point(p, v).y] };
  const [cx, cy, r, a0, a1] = p.arc;
  return { arc: [cx, cy, r, a0 + (Math.sign(a1 - a0) * u) / r, a0 + (Math.sign(a1 - a0) * v) / r] };
}
function part(b: Bit, u: number, v: number): Bit {
  const e = (x: number): number => (b.on === null ? 0 : b.on.e0 + ((b.on.e1 - b.on.e0) * x) / b.len);
  return { ...b, p: cut(b.p, u, v), len: Math.abs(v - u), on: b.on && { edge: b.on.edge, e0: e(u), e1: e(v) } };
}
/** Edge `edge` driven from `from` to `to` tiles along it, a bit a piece. */
function stretch(w: World, edge: number, from: number, to: number): Bit[] {
  const e = w.edges[edge];
  const [lo, hi, out] = [Math.min(from, to), Math.max(from, to), [] as Bit[]];
  let at = 0;
  for (const p of e?.pieces ?? []) {
    const len = pieceLength(p);
    const top = Math.min(PACE[e?.kind ?? "lane"], "arc" in p ? p.arc[2] * TURN : Infinity);
    const [u, v] = [Math.max(lo, at) - at, Math.min(hi, at + len) - at];
    const whole = { p, len, top, on: { edge, e0: at, e1: at + len } };
    if (v - u > 1e-9) out.push(from < to ? part(whole, u, v) : part(whole, v, u));
    at += len;
  }
  return from < to ? out : out.toReversed();
}

const GRAPHS = new WeakMap<World, { at: number[][]; ends: { len: number; ha: number; hb: number }[] }>();
function graphOf(w: World): { at: number[][]; ends: { len: number; ha: number; hb: number }[] } {
  const kept = GRAPHS.get(w);
  if (kept !== undefined) return kept;
  const ends = w.edges.map((e) => ({
    len: edgeLength(e),
    ha: along(e, 0).heading,
    hb: along(e, edgeLength(e)).heading,
  }));
  const g = { at: w.nodes.map((): number[] => []), ends };
  w.edges.forEach((e, k) => [e.a, e.b].forEach((m) => g.at[m]?.push(k)));
  GRAPHS.set(w, g);
  return g;
}
/** Edge `i` driven from node `n`: the node it reaches, its heading setting off and arriving, and its length. */
function drive(w: World, i: number, n: number): { to: number; h0: number; h1: number; len: number } {
  const [e, x] = [w.edges[i], graphOf(w).ends[i] ?? { len: 0, ha: 0, hb: 0 }];
  if (e?.a === n) return { to: e.b, h0: x.ha, h1: x.hb, len: x.len };
  return { to: e?.a ?? -1, h0: wrap(x.hb + Math.PI), h1: wrap(x.ha + Math.PI), len: x.len };
}

/** Seconds a corner of `turn` radians costs over going straight on at `v`: for choosing a route only, the ride tells its own. */
function cornerCost(turn: number, v: number): number {
  const a = Math.abs(turn);
  if (a < STRAIGHT) return 0;
  const slow = a > SHARP ? 0 : Math.min(v, (CUT / (1 / Math.cos(a / 2) - 1)) * CORNER);
  return ((v - slow) ** 2 / (2 * v)) * (1 / ACCEL + 1 / BRAKE) + (a > SHARP ? a / PIVOT : 0);
}

/** The seeds a ride may start by: standing at a node; else on to its edge's end, or (able to stop first) stopped, turned round and back. */
function seeds(w: World, f: From): Seed[] {
  const e = w.edges[f.edge];
  if (e === undefined) throw new Error(`no edge ${f.edge}`);
  const [fore, back] = [drive(w, f.edge, f.dir > 0 ? e.a : e.b), drive(w, f.edge, f.dir > 0 ? e.b : e.a)];
  const [len, pace, ahead] = [fore.len, PACE[e.kind], f.dir > 0 ? fore.len - f.s : f.s];
  if (f.speed === 0 && f.lead === undefined && Math.min(ahead, len - ahead) < 1e-9)
    return [{ node: ahead < 1e-9 ? fore.to : back.to, h: f.heading, v: 0, t: 0, bits: [] }];
  const lead = f.lead && {
    p: f.lead,
    len: pieceLength(f.lead),
    top: Math.max(f.speed, Math.min(PACE[e.kind], "arc" in f.lead ? f.lead.arc[2] * CORNER : 0)),
    on: null,
  };
  const bits = [...(lead ? [lead] : []), ...stretch(w, f.edge, f.s, f.dir > 0 ? len : 0)];
  const on = { node: fore.to, h: fore.h1, v: pace, t: ahead / pace, bits };
  const stop = (f.speed * f.speed) / (2 * BRAKE);
  if (f.lead !== undefined || stop > ahead) return [on];
  const at = f.s + f.dir * stop;
  const turned = [...stretch(w, f.edge, f.s, at), "turn" as const, ...stretch(w, f.edge, at, f.dir > 0 ? 0 : len)];
  return [
    on,
    {
      node: back.to,
      h: back.h1,
      v: pace,
      t: f.speed / BRAKE + Math.PI / PIVOT + (len - ahead + stop) / pace,
      bits: turned,
    },
  ];
}

type Tree = Map<number, { t: number; prev: number; seed: Seed; node: number; h: number; v: number }>;
/** Every way from the seeds, quickest first, a corner's slowing counted: Dijkstra over each edge driven each way (2i from a, 2i + 1 from b). */
function treeOf(w: World, starts: Seed[]): Tree {
  const best: Tree = new Map();
  // A binary heap of (seconds, half-edge), kept as two arrays.
  const [ts, hs] = [[] as number[], [] as number[]];
  const swap = (i: number, j: number): void => {
    [ts[i], ts[j], hs[i], hs[j]] = [ts[j] ?? 0, ts[i] ?? 0, hs[j] ?? 0, hs[i] ?? 0];
  };
  const leave = (n: number, h: number, v: number, t: number, prev: number, seed: Seed): void => {
    for (const i of graphOf(w).at[n] ?? []) {
      const [d, pace, half] = [drive(w, i, n), PACE[w.edges[i]?.kind ?? "lane"], 2 * i + (w.edges[i]?.a === n ? 0 : 1)];
      const total = t + cornerCost(wrap(d.h0 - h), Math.min(v, pace) || pace) + d.len / pace;
      if ((best.get(half)?.t ?? Infinity) <= total) continue;
      best.set(half, { t: total, prev, seed, node: d.to, h: d.h1, v: pace });
      ts.push(total);
      hs.push(half);
      for (let k = ts.length - 1; k > 0 && (ts[(k - 1) >> 1] ?? 0) > total; k = (k - 1) >> 1) swap(k, (k - 1) >> 1);
    }
  };
  for (const s of starts) leave(s.node, s.h, s.v, s.t, -1, s);
  while (ts.length > 0) {
    const [t, half] = [ts[0] ?? 0, hs[0] ?? 0];
    swap(0, ts.length - 1);
    [ts.length, hs.length] = [ts.length - 1, hs.length - 1];
    for (let k = 0, m = 0; ; k = m) {
      for (const c of [2 * k + 1, 2 * k + 2]) if (c < ts.length && (ts[c] ?? 0) < (ts[m] ?? 0)) m = c;
      if (m === k) break;
      swap(k, m);
    }
    const b = best.get(half);
    if (b !== undefined && b.t === t) leave(b.node, b.h, b.v, b.t, half, b.seed);
  }
  return best;
}
/** Trees from standing at a node, kept for the next rides from there (a few dozen at most). */
const TREES = new WeakMap<World, Map<string, Tree>>();
function quickest(w: World, starts: Seed[], to: number): { seed: Seed; halves: number[] } | null {
  const key = starts.length === 1 && starts[0]?.bits.length === 0 ? `${starts[0].node} ${starts[0].h}` : "";
  const kept = TREES.get(w) ?? new Map<string, Tree>();
  TREES.set(w, kept);
  const tree = kept.get(key) ?? treeOf(w, starts);
  if (key !== "") kept.set(key, tree);
  if (kept.size > 64) kept.delete(kept.keys().next().value ?? "");
  let [half, t] = [-1, Infinity];
  for (const [h, b] of tree) if (b.node === to && b.t < t) [half, t] = [h, b.t];
  const there = starts.filter((s) => s.node === to && s.t <= t).toSorted((a, b) => a.t - b.t)[0];
  if (there !== undefined) return { seed: there, halves: [] };
  const [halves, seed] = [[] as number[], tree.get(half)?.seed];
  for (let h = half; h >= 0; h = tree.get(h)?.prev ?? -1) halves.push(h);
  return seed === undefined ? null : { seed, halves: halves.toReversed() };
}

/**
 * Line `a` into line `b` round a corner cut by an arc, each trimmed to it; null where it must be stood and turned at.
 * At a town's `square`, a sharp turn is taken across the paved square: the arc keeps inside it, or within a tile of the way.
 */
function corner(a: Bit, b: Bit, square?: Rect): Bit[] | null {
  if (!("line" in a.p) || !("line" in b.p)) return null;
  const [ha, hb] = [headingOf(a, true), headingOf(b, false)];
  const [turn, node] = [wrap(hb - ha), point(a.p, a.len)];
  const half = Math.abs(turn) / 2;
  if (Math.abs(turn) > (square === undefined ? SHARP : ACROSS)) return null;
  // The distance from a point to a way leaving the node along `h` (a half-line: none of it lies behind the node).
  const off = (x: number, y: number, h: number): number => {
    const [dx, dy] = [x - node.x, y - node.y];
    return dx * Math.cos(h) + dy * Math.sin(h) < 0 ? Math.hypot(dx, dy) : Math.abs(dx * Math.sin(h) - dy * Math.cos(h));
  };
  const keeps = (p: Piece): boolean => {
    const n = Math.ceil(pieceLength(p) * 2);
    return Array.from({ length: n + 1 }, (_, k) => point(p, (pieceLength(p) * k) / n)).every(
      ({ x, y }) =>
        Math.min(off(x, y, ha + Math.PI), off(x, y, hb)) <= CUT ||
        (square !== undefined && x > square.x && y > square.y && x < square.x + square.w && y < square.y + square.h),
    );
  };
  const room = square === undefined ? CUT : Math.min(square.w, square.h) / 2 - 2;
  for (const within of [room, room / 2, room / 4, CUT].filter((c, k) => k === 0 || c >= CUT)) {
    // At most half of either line: the corner at its other end has the other half.
    const r = Math.min(within / (1 / Math.cos(half) - 1), Math.min(a.len, b.len) / 2 / Math.tan(half));
    if (r < CUT / 2) return null;
    const [t, a0] = [r * Math.tan(half), ha - (Math.sign(turn) * Math.PI) / 2];
    const at = point(a.p, a.len - t);
    const arc: Piece = { arc: [at.x - r * Math.cos(a0), at.y - r * Math.sin(a0), r, a0, a0 + turn] };
    if (!keeps(arc)) continue;
    // A line used up by the corner leaves nothing of itself (a nothing has no heading).
    const arcBit = { p: arc, len: r * Math.abs(turn), top: Math.min(a.top, b.top, r * CORNER), on: null };
    return [part(a, 0, a.len - t), arcBit, part(b, t, b.len)].filter((x) => x.len > 1e-9);
  }
  return null;
}

/** Steps over `bits` from `v0` to rest, each bit no faster than its top: as fast as speeding up and braking allow. */
function run(bits: Bit[], v0: number, s0: number, steps: Step[]): void {
  const v = bits.map((b, k) => (k === 0 ? v0 : Math.min(b.top, bits[k - 1]?.top ?? 0))).concat(0);
  for (let k = 1; k < bits.length; k++)
    v[k] = Math.min(v[k] ?? 0, Math.sqrt((v[k - 1] ?? 0) ** 2 + 2 * ACCEL * (bits[k - 1]?.len ?? 0)));
  for (let k = bits.length - 1; k >= 1; k--)
    v[k] = Math.min(v[k] ?? 0, Math.sqrt((v[k + 1] ?? 0) ** 2 + 2 * BRAKE * (bits[k]?.len ?? 0)));
  let s = s0;
  const phase = (d: number, a: number, b: number): void => {
    if (d <= 1e-12) return;
    const acc = Math.abs(b - a) < 1e-12 ? 0 : (b * b - a * a) / (2 * d);
    steps.push({ s0: s, v0: a, a: acc, d, dur: acc === 0 ? d / a : (b - a) / acc });
    s += d;
  };
  bits.forEach((bit, k) => {
    const [a, b] = [v[k] ?? 0, v[k + 1] ?? 0];
    const peak = Math.min(
      bit.top,
      Math.sqrt((2 * ACCEL * BRAKE * bit.len + BRAKE * a * a + ACCEL * b * b) / (ACCEL + BRAKE)),
    );
    const [up, down] = [
      Math.abs(peak * peak - a * a) / (2 * (peak > a ? ACCEL : BRAKE)),
      (peak * peak - b * b) / (2 * BRAKE),
    ];
    // Sent elsewhere going faster than it can slow down for a near corner: one steady, harder brake.
    if (up + down > bit.len + 1e-9) return phase(bit.len, a, b);
    phase(up, a, peak);
    phase(bit.len - up - down, peak, peak);
    phase(down, peak, b);
  });
}

/** The square of the town whose node a bit ends at, if it ends at one. */
function squareAt(w: World, b: Bit): Rect | undefined {
  const e = b.on === null ? undefined : w.edges[b.on.edge];
  if (e === undefined || b.on === null) return undefined;
  const node = b.on.e1 < 1e-9 ? e.a : Math.abs(b.on.e1 - (graphOf(w).ends[b.on.edge]?.len ?? 0)) < 1e-9 ? e.b : -1;
  return w.towns.find((t) => t.node === node)?.square;
}

const PLANS = new WeakMap<Ride, Plan>();
function planOf(w: World, ride: Ride): Plan {
  const kept = PLANS.get(ride);
  if (kept !== undefined) return kept;
  const found = quickest(w, seeds(w, ride.from), ride.to);
  if (found === null) throw new Error(`no way to node ${ride.to}`);
  const items: (Bit | "turn")[] = [];
  // Tiles driven since it set off moving: sent elsewhere too fast to slow for a corner just ahead, it stands and turns there.
  let gone = ride.from.speed > 0 ? 0 : Infinity;
  const add = (bit: Bit | "turn"): void => {
    const last = items.at(-1);
    const was = last === undefined ? ride.from.heading : last === "turn" ? null : headingOf(last, true);
    if (bit === "turn" || was === null || Math.abs(wrap(headingOf(bit, false) - was)) < STRAIGHT) {
      gone = bit === "turn" ? Infinity : gone + bit.len;
      return void items.push(bit);
    }
    const round = last === undefined || last === "turn" ? null : corner(last, bit, squareAt(w, last));
    const arc = round?.find((x) => x.on === null);
    const into = gone - (last === undefined || last === "turn" ? 0 : last.len) + (round?.[0]?.on ? round[0].len : 0);
    if (round === null || (arc !== undefined && ride.from.speed ** 2 - 2 * BRAKE * into > arc.top ** 2)) {
      [gone] = [Infinity];
      return void items.push("turn", bit);
    }
    gone += round.reduce((n, x) => n + x.len, 0) - (last === undefined || last === "turn" ? 0 : last.len);
    items.splice(-1, 1, ...round);
  };
  found.seed.bits.forEach(add);
  for (const half of found.halves) {
    const len = graphOf(w).ends[half >> 1]?.len ?? 0;
    stretch(w, half >> 1, (half & 1) * len, (1 - (half & 1)) * len).forEach(add);
  }
  const plan: Plan = { bits: [], at: [], steps: [], times: [], edges: found.halves.map((h) => h >> 1) };
  let [s, v0, heading, from, s0] = [0, ride.from.speed, ride.from.heading, 0, 0];
  const close = (): void => {
    run(plan.bits.slice(from), v0, s0, plan.steps);
    const last = plan.bits.at(-1);
    [v0, from, s0, heading] = [0, plan.bits.length, s, last === undefined ? heading : headingOf(last, true)];
  };
  items.forEach((item, k) => {
    if (item !== "turn") return void (plan.at.push(s), plan.bits.push(item), (s += item.len));
    close();
    const next = items[k + 1];
    const dh = next === undefined || next === "turn" ? 0 : wrap(headingOf(next, false) - heading);
    plan.steps.push({ s0: s, h0: heading, dh, dur: Math.abs(dh) / PIVOT });
    heading += dh;
  });
  close();
  plan.steps.reduce((t, step) => (plan.times.push(t), t + step.dur), 0);
  PLANS.set(ride, plan);
  return plan;
}

/** The last index whose value is at or before `x` (few: a ride's steps and pieces). */
const before = (xs: readonly number[], x: number): number =>
  Math.max(
    0,
    xs.findLastIndex((v) => v <= x),
  );

/** A ride at `now` on the caller's clock: seconds left, how far along its way and how fast, the bit it is on and how far along it, its heading. */
function moment(w: World, ride: Ride, now: number) {
  const p = planOf(w, ride);
  const end = (p.times.at(-1) ?? 0) + (p.steps.at(-1)?.dur ?? 0);
  // Asked for at the second it told, on a clock that adds the second it left, it has arrived.
  const t = end - (now - ride.left) < 1e-9 ? end : Math.max(0, now - ride.left);
  const n = before(p.times, t);
  const [step, dt] = [p.steps[n], Math.min(t - (p.times[n] ?? 0), p.steps[n]?.dur ?? 0)];
  const turn = step !== undefined && "dh" in step ? step : null;
  const move = step !== undefined && "d" in step ? step : null;
  const s = turn?.s0 ?? (move === null ? 0 : move.s0 + Math.min(move.d, move.v0 * dt + 0.5 * move.a * dt * dt));
  // Moving onto the end of a bit, it is still on that bit, not on the next (which may set off the other way).
  const k = move === null ? before(p.at, s) : Math.max(before(p.at, move.s0), before(p.at, s - 1e-9));
  const [bit, u] = [p.bits[k], Math.min(s - (p.at[k] ?? 0), p.bits[k]?.len ?? 0)];
  const onWay = bit === undefined ? ride.from.heading : point(bit.p, u).heading;
  const heading = turn === null ? onWay : turn.h0 + (turn.dh * dt) / (turn.dur || 1);
  return { p, left: end - t, s, speed: move === null ? 0 : move.v0 + move.a * dt, bit, k, u, heading: wrap(heading) };
}

/** How long a ride takes, in seconds: what a player is told. */
export const seconds = (w: World, ride: Ride): number => moment(w, ride, -Infinity).left;

/** How many times a ride stands mid-way to turn where it cannot round a corner (none at its ends). */
export const stands = (w: World, ride: Ride): number => {
  const p = planOf(w, ride);
  const end = p.at.at(-1) === undefined ? 0 : (p.at.at(-1) ?? 0) + (p.bits.at(-1)?.len ?? 0);
  return p.steps.filter((x) => "dh" in x && x.dur > 0 && x.s0 > 0 && x.s0 < end).length;
};

/** The edges a ride drives after the one it leaves along, in order. */
export const edgesOf = (w: World, ride: Ride): readonly number[] => planOf(w, ride).edges;

/** The trap on a ride at second `now` of the caller's clock. */
export function seen(w: World, ride: Ride, now: number): Seen {
  const m = moment(w, ride, now);
  const node = w.nodes[ride.to] ?? { x: NaN, y: NaN };
  const at = m.left === 0 || m.bit === undefined ? node : point(m.bit.p, m.u);
  return { x: at.x, y: at.y, heading: m.heading, speed: m.left === 0 ? 0 : m.speed, wheel: m.s, arrived: m.left === 0 };
}

/** The last place in a rising list at or before `x` (the first at least), making nothing. */
function lastAt(xs: readonly number[], x: number): number {
  let k = xs.length - 1;
  while (k > 0 && (xs[k] ?? 0) > x) k--;
  return Math.max(0, k);
}

/**
 * The trap on a ride at second `now`, as `seen`, written into `out` and making nothing new: for a page drawing many
 * members' traps each frame. The ride's plan is made once and kept with it.
 */
export function seenInto(w: World, ride: Ride, now: number, out: Seen): Seen {
  const p = planOf(w, ride);
  const last = p.steps[p.steps.length - 1];
  const end = (p.times[p.times.length - 1] ?? 0) + (last?.dur ?? 0);
  const t = end - (now - ride.left) < 1e-9 ? end : Math.max(0, now - ride.left);
  const n = lastAt(p.times, t);
  const step = p.steps[n];
  const dt = Math.min(t - (p.times[n] ?? 0), step?.dur ?? 0);
  const turn = step !== undefined && "dh" in step ? step : null;
  const move = step !== undefined && "d" in step ? step : null;
  const s = turn?.s0 ?? (move === null ? 0 : move.s0 + Math.min(move.d, move.v0 * dt + 0.5 * move.a * dt * dt));
  const k = move === null ? lastAt(p.at, s) : Math.max(lastAt(p.at, move.s0), lastAt(p.at, s - 1e-9));
  const bit = p.bits[k];
  const left = end - t;
  // Where the bit has it, `u` along it (held to its ends, as `point`), and the way it heads there.
  let x = NaN;
  let y = NaN;
  let onWay = ride.from.heading;
  if (bit !== undefined) {
    const u = Math.max(0, Math.min(s - (p.at[k] ?? 0), bit.len, pieceLength(bit.p)));
    if ("line" in bit.p) {
      const l = bit.p.line;
      const len = Math.hypot(l[2] - l[0], l[3] - l[1]) || 1;
      x = l[0] + ((l[2] - l[0]) * u) / len;
      y = l[1] + ((l[3] - l[1]) * u) / len;
      onWay = Math.atan2(l[3] - l[1], l[2] - l[0]);
    } else {
      const c = bit.p.arc;
      const turned = Math.sign(c[4] - c[3]);
      const a = c[3] + (turned * u) / c[2];
      x = c[0] + c[2] * Math.cos(a);
      y = c[1] + c[2] * Math.sin(a);
      onWay = a + (turned * Math.PI) / 2;
    }
  }
  if (left === 0 || bit === undefined) {
    x = w.nodes[ride.to]?.x ?? NaN;
    y = w.nodes[ride.to]?.y ?? NaN;
  }
  out.x = x;
  out.y = y;
  out.heading = wrap(turn === null ? onWay : turn.h0 + (turn.dh * dt) / (turn.dur || 1));
  out.speed = left === 0 || move === null ? 0 : move.v0 + move.a * dt;
  out.wheel = s;
  out.arrived = left === 0;
  return out;
}

/** Where a ride has its trap at second `now`, to leave from again: on its way, at its pace. */
export function leaveAt(w: World, ride: Ride, now: number): From {
  const { bit, p, k, u, speed, heading } = moment(w, ride, now);
  const next = p.bits[k + 1];
  if (bit === undefined) return { ...ride.from, speed: 0, heading };
  if (bit.on !== null) {
    const { edge, e0, e1 } = bit.on;
    return { edge, s: e0 + ((e1 - e0) * u) / bit.len, dir: e1 > e0 ? 1 : -1, speed, heading };
  }
  if (next?.on == null) throw new Error("a corner with no way after it");
  const lead = bit.len - u > 1e-9 ? { lead: cut(bit.p, u, bit.len) } : {};
  return { edge: next.on.edge, s: next.on.e0, dir: next.on.e1 > next.on.e0 ? 1 : -1, speed, heading, ...lead };
}

/** Go to node `to` at second `now`: from standing at a node, or from wherever a ride has the trap by then. */
export function go(w: World, from: number | Ride, to: number, now: number): Ride {
  if (typeof from !== "number") return { from: leaveAt(w, from, now), to, left: now };
  const i = graphOf(w).at[from]?.[0] ?? -1;
  const [d, a] = [drive(w, i, from), w.edges[i]?.a === from];
  return { from: { edge: i, s: a ? 0 : d.len, dir: a ? 1 : -1, speed: 0, heading: d.h0 }, to, left: now };
}
