/** A plan is just the pieces and their settings, kept by the same codec as a whole-yard
 * blueprint. Revising it never changes a placed floor unless that floor was selected. */
import { at, build, type Dir, localStops, occupied, remove, type Spent } from "./build.ts";
import { placeClocks } from "./clocks.ts";
import type { Spec } from "./commands.ts";
import { DESIGNS_MOST } from "./content/machines.ts";
import { done, priced } from "./did.ts";
import { listOf, whole } from "./fields.ts";
import { factoryId, makeFactory, shellPrice } from "./floors.ts";
import { yardAt, yardsOf } from "./outposts.ts";
import { piecesAt, piecesOf, priceOf, printOf, stand } from "./pieces.ts";
import { cleanName } from "./printname.ts";
import { REASON } from "./reasons.ts";
import { isFactory, isKind, type Kind, KIND_INFO, MOST, NONE } from "./tables.ts";
import { everyTile, type YardPlan, yardPlan } from "./whole.ts";
import { type Factory, type FactoryPlan, type Yard } from "./yard.ts";

const positive = (v: unknown): v is number => whole(v, 0xffffffff) && v > 0;
export const savedFactory = (y: Yard, id: number): FactoryPlan | undefined => y.factoryPlans.find((p) => p.id === id);
export function factoryName(f: Factory): string {
  return savedFactory(f.yard, f.plan)?.name || KIND_INFO[f.yard.kind[f.tile] ?? NONE]?.name || "Modular Machine";
}
export function factoriesOf(y: Yard): Factory[] {
  return yardsOf(y)
    .flatMap((yard) => Array.from(yard.factories.values()))
    .toSorted((a, b) => factoryId(a) - factoryId(b));
}
export function floorPlan(f: Factory, name: string, revision: boolean): FactoryPlan | null {
  const kind = f.yard.kind[f.tile] ?? NONE;
  const pieces = piecesAt(f.floor, everyTile(f.floor));
  if (!pieces.length || !isKind(kind) || !isFactory(kind)) return null;
  const current = revision ? savedFactory(f.yard, f.plan) : undefined;
  return {
    walls: f.walls,
    id: current?.id ?? f.yard.factorySerial + 1,
    version: (current?.version ?? 0) + 1,
    kind,
    name: cleanName(name),
    print: printOf(pieces, true),
  };
}

/** Another picks up the line as it stands. Version zero addresses a placed machine, not a saved revision. */
export function anotherFactory(f: Factory): FactoryPlan | null {
  const plan = floorPlan(f, factoryName(f), false);
  return plan && { ...plan, id: factoryId(f), version: 0 };
}

interface Swap {
  readonly f: Factory;
  readonly changes: YardPlan;
}
export type FactoryQuote =
  | { readonly why: string; readonly price?: never }
  | {
      readonly why: null;
      readonly price: number;
      readonly swaps: readonly Swap[];
    };

/** A single preflight across the selected floors. Spare pieces may be spent only once. */
export function factoryQuote(y: Yard, plan: FactoryPlan, targets: readonly Factory[]): FactoryQuote {
  const spare = Uint8Array.from(y.spare);
  const swaps: Swap[] = [];
  let price = 0;
  const pieces = piecesOf(plan.print.pieces, plan.print.clocks);
  // Update floors freeing stops first. Quote and apply in the same order, including at the cap.
  const next = pieces.filter((p) => MOST[p.kind] === "stops").length;
  const floors = targets.map((f) => ({ f, before: localStops(f.floor) })).toSorted((a, b) => b.before - a.before);
  let stopDelta = 0;
  for (const { f, before } of floors) {
    if (f.yard.kind[f.tile] !== plan.kind) return { why: "Choose a layout that fits this machine" };
    if (f.walls !== plan.walls) return { why: "Choose a layout with the same floor dimensions" };
    const changes = yardPlan(f.floor, plan.print, pieces, spare, stopDelta);
    stopDelta += next - before;
    const why = changes.why.find((v) => v !== null);
    if (why) return { why };
    for (const p of changes.up) {
      if (occupied(f.floor, at(f.floor, p.x, p.y)))
        return { why: "Empty the piece at " + p.x + ", " + p.y + " first. It still has goods or work in progress." };
    }
    swaps.push({ f, changes });
    price += changes.price;
  }
  return { why: null, price, swaps };
}

function link(f: Factory, plan: FactoryPlan): void {
  f.plan = plan.id;
  f.version = plan.version;
}

function apply(swaps: readonly Swap[], plan: FactoryPlan): void {
  for (const { f, changes } of swaps) {
    const floor = f.floor;
    for (const p of changes.up) remove(floor, p.x, p.y);
    if (changes.stood.length) stand(floor, changes.stood, Infinity, false, undefined, false);
    placeClocks(floor, changes.clocks);
    link(f, plan);
  }
}

/** A dry quote for a new copy. No serial, goods or spare pieces change hands. */
export function factoryPrice(y: Yard, plan: FactoryPlan): number {
  if (y.inside) return 0;
  return shellPrice(y, plan.kind) + priceOf(y, piecesOf(plan.print.pieces, plan.print.clocks), true);
}

