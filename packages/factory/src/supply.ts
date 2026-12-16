import { BURNS } from "./burns.ts";
import { drawOf } from "./clocks.ts";
import { heatGiven } from "./heat.ts";
/**
 * The yard's power book: where its power comes from and goes, counted once from what stands, as every
 * screen says it. What gives power is counted by kind, by how it gives (`kinds/`): what gives it
 * steadily where power reaches it (a waterwheel, by `Hooks.steady`), and what burns for it (a
 * boiler, by `KindDef.burns`), each at its own kind's power.
 */
import { RULES } from "./kinds/list.ts";
import { litAt, litOf } from "./power.ts";
import { OWN } from "./sizes.ts";
import { ALL_KINDS, DRAW, GENERATOR, GIVES, type Kind, NONE, POWER } from "./tables.ts";
import { floorPace, KIT, type Power, power, rewire } from "./wire.ts";
import type { Yard } from "./yard.ts";

/** What stands of a kind that draws power: how many where power reaches and where it does not, the power those in reach draw, and the least and most one of them draws at its grade where power reaches it. */
export interface KindPower {
  readonly kind: Kind;
  readonly lit: number;
  readonly dark: number;
  readonly drawn: number;
  readonly each: readonly [number, number];
}

/**
 * What stands of a kind that gives power, and what it gives now: whether it burns for it; how many
 * give it now (turning, burning); how many stand giving none, a steady one not turning or out of
 * reach and a burning one in reach gone cold; the burning ones out of reach; and the power given,
 * by the kind's own power (`KindInfo.gives`).
 */
export interface KindGives {
  readonly kind: Kind;
  readonly burns: boolean;
  readonly giving: number;
  readonly idle: number;
  readonly dark: number;
  readonly gives: number;
}

/**
 * Where a yard's power comes from and goes, as every screen says it: what the depot gives; each kind
 * that gives power, as `KindGives` says, for each kind of which something stands; and each kind that
 * draws, as `KindPower` says. The kinds' power drawn adds up to `demand`, and what the depot and
 * every kind gives to `supply`.
 */
export interface PowerSummary extends Power {
  readonly depot: number;
  readonly gives: readonly KindGives[];
  readonly draws: readonly KindPower[];
}

/** The kinds that draw power, in the tables' order. */
const DRAWS: readonly Kind[] = ALL_KINDS.filter((k) => (DRAW[k] ?? 0) > 0);
/** The kinds that give power steadily where power reaches them, those that burn for it, and the generator, in the tables' order. */
const GIVERS: readonly Kind[] = ALL_KINDS.filter(
  (k) => RULES[k]?.steady !== null || BURNS[k] !== null || k === GENERATOR,
);

export function powerSummary(y: Yard): PowerSummary {
  if (y.inside) return powerSummary(y.inside.yard);
  const p = power(y);
  const ground = localPower(y);
  if (!y.factories.size) return { ...p, depot: y.open.depot, ...ground };
  const draws = new Map(ground.draws.map((d) => [d.kind, d]));
  const gives = new Map(ground.gives.map((g) => [g.kind, g]));
  for (const f of y.factories.values()) {
    const pace = floorPace(f);
    const floor = localPower(f.floor);
    for (const d of floor.draws) {
      const was = draws.get(d.kind);
      const least = d.each[0] * pace,
        most = d.each[1] * pace;
      const before = was?.each[0] ?? 0;
      draws.set(d.kind, {
        kind: d.kind,
        lit: (was?.lit ?? 0) + (pace ? d.lit : 0),
        dark: (was?.dark ?? 0) + d.dark + (pace ? 0 : d.lit),
        drawn: (was?.drawn ?? 0) + d.drawn * pace,
        each: [least && before ? Math.min(least, before) : least || before, Math.max(was?.each[1] ?? 0, most)],
      });
    }
    for (const g of floor.gives) {
      const was = gives.get(g.kind);
      gives.set(g.kind, {
        kind: g.kind,
        burns: g.burns,
        giving: (was?.giving ?? 0) + (pace ? g.giving : 0),
        idle: (was?.idle ?? 0) + g.idle + (pace ? 0 : g.giving),
        dark: (was?.dark ?? 0) + g.dark,
        gives: (was?.gives ?? 0) + g.gives * pace,
      });
    }
  }
  return { ...p, depot: y.open.depot, draws: [...draws.values()], gives: [...gives.values()] };
}

function localPower(y: Yard): Pick<PowerSummary, "gives" | "draws"> {
  const wire = y.wire ?? rewire(y);
  const t = tally(y);
  // A burner with a clock, by whether it gave at the last tick and what (`Paced.gave`); the rest of
  // what the supply has beyond what is always there, what burned of those with none.
  const { fired, gives: firedGives, gave } = wire.paced;
  const [clocked, given] = [new Float64Array(ALL_KINDS.length), new Float64Array(ALL_KINDS.length)];
  let byClocks = 0;
  for (let b = 0; b < fired.length; b++) {
    if (gave[b] !== 1) continue;
    const k = y.kind[fired[b] ?? 0] ?? NONE;
    clocked[k] = of(clocked, k) + 1;
    given[k] = of(given, k) + (firedGives[b] ?? 0);
    byClocks += firedGives[b] ?? 0;
  }
  // A generator gives the heat it took (`heat.ts`): counted as its own, never as burners'.
  const heat = heatGiven(y, wire.heat);
  let taking = 0;
  for (let g = 0; g < wire.heat.generators.length; g++)
    if ((y.holders.fuel[KIT.holderOf(y, wire.heat.generators[g] ?? 0)] ?? 0) > 0) taking++;
  const burnt = burntBy(t, y.supply - wire.steady - byClocks - heat);
  return {
    gives: GIVERS.filter((k) => of(t.lit, k) + of(t.dark, k) > 0).map((k) => {
      // One out of reach is idle; one in reach with no heat to take is neither.
      if (k === GENERATOR)
        return { kind: k, burns: false, giving: taking, idle: of(t.dark, k), dark: 0, gives: heat / POWER };
      const burns = BURNS[k] !== null;
      const giving = burns ? of(burnt, k) + of(clocked, k) : of(t.giving, k);
      return {
        kind: k,
        burns,
        giving,
        // A steady one out of reach is idle with those not turning; a burning one out of reach is apart.
        idle: (burns ? of(t.lit, k) : of(t.lit, k) + of(t.dark, k)) - giving,
        dark: burns ? of(t.dark, k) : 0,
        gives: burns ? of(burnt, k) * (GIVES[k] ?? 0) + of(given, k) / POWER : giving * (GIVES[k] ?? 0),
      };
    }),
    draws: DRAWS.filter((k) => of(t.lit, k) + of(t.dark, k) > 0).map((k) => ({
      kind: k,
      lit: of(t.lit, k),
      dark: of(t.dark, k),
      drawn: of(t.drawn, k) / POWER,
      each: [of(t.least, k) / POWER, of(t.most, k) / POWER],
    })),
  };
}

