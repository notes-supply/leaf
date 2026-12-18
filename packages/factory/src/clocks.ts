/**
 * A piece's clock: how fast a machine, gatherer or burner runs against its grade, from 1% to 250%.
 * Lines have none. What it makes, and what a burner burns and gives, is linear with it; what a piece
 * draws is Satisfactory's curve, its draw times the clock to the power log2(2.5) (twice the output
 * costs 2.5 times the power, half of it 40%).
 *
 * Exact, never rounded: a clock is a fraction in its lowest terms (`Clock`), as the page makes it of
 * what a player types (37.5 a minute, 100/3 percent). It is the piece's holder row's (`Holders.num`,
 * `den`), `den` 0 for none, which is 100%. The tick lists a clocked piece apart and runs it after the
 * rest (`tick.ts`): each tick it works it earns its unclocked tick's work times `num`, in units of
 * `1/den`, on top of what it carried, does the whole units and carries the rest (`Holders.carry`), so a
 * set rate holds over any number of ticks with no drift.
 *
 * Bounds: `den` at most `DEN_MOST`, a hundred million, so `num` at most 250 million. The largest
 * number the rules make of a clock is a powerhouse's power at 250% before it is divided (600,000 ×
 * 250 million, 1.5e14), sixty times inside the integers a double holds exactly (9.0e15); the tick's
 * largest is an assembler's earning at 250% (5 × 9 × 250 million, 1.1e10). Every division of whole
 * numbers below 2^53 rounds down exactly, alike in every engine, so no floating-point function
 * decides a rule: the curve is a table pinned at each whole percent (`CURVE`, checked against the
 * formula in `clocks.test.ts`), and between two whole percents it goes straight, in whole numbers.
 *
 * Overclock slots: a yard has some (`Open.slots`, what its player has unlocked), and a clock past 100%
 * uses one for each 50 points past 100% begun (`slotsFor`). Setting clocks is refused whole when it
 * would use more than are free; lowering a clock, taking the piece away or undoing frees them at once,
 * for the count is taken of the pieces as they stand.
 */
import { BURNS } from "./burns.ts";
import { joinedTiles } from "./joined.ts";
import { RULES } from "./kinds/list.ts";
import { pieceOf } from "./sizes.ts";
import {
  ALL_GOALS,
  ALL_KINDS,
  BOX,
  drawnAt,
  type Goal,
  GOALS,
  HALF_POWER,
  isFactory,
  isGraded,
  NONE,
} from "./tables.ts";
import { changed, holderOf, type Holders, type Yard } from "./yard.ts";

/** A clock as a fraction of 100%, in its lowest terms: 1/1 is 100%, which no piece keeps. */
export interface Clock {
  readonly n: number;
  readonly d: number;
}

/** The largest denominator a clock has, in its lowest terms. */
export const DEN_MOST = 100_000_000;
/** The least and the most a clock is, in percent, and the points past 100% one overclock slot gives. */
export const CLOCK_LEAST = 1;
export const CLOCK_MOST = 250;
export const SLOT_POINTS = 50;

/** Whether a kind has a clock: one that works at its grade's pace, or burns for power. */
const CLOCKS = Uint8Array.from(ALL_KINDS, (k) =>
  isFactory(k) || (RULES[k]?.work !== null && isGraded(k)) || BURNS[k] !== null ? 1 : 0,
);
export const hasClock = (k: number): boolean => CLOCKS[k] === 1;

