/** A powered spring takes one thing from behind and hops it over one to three tiles.
 * The thing in flight lives in the holder's second slot, so beats, moves and
 * saves see it too. Once landed it waits in out until the receiver takes it. */
import { readyOut, workOnto } from "./holder.ts";
import { hopReach, hopWork, reachForHop } from "./hop.ts";
import { gradeKept } from "./kept.ts";
import { type Hooks, kind, type Setters } from "./kind.ts";
import { behindOnly } from "./line.ts";
import { direction } from "./ports.ts";
import { as, many, NO_POWER } from "./say.ts";

const wants: NonNullable<Hooks["wants"]> = (k, y, i, n) => y.set[i] === k.NONE || y.set[i] === n;

const hop: NonNullable<Setters["hop"]> = (k, y, i, choice) => {
  if (choice.reach !== undefined) k.insTo(y, i, choice.reach - 1);
  if (choice.item !== undefined && y.set[i] !== (choice.item ?? k.NONE)) {
    y.set[i] = choice.item ?? k.NONE;
    k.changed(y);
  }
};

const keeps: NonNullable<Hooks["keeps"]> = (k, _kind, v) => ({
  ...gradeKept(k, v),
  ...(typeof v.recipe === "number" && k.isItem(v.recipe) ? { recipe: v.recipe } : {}),
  ...(v.ins === 1 || v.ins === 2 ? { ins: v.ins } : {}),
});

const landing: NonNullable<Hooks["next"]> = (k, y, i) => k.toward(y.land, k.ahead(y, i), y.dir[i] ?? 0);

const room: NonNullable<Hooks["room"]> = (k, y, i) => {
  const r = k.holderOf(y, i);
  return y.holders.also[r] === k.NONE && y.holders.out[r] === k.NONE;
};

export const leapfrog = kind({
  name: "leapfrog",
  info: {
    name: "Leapfrog",
    cost: 24,
    draw: 1,
    gives: 0,
    what: "Hops an item over 1 tile from green to gold. Beside a passing belt it picks only what the landing can take.",
  },
  holds: true,
  graded: true,
  work: hopWork(1),
  does: ["Hops", "items"],
  rules: {
    next: landing,
    sides: behindOnly,
    wants,
    set: { hop },
    laid: hop,
    asLaid: (_k, p) => ({ ...p, reach: reachForHop(p.ins), item: p.recipe ?? null }),
    keeps,
    room,
    give(k, y, i, n) {
      y.holders.also[k.holderOf(y, i)] = n;
    },
    work(k, y, i, r, speed, wire) {
      const h = y.holders;
      if (h.also[r] === k.NONE) {
        const from = k.behind(y, i);
        const n = y.item[from] ?? k.NONE;
        if (n === k.NONE || !wants(k, y, i, n) || !k.pluck(y, from, i, n, wire)) return false;
        y.item[from] = k.NONE;
        y.prog[from] = y.via[from] = 0;
        k.roomBeside(y, from, wire.waiting);
        wire.waiting[from] = 0;
      }
      const work = (h.work[r] ?? 0) + speed;
      const need = hopWork(hopReach(y, i));
      if (work < need) h.work[r] = work;
      else {
        h.work[r] = work - need;
        h.out[r] = h.also[r] ?? k.NONE;
        h.also[r] = k.NONE;
      }
      return true;
    },
    hands(k, y, i, wire) {
      const r = k.holderOf(y, i);
      if (y.holders.out[r] !== k.NONE) k.landHop(y, i, r, wire);
    },
    ready: readyOut,
    condition(k, y, i, lit) {
      if (!lit) return as("unpowered", true);
      const r = k.holderOf(y, i);
      if (y.holders.out[r] !== k.NONE) return as("blocked", true);
      if (y.holders.also[r] !== k.NONE) return as("working");
      const to = landing(k, y, i);
      if (to < 0 || y.kind[to] === k.NONE) return as("blocked", true);
      return as("waiting");
    },
    words(k, y, i, state) {
      if (state === "unpowered") return { line: NO_POWER };
      const r = k.holderOf(y, i);
      const out = y.holders.out[r] ?? k.NONE;
      const d = y.dir[i] ?? 0;
      const reach = hopReach(y, i);
      const target = `${reach + 1} tiles ${direction(d)}`;
      if (k.isItem(out)) return { line: `Holding ${many(k, out)}. Check the landing ${target}.`, stuck: out };
      const n = y.holders.also[r] ?? k.NONE;
      if (k.isItem(n)) return { line: `Hopping ${many(k, n)} over ${reach} tile${reach === 1 ? "" : "s"}.` };
      if (state === "blocked") return { line: `Put a belt or machine ${target}.` };
      const only = y.set[i] ?? k.NONE;
      return {
        line: `Waiting for ${k.isItem(only) ? many(k, only) : "an item"} from the ${direction(d + 2)} that can land ${target}.`,
      };
    },
    onto(k, y, i, r, o) {
      const kept = keeps(k, o.kind, { recipe: o.recipe, ins: k.unpackWays(k.whole(o.ways, 255) ?? 0).ins });
      y.ins[i] = kept.ins ?? 0;
      y.set[i] = kept.recipe ?? k.NONE;
      if (o.out !== undefined && k.isItem(o.out)) y.holders.out[r] = o.out;
      else if (o.also !== undefined && k.isItem(o.also)) y.holders.also[r] = o.also;
      workOnto(k, y, r, o, hopWork(hopReach(y, i)));
    },
  },
});