/**
 * How many of each kind that burns with no clock burned at the last tick, of those in reach
 * (`Tally.plain`), from `beyond`, the power in thousandths that their burning gave. Where one kind
 * burns, that tells how many. Where several do, each still burning burned, and the rest of `beyond`
 * was given by pieces that burned their last, counted from the kind that gives most.
 */
function burntBy(t: Tally, beyond: number): Float64Array {
  const out = new Float64Array(ALL_KINDS.length);
  const kinds = ALL_KINDS.filter((k) => BURNS[k] && of(t.plain, k) > 0).toSorted(
    (a, b) => (BURNS[b]?.gives ?? 0) - (BURNS[a]?.gives ?? 0),
  );
  const [only] = kinds;
  if (kinds.length === 1 && only !== undefined) {
    const gives = BURNS[only]?.gives ?? 0;
    out[only] = gives > 0 ? Math.min(of(t.plain, only), Math.max(0, Math.round(beyond / gives))) : 0;
    return out;
  }
  let left = beyond;
  for (const k of kinds) {
    out[k] = Math.min(of(t.plain, k), of(t.fuelled, k));
    left -= of(out, k) * (BURNS[k]?.gives ?? 0);
  }
  for (const k of kinds) {
    const gives = BURNS[k]?.gives ?? 0;
    const more = gives > 0 ? Math.min(of(t.plain, k) - of(out, k), Math.max(0, Math.floor(left / gives))) : 0;
    out[k] = of(out, k) + more;
    left -= more * gives;
  }
  return out;
}

/** A kind's count in a tally. */
const of = (a: Float64Array, k: number): number => a[k] ?? 0;

/**
 * One walk over what stands, of each kind (by its number): how many in reach of power and not, what
 * those in reach draw and the least and most one draws, in thousandths; of what gives power steadily,
 * how many give it now; of what burns for it with no clock, how many in reach, and of those how many
 * still have fuel. Each a 64-bit float, which holds every whole number to 2^53: a yard a million times
 * today's largest, clocked at 250%, draws under 2^53 thousandths.
 */
interface Tally {
  readonly lit: Float64Array;
  readonly dark: Float64Array;
  readonly drawn: Float64Array;
  readonly least: Float64Array;
  readonly most: Float64Array;
  readonly giving: Float64Array;
  readonly plain: Float64Array;
  readonly fuelled: Float64Array;
}

function tally(y: Yard): Tally {
  const lit = litOf(y);
  const n = ALL_KINDS.length;
  const t: Tally = {
    lit: new Float64Array(n),
    dark: new Float64Array(n),
    drawn: new Float64Array(n),
    least: new Float64Array(n),
    most: new Float64Array(n),
    giving: new Float64Array(n),
    plain: new Float64Array(n),
    fuelled: new Float64Array(n),
  };
  for (let i = 0; i < y.kind.length; i++) {
    const k = y.kind[i] ?? NONE;
    // A piece of more than one tile counts once, by its own tile, in reach if any of its tiles is.
    if (k === NONE || (y.part[i] !== 0 && y.part[i] !== OWN)) continue;
    const reached = y.part[i] === 0 ? lit[i] === 1 : litAt(y, i);
    const counts = reached ? t.lit : t.dark;
    counts[k] = of(counts, k) + 1;
    givers(t, y, i, k, reached);
    const d = drawOf(y, i);
    if (!reached) continue;
    t.drawn[k] = of(t.drawn, k) + d;
    if (d > 0) widen(t, k, d);
  }
  return t;
}

/** Counts in a piece in reach that gives power: one that gives it steadily and gives it now; one that burns for it with no clock, and has fuel. */
function givers(t: Tally, y: Yard, i: number, k: number, reached: boolean): void {
  if (!reached) return;
  const steady = RULES[k]?.steady ?? null;
  if (steady !== null && steady(KIT, y, i) > 0) t.giving[k] = of(t.giving, k) + 1;
  const r = KIT.holderOf(y, i);
  if (!BURNS[k] || (y.holders.den[r] ?? 0) !== 0) return;
  t.plain[k] = of(t.plain, k) + 1;
  if ((y.holders.fuel[r] ?? 0) > 0) t.fuelled[k] = of(t.fuelled, k) + 1;
}

/** Takes in what one piece of a kind draws: the least and the most one of the kind draws. */
function widen(t: Tally, k: number, d: number): void {
  if (of(t.least, k) === 0 || d < of(t.least, k)) t.least[k] = d;
  if (d > of(t.most, k)) t.most[k] = d;
}