/** The greatest whole number both divide by. */
function gcd(a: number, b: number): number {
  while (b !== 0) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

/** A fraction as a clock, in its lowest terms: null for one that is not, below 1% or past 250%, or past the bounds. */
export function asClock(n: unknown, d: unknown): Clock | null {
  if (typeof n !== "number" || typeof d !== "number" || !Number.isSafeInteger(n) || !Number.isSafeInteger(d))
    return null;
  if (n < 1 || d < 1) return null;
  const g = gcd(n, d);
  const c = { n: n / g, d: d / g };
  return c.d <= DEN_MOST && c.n * 100 >= c.d * CLOCK_LEAST && c.n * 100 <= c.d * CLOCK_MOST ? c : null;
}

/** A clock as a record has it, `{ n, d }`: null for none, or for one that is not (`asClock`). */
export const clockIn = (v: unknown): Clock | null =>
  typeof v === "object" && v !== null && "n" in v && "d" in v ? asClock(v.n, v.d) : null;

/** Whether a clock is 100%. */
export const isFull = (c: Clock): boolean => c.n === c.d;
/** 100%, as no piece keeps it. */
const FULL: Clock = { n: 1, d: 1 };
/** Whether two clocks are the same, null for 100%: each is in its lowest terms. */
export function sameClock(a: Clock | null, b: Clock | null): boolean {
  const [x, z] = [a ?? FULL, b ?? FULL];
  return x.n === z.n && x.d === z.d;
}

/** The clock of a holder's row, or null for none: 100%. */
export const clockAt = (h: Holders, r: number): Clock | null =>
  r < 0 || (h.den[r] ?? 0) === 0 ? null : { n: h.num[r] ?? 0, d: h.den[r] ?? 1 };

/**
 * Sets the clock of the piece on its own tile `i`, null or 100% for none, and keeps what it carries:
 * no command makes or loses it but by rounding, which goes against the player. One that works carries
 * work earned past whole units (`Holders.carry`), turned into the new clock's units, rounded down.
 * One that burns has fuel left (whole ticks, less what it has burned of one), turned into the new
 * clock's units rounded down, and kept as whole ticks again (`tick.ts`'s `fire`). The products pass
 * 2^53 at the largest denominators, so they are worked out exactly in big integers: a command, not a tick.
 */
export function setClock(y: Yard, i: number, c: Clock | null): void {
  const h = y.holders;
  const r = holderOf(y, i);
  const next = c === null || isFull(c) ? null : c;
  if (r < 0 || sameClock(clockAt(h, r), next)) return;
  const [was, to] = [BigInt(h.den[r] || 1), BigInt(next?.d ?? 1)];
  if (BURNS[y.kind[i] ?? NONE]) {
    const left = ((BigInt(h.fuel[r] ?? 0) * was - BigInt(h.carry[r] ?? 0)) * to) / was;
    const ticks = (left + to - 1n) / to;
    h.fuel[r] = Number(ticks);
    h.carry[r] = Number(ticks * to - left);
  } else h.carry[r] = Number((BigInt(h.carry[r] ?? 0) * to) / was);
  h.num[r] = next?.n ?? 0;
  h.den[r] = next?.d ?? 0;
}

/** The overclock slots a clock uses: one for each 50 points past 100% begun. */
export const slotsFor = (c: Clock | null): number =>
  c && c.n > c.d ? Math.ceil((100 * (c.n - c.d)) / (SLOT_POINTS * c.d)) : 0;

/** The overclock slots a yard's pieces use, as they stand. */
export function slotsUsed(y: Yard): number {
  const parent = y.inside?.yard ?? y;
  let used = ownSlots(parent);
  for (const f of parent.factories.values()) used += ownSlots(f.floor);
  return used;
}

function ownSlots(y: Yard): number {
  const h = y.holders;
  let used = 0;
  for (let r = 0; r < h.size; r++) used += slotsFor(clockAt(h, r));
  return used;
}

/**
 * Satisfactory's curve at each whole percent from 0 to 250, in millionths: round(10^6 × (p / 100) ^
 * log2(2.5)). Pinned, so that no engine's last bit of a power decides a draw.
 */
const CURVE: readonly number[] = [
  0, 2271, 5677, 9702, 14191, 19060, 24255, 29737, 35478, 41456, 47651, 54049, 60638, 67406, 74343, 81443, 88696, 96097,
  103639, 111318, 119127, 127064, 135123, 143301, 151595, 160000, 168514, 177135, 185859, 194683, 203607, 212626,
  221740, 230946, 240242, 249627, 259098, 268654, 278294, 288016, 297819, 307700, 317660, 327696, 337808, 347994,
  358253, 368584, 378987, 389459, 400000, 410609, 421286, 432029, 442837, 453710, 464647, 475646, 486708, 497832,
  509017, 520261, 531565, 542928, 554350, 565829, 577364, 588957, 600605, 612308, 624066, 635879, 647745, 659664,
  671636, 683660, 695735, 707862, 720040, 732269, 744547, 756874, 769251, 781677, 794150, 806672, 819241, 831857,
  844520, 857230, 869985, 882786, 895633, 908525, 921461, 934442, 947466, 960535, 973647, 986802, 1000000, 1013241,
  1026523, 1039848, 1053215, 1066622, 1080072, 1093562, 1107092, 1120663, 1134274, 1147926, 1161616, 1175346, 1189116,
  1202924, 1216771, 1230656, 1244580, 1258542, 1272541, 1286579, 1300653, 1314765, 1328914, 1343099, 1357321, 1371580,
  1385874, 1400205, 1414572, 1428974, 1443411, 1457884, 1472392, 1486935, 1501512, 1516124, 1530771, 1545451, 1560166,
  1574914, 1589697, 1604512, 1619362, 1634244, 1649159, 1664108, 1679089, 1694103, 1709149, 1724228, 1739339, 1754481,
  1769656, 1784863, 1800101, 1815370, 1830671, 1846003, 1861367, 1876761, 1892186, 1907641, 1923128, 1938644, 1954191,
  1969768, 1985376, 2001013, 2016680, 2032376, 2048102, 2063858, 2079643, 2095457, 2111301, 2127173, 2143074, 2159004,
  2174963, 2190950, 2206966, 2223010, 2239083, 2255183, 2271312, 2287468, 2303652, 2319865, 2336104, 2352371, 2368666,
  2384988, 2401337, 2417714, 2434117, 2450548, 2467005, 2483489, 2500000, 2516537, 2533101, 2549692, 2566308, 2582951,
  2599620, 2616315, 2633036, 2649783, 2666556, 2683355, 2700179, 2717029, 2733904, 2750805, 2767731, 2784682, 2801658,
  2818660, 2835686, 2852738, 2869814, 2886915, 2904041, 2921191, 2938366, 2955565, 2972789, 2990037, 3007310, 3024607,
  3041927, 3059272, 3076641, 3094034, 3111450, 3128891, 3146355, 3163842, 3181353, 3198888, 3216446, 3234028, 3251633,
  3269261, 3286912, 3304587, 3322284, 3340004, 3357748,
];
const MILLION = 1_000_000;

/** The curve at a clock, in millionths: at its whole percent, and as far on to the next as it is past it. */
export function curveAt(c: Clock): number {
  const p = Math.floor((100 * c.n) / c.d);
  const past = 100 * c.n - p * c.d;
  const at = CURVE[p] ?? 0;
  return past === 0 ? at : at + Math.floor((((CURVE[p + 1] ?? at) - at) * past) / c.d);
}

/** What a piece that draws `base` at 100% draws at a clock, in the same thousandths: on the curve, rounded down; its own at none. */
export const drawAt = (base: number, c: Clock | null): number =>
  c === null ? base : Math.floor((base * curveAt(c)) / MILLION);

/** What the piece on its own tile `i` draws where power reaches it, in thousandths of a power: its grade's draw, on its clock's curve. */
export const drawOf = (y: Yard, i: number): number =>
  drawAt(
    y.kind[i] === BOX ? (y.boxes.get(i)?.pace?.draw ?? 0) : drawnAt(y.kind[i] ?? NONE, y.grade[i] ?? 0),
    clockAt(y.holders, holderOf(y, i)),
  );

/** What a burner that gives `gives` a tick gives at a clock: as much times the clock, rounded down to the thousandth. */
export const givesAt = (gives: number, c: Clock): number => Math.floor((gives * c.n) / c.d);

/** The goal that opens clocks below 100% (`underclock`), or above it (`overclock`), for a card to name it: null while none does. */
export const clockOpenedBy = (flag: "underclock" | "overclock"): Goal | null =>
  ALL_GOALS.find((g) => GOALS[g]?.unlocks[flag] === true) ?? null;

/**
 * Why a yard may not set the pieces on some tiles to a clock, or nothing if it may: refused whole
 * when it would use more overclock slots than the yard has. A yard using more than it has (a clock
 * kept from before what gave its slots changed) keeps that, and may lower it, never raise it.
 */
export const clocksRefusal = (y: Yard, tiles: readonly number[], c: Clock): string | null =>
  eachRefusal(
    y,
    clockedOn(y, tiles).map((i) => [i, c]),
  );

/**
 * Why a yard may not set pieces each to a clock of its own (`asked`: a piece's own tile and its
 * clock), or nothing if it may: the same rule as one clock for them all (`clocksRefusal`), counted
 * over what they would use together, so they are set whole or refused whole.
 */
export function eachRefusal(y: Yard, asked: readonly (readonly [number, Clock])[]): string | null {
  if (asked.length === 0) return "There is nothing here with a clock";
  if (asked.some(([i, c]) => (y.kind[i] === BOX || isFactory(y.kind[i] ?? NONE)) && c.n > c.d))
    return "A Modular Machine runs at 100% at most";
  const h = y.holders;
  if (asked.every(([i, c]) => sameClock(clockAt(h, holderOf(y, i)), c))) return "That is its clock already";
  const used = slotsUsed(y);
  const rest = used - asked.reduce((n, [i]) => n + slotsFor(clockAt(h, holderOf(y, i))), 0);
  const need = asked.reduce((n, [, c]) => n + slotsFor(c), 0);
  if (rest + need <= Math.max(y.open.slots, used)) return null;
  const free = Math.max(0, y.open.slots - rest);
  return `That uses ${need} overclock slot${need === 1 ? "" : "s"}. The yard has ${free} free`;
}

/**
 * The pieces with a clock among some tiles, each with the clock asked for its tile (`each`, in the
 * tiles' order), by its own tile, each once: null where a tile has no piece with a clock, or two
 * tiles name one piece.
 */
export function eachOn(y: Yard, tiles: readonly number[], each: readonly Clock[]): [number, Clock][] | null {
  const own = new Map<number, Clock>();
  for (const [k, t] of tiles.entries()) {
    const i = t >= 0 && t < y.kind.length ? pieceOf(y, t) : -1;
    const c = each[k];
    if (i < 0 || !c || !hasClock(y.kind[i] ?? NONE) || holderOf(y, i) < 0) return null;
    const g = y.joined.get(i);
    const prior = own.get(i);
    if (prior) {
      if (!g || !sameClock(prior, c)) return null;
    } else if (g) for (const tile of g.tiles) own.set(tile, c);
    else own.set(i, c);
  }
  return [...own];
}

/** The pieces with a clock on some tiles, each once, by its own tile. */
export function clockedOn(y: Yard, tiles: readonly number[]): number[] {
  const own = new Set<number>();
  for (const t of joinedTiles(y, tiles)) {
    const i = t >= 0 && t < y.kind.length ? pieceOf(y, t) : -1;
    if (i >= 0 && hasClock(y.kind[i] ?? NONE) && holderOf(y, i) >= 0) own.add(i);
  }
  return [...own];
}

/**
 * Puts back the clocks an Undo had (`history.ts`), each on a piece's own tile, judged on the yard as
 * it puts it back, not on each step on the way: first each that uses no more overclock slots than its
 * piece does now, then each that uses more, in order, while the yard's slots hold them. A yard past its
 * slots raises none, and a clock not put back stays as it is. One count of the slots for the whole Undo.
 */
export function restoreClocks(y: Yard, asked: readonly (readonly [number, Clock | null])[]): void {
  if (asked.length === 0) return;
  const h = y.holders;
  let used = slotsUsed(y);
  const raises: [number, Clock | null, number][] = [];
  for (const [i, c] of asked) {
    const more = slotsFor(c) - slotsFor(clockAt(h, holderOf(y, i)));
    if (more > 0) raises.push([i, c, more]);
    else {
      setClock(y, i, c);
      used += more;
    }
  }
  for (const [i, c, more] of raises)
    if (used + more <= y.open.slots) {
      setClock(y, i, c);
      used += more;
    }
  changed(y);
}

/** Sets the pieces with a clock on some tiles to it, all of them, once `clocksRefusal` has let it. */
export function setClocks(y: Yard, tiles: readonly number[], c: Clock): void {
  for (const i of clockedOn(y, tiles)) setClock(y, i, c);
  changed(y);
}

/** Sets pieces each to its own clock (`asked`: a piece's own tile and its clock), all of them, once `eachRefusal` has let it. */
export function setEach(y: Yard, asked: readonly (readonly [number, Clock])[]): void {
  for (const [i, c] of asked) setClock(y, i, c);
  changed(y);
}

/**
 * Gives pieces just stood, or stood over, the clocks they were stood with (a plan, a copy, Another;
 * null for 100%), in order, by the clock command's own rule, but never refused: a piece at its clock
 * already is left as it is, what it carries too; one going to 100%, or to no more overclock slots than
 * it uses, gets it; one going below 100% gets it where the yard has that unlocked; one going to more
 * slots, where the yard has that unlocked and the slots free. Any other runs at 100%. So a placement
 * never raises what the yard uses past its slots.
 */
export function placeClocks(y: Yard, asked: readonly (readonly [number, Clock | null])[]): void {
  const h = y.holders;
  let free = y.open.slots - slotsUsed(y);
  let moved = false;
  for (const [tile, asks] of asked) {
    const i = tile >= 0 && tile < y.kind.length ? pieceOf(y, tile) : -1;
    // A box runs at 100% at most: asked more, it runs at 100%.
    const c = (y.kind[i] === BOX || isFactory(y.kind[i] ?? NONE)) && asks !== null && asks.n > asks.d ? null : asks;
    const r = i < 0 || !hasClock(y.kind[i] ?? NONE) ? -1 : holderOf(y, i);
    const now = r < 0 ? null : clockAt(h, r);
    if (r < 0 || sameClock(now, c)) continue;
    const more = slotsFor(c) - slotsFor(now);
    const opened = c === null || isFull(c) || (c.n < c.d ? y.open.underclock : y.open.overclock);
    const to = opened && (more <= 0 || more <= free) ? c : null;
    free -= slotsFor(to) - slotsFor(now);
    setClock(y, i, to);
    moved = true;
  }
  if (moved) changed(y);
}

/**
 * A store of power as a yard keeps it: in halves, as every yard before the clock kept it, or with
 * `clocked` in thousandths, as a yard of version 27 does (`codec.ts`, `CLOCKED`).
 */
export const keptCharge = (charge: number, clocked: boolean): number => (clocked ? charge : charge / HALF_POWER);
/** A store of power read back as `keptCharge` keeps it, in thousandths; null for one that is not a whole number up to a billion halves. */
export function chargeOf(v: unknown, clocked: boolean): number | null {
  const most = clocked ? 1e9 * HALF_POWER : 1e9;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > most) return null;
  return clocked ? v : v * HALF_POWER;
}
