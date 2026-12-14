/**
 * Where a thing comes from, on its card: the parts it is made from and every machine that makes it,
 * what a mix of it is broken or distilled from and by what (by which way out, where each sends one
 * thing), what it is grown from and in what, what a charged cell is charged from and becomes, what a
 * rocket is launched with, or the gatherer and the plots it lies in.
 */
import {
  CHARGED,
  DEPOT,
  DEPOT_SCALE_TIER,
  DEPOT_SHARE,
  DEPOT_SHARES,
  GATHERING,
  gathers,
  GROW_OF,
  isRaw,
  type Item,
  type Kind,
  loadHolds,
  makersOf,
  makes,
  MIX_OF,
  mixPerMinute,
  mixShare,
  outsAs,
  RECIPE,
  ROCKET_OF,
  UNPACKER,
} from "@sequoia-leaf/factory";
import type { Description, Entry, Row } from "@sequoia-leaf/kit/card.ts";
import { exact, perMinute, tilesText, whole } from "@sequoia-leaf/kit/say.ts";

import type { ItemPrint } from "./cards.ts";
import { itemRef, machineMention, machineRef, plotRef, tierRef } from "./refs.ts";

/** Step belongs to the good, even when two recipes reach it in different numbers of machines. */
export function stepCard(step: number, tier: number): Description {
  const share = tier < DEPOT_SCALE_TIER ? DEPOT_SHARE : (DEPOT_SHARES[step] ?? DEPOT_SHARE);
  const here = { ref: tierRef(tier), name: `tier ${tier}` };
  const depot = machineMention(DEPOT);
  return {
    name: `Step ${step}`,
    glance: "Goods from the ground start at 0. Higher steps take more work.",
    blocks: [
      { body: `At ${here.name}, the ${depot.name} pays ${exact(100 * share)}% of base worth on sales at this step.` },
    ],
    mentions: [here, depot],
  };
}

/** A machine that gives a thing of its mix, with how many one of grade 1 gives a minute, and the way out it leaves by where each sends one thing. */
function mixer(m: Kind, k: Item): Entry {
  const outs = outsAs(m, 0);
  const way = outs.findIndex((o) => o.only === k);
  return {
    ref: machineRef(m),
    note: perMinute(mixPerMinute(m, 1) * mixShare(m, k)),
    ...(way < 0 ? {} : { tag: `outlet ${way + 1}` }),
  };
}

/**
 * A thing's rows of where it comes from: what it is made from and in which machines, each with what
 * one of grade 1 makes a minute; for a thing a mix gives, what is broken or distilled for it and in
 * what, each with how many of it one of grade 1 gives a minute, first where its recipes only turn one
 * of the mix's things into another (creosote from pitch), and so for each mix that gives it, in the
 * order its machines are named (copper broken in a breaker, then smelted in a scrap smelter); for a load,
 * what it holds, what fills it and what opens it; or for a thing from the ground, who gathers it.
 */
export function madeRows(p: ItemPrint): Row[] {
  const k = p.item;
  const recipe = RECIPE[k];
  const mixes = [...new Set(p.makers.map((m) => MIX_OF[m]).filter((m) => m?.gives.includes(k)))];
  const mix = mixes[0];
  const mixers = p.makers.filter((m) => mixes.includes(MIX_OF[m]));
  const mixed: Row[] = mixes.flatMap((x): Row[] =>
    x
      ? [
          { label: x.madeFrom, things: [{ ref: itemRef(x.from) }] },
          { label: "In", things: mixers.filter((m) => MIX_OF[m] === x).map((m) => mixer(m, k)) },
        ]
      : [],
  );
  if (recipe) {
    const made: Row[] = [
      {
        label: "Made from",
        // A count only where it is more than 1.
        things: recipe.from.map((part, i) => ({
          ref: itemRef(part),
          ...((recipe.need[i] ?? 1) > 1 ? { count: `×${recipe.need[i]}` } : {}),
        })),
      },
      {
        label: "In",
        things: p.makers
          .filter((m) => !mixers.includes(m))
          .map((m) => ({ ref: machineRef(m), note: perMinute(makes(m, 1, recipe)) })),
      },
    ];
    return mix && recipe.from.every((part) => mix.gives.includes(part)) ? [...mixed, ...made] : [...made, ...mixed];
  }
  if (mix) return mixed;
  const holds = loadHolds(k);
  if (holds !== null) return loadRows(holds);
  if (!isRaw(k)) return launchRows(p);
  return [
    ...grownRows(p),
    { label: "Gathered by", things: [{ ref: machineRef(GATHERING), note: perMinute(gathers(p.item, 1)) }] },
  ];
}

/** For a load (`ItemInfo.holds`): what it holds and how many, the gatherer that fills it on a seam, and the unpacker that opens it. */
function loadRows(holds: { readonly thing: Item; readonly n: number }): Row[] {
  return [
    { label: "Holds", things: [{ ref: itemRef(holds.thing), count: `×${whole(holds.n)}` }] },
    { label: "Filled by", things: [{ ref: machineRef(GATHERING), note: "on a seam" }] },
    { label: "Opened by", things: [{ ref: machineRef(UNPACKER) }] },
  ];
}

/**
 * For a charged cell (tier 8): what a charger charges and in what, at grade 1, and what it becomes on
 * each beat; for a rocket, what a launch pad launches it with. Each names its machine before it is
 * researched. Nothing for any other thing.
 */
function launchRows(p: ItemPrint): Row[] {
  const k = p.item;
  const bar = CHARGED.bars.indexOf(k);
  if (bar >= 0) {
    const next = bar === 0 ? CHARGED.plain : (CHARGED.bars[bar - 1] ?? CHARGED.plain);
    return [
      { label: "Charged from", things: CHARGED.takes.map((n) => ({ ref: itemRef(n) })) },
      { label: "In", things: p.makers.map((m) => ({ ref: machineRef(m), note: perMinute(makes(m, 1, null)) })) },
      { label: `Every ${CHARGED.beat / 10} seconds it becomes`, things: [{ ref: itemRef(next) }] },
    ];
  }
  const r = ROCKET_OF[k] ? makersOf(k)[0] : undefined;
  if (!r) return [];
  return [
    {
      label: "Launched with",
      things: r.from.map((part, i) => ({ ref: itemRef(part), count: `×${whole(r.need[i] ?? 1)}` })),
    },
    { label: "From", things: p.makers.map((m) => ({ ref: machineRef(m) })) },
  ];
}

/**
 * For a thing a piece grows (star crystal): what it is grown from, and the kinds that grow it, each
 * with what one of grade 1 nets a minute, named before it is researched; nothing for any other.
 */
function grownRows(p: ItemPrint): Row[] {
  const plan = makersOf(p.item).find((r) => GROW_OF[r.by]);
  const grow = plan ? GROW_OF[plan.by] : null;
  if (!plan || !grow) return [];
  return [
    { label: "Grown from", things: grow.takes.map((n) => ({ ref: itemRef(n) })) },
    {
      label: "In",
      things: p.makers
        .filter((m) => GROW_OF[m])
        .map((m) => ({ ref: machineRef(m), note: perMinute(makes(m, 1, plan)) })),
    },
  ];
}

/** A long run of plots follows the things this goes into. */
export function depositRows(p: ItemPrint): Row[] {
  return p.found.length
    ? [
        {
          label: "Lies in",
          things: p.found.map(([plot, tiles, yours]) => ({
            ref: plotRef(plot),
            note: tilesText(tiles),
            ...(yours ? { lit: true, tag: "yours" } : {}),
          })),
        },
      ]
    : [];
}