export function buildFactory(
  y: Yard,
  kind: Kind,
  x: number,
  z: number,
  dir: Dir,
  id: number,
  coins: number,
  version?: number,
  price?: number,
): Spent {
  const source = version === 0 ? yardAt(y.home ?? y, -id)?.inside : null;
  const plan = source && source.yard === y ? anotherFactory(source) : savedFactory(y, id);
  if (!plan || plan.kind !== kind || (version !== undefined && plan.version !== version))
    return { ok: false, why: "Choose the current layout for this machine" };
  if (y.inside) return { ok: false, why: "Modular Machines cannot go inside one another" };
  const trial = makeFactory(y, 0, kind, 0, plan.walls);
  const changes = yardPlan(trial.floor, plan.print);
  const why = changes.why.find((v) => v !== null);
  if (why) return { ok: false, why };
  if (price !== undefined && price !== shellPrice(y, kind) + changes.price) return { ok: false, why: priceMoved };
  if (coins < changes.price) return { ok: false, why: "Not enough Coins for the machines inside" };
  const shell = build(y, kind, x, z, dir, coins - changes.price, { interior: plan });
  if (!shell.ok) return shell;
  const f = y.factories.get(at(y, x, z));
  if (!f) throw new Error("Missing floor for a new Modular Machine");
  apply([{ f, changes }], plan);
  if (source) {
    f.plan = source.plan;
    f.version = source.version;
  }
  return { ok: true, cost: shell.cost + changes.price };
}

interface Asked {
  readonly price: number;
}
export interface FactoryCarries {
  saveFactory: Asked & { readonly name: string; readonly version: number; readonly update: readonly number[] };
  fitFactory: Asked & { readonly factory: number; readonly plan: number; readonly version: number };
  forgetFactory: { readonly plan: number; readonly version: number };
}
const priceIs = (price: unknown): price is number => typeof price === "number" && Number.isSafeInteger(price);
const priceMoved = "The cost changed. Check the layout again.";
const noPlan = "This layout has changed. Open the list again.";
const noFactory = "That Modular Machine has moved or been taken up";
const idOf = (v: unknown) => (positive(v) ? v : null);

export const FACTORY_COMMANDS: { readonly [D in keyof FactoryCarries]: Spec<D> } = {
  saveFactory: {
    refused: "cannot_save_factory",
    read(v) {
      const ids = listOf(v.update, 1024, idOf);
      return typeof v.name === "string" &&
        whole(v.version, 0xffffffff) &&
        priceIs(v.price) &&
        ids &&
        new Set(ids).size === ids.length
        ? { do: "saveFactory", name: cleanName(v.name), version: v.version, price: v.price, update: ids }
        : null;
    },
    write: ({ name, version, price, update }) => ({ name, version, price, update }),
    act(y, a, coins, no) {
      const f = y.inside;
      if (!f) return no("Step inside the Modular Machine first");
      const prior = a.version ? savedFactory(y, f.plan) : undefined;
      if (a.version && prior?.version !== a.version) return no(noPlan);
      if (!prior && y.factoryPlans.length >= DESIGNS_MOST) return no("Your saved layouts are full. Forget one first.");
      const plan = floorPlan(f, a.name, !!prior);
      if (!plan) return no("Build something on this floor first");
      const wanted = new Set(a.update);
      const others = prior
        ? factoriesOf(y).filter((o) => o !== f && o.plan === prior.id && wanted.has(factoryId(o)))
        : [];
      if (others.length !== a.update.length) return no(noFactory);
      const quote = factoryQuote(y, plan, others);
      if (quote.why !== null) return no(quote.why);
      if (quote.price !== a.price) return no(priceMoved);
      if (quote.price > coins) return no("Not enough Coins for the chosen copies");
      if (prior) y.factoryPlans[y.factoryPlans.indexOf(prior)] = plan;
      else {
        y.factorySerial++;
        y.factoryPlans.push(plan);
      }
      link(f, plan);
      apply(quote.swaps, plan);
      if (!others.length) return done();
      y.history = [];
      y.redo = [];
      return done(priced(y, quote.price, REASON.build));
    },
  },
  fitFactory: {
    refused: "cannot_fit_factory",
    read: (v) =>
      positive(v.factory) && positive(v.plan) && positive(v.version) && priceIs(v.price)
        ? { do: "fitFactory", factory: v.factory, plan: v.plan, version: v.version, price: v.price }
        : null,
    write: ({ factory, plan, version, price }) => ({ factory, plan, version, price }),
    act(y, a, coins, no) {
      const plan = savedFactory(y, a.plan);
      if (!plan || plan.version !== a.version) return no(noPlan);
      const f = factoriesOf(y).find((candidate) => factoryId(candidate) === a.factory);
      if (!f) return no(noFactory);
      const quote = factoryQuote(y, plan, [f]);
      if (quote.why !== null) return no(quote.why);
      if (quote.price !== a.price) return no(priceMoved);
      if (quote.price > coins) return no("Not enough Coins for this layout");
      apply(quote.swaps, plan);
      y.history = [];
      y.redo = [];
      return done(priced(y, quote.price, REASON.build));
    },
  },
  forgetFactory: {
    refused: "cannot_forget_factory",
    read: (v) =>
      positive(v.plan) && positive(v.version) ? { do: "forgetFactory", plan: v.plan, version: v.version } : null,
    write: ({ plan, version }) => ({ plan, version }),
    act(y, a, _coins, no) {
      const p = savedFactory(y, a.plan);
      if (!p || p.version !== a.version) return no(noPlan);
      y.factoryPlans = y.factoryPlans.filter((o) => o.id !== a.plan);
      for (const f of factoriesOf(y))
        if (f.plan === a.plan) {
          f.plan = 0;
          f.version = 0;
        }
      return done();
    },
  },
};
