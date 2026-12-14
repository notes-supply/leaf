/** An Arm takes an item from one to four tiles behind and drops it one to four ahead.
 * The thing in flight lives in the holder's second slot, so beats, moves and
 * saves see it too. Once landed it waits in out until the receiver takes it. */
import { readyOut, workOnto } from "./holder.ts";
import {
  ARM_WORK,
  flightPickup,
  hopPickup,
  hopReach,
  hopWork,
  PASSING,
  pickupForHop,
  reachForHop,
  SOURCE_SHIFT,
} from "./hop.ts";
import { gradeKept } from "./kept.ts";
import { type Hooks, kind, type Setters } from "./kind.ts";
import { behindOnly } from "./line.ts";
import { direction } from "./ports.ts";
import { as, many, NO_POWER } from "./say.ts";

const wants: NonNullable<Hooks["wants"]> = (k, y, i, n) => y.set[i] === k.NONE || y.set[i] === n;

const hop: NonNullable<Setters["hop"]> = (k, y, i, choice) => {
  if (choice.pickup !== undefined) k.shutTo(y, i, choice.pickup - 1);
  if (choice.reach !== undefined) k.insTo(y, i, choice.reach === 0 ? 3 : choice.reach - 1);
  if (choice.item !== undefined && y.set[i] !== (choice.item ?? k.NONE)) {
    y.set[i] = choice.item ?? k.NONE;
    k.changed(y);
  }
};

const keeps: NonNullable<Hooks["keeps"]> = (k, _kind, v) => ({
  ...gradeKept(k, v),
  ...(typeof v.recipe === "number" && k.isItem(v.recipe) ? { recipe: v.recipe } : {}),
  ...(v.shut === 1 || v.shut === 2 || v.shut === 3 ? { shut: v.shut } : {}),
  ...(v.ins === 1 || v.ins === 2 || v.ins === 3 ? { ins: v.ins } : {}),
});

const landing: NonNullable<Hooks["next"]> = (k, y, i) => k.toward(y.land, k.ahead(y, i), y.dir[i] ?? 0);

const room: NonNullable<Hooks["room"]> = (k, y, i) => {
  const r = k.holderOf(y, i);
  return y.holders.also[r] === k.NONE && y.holders.out[r] === k.NONE;
};

export const leapfrog = kind({
  name: "leapfrog",
  info: {
    name: "Arm",
    cost: 24,
    draw: 1,
    gives: 0,
    what: "Picks up 1 to 4 tiles behind and drops 1 to 4 tiles ahead. Longer trips take more time.",
  },
  holds: true,
  graded: true,
  work: hopWork(1),
  does: ["Moves", "items"],
  rules: {
    next: landing,
    sides: (k, y, i) => (y.shut[i] ? 0 : behindOnly(k, y, i)),
    wants,
    set: { hop },
    laid: hop,
    asLaid: (_k, p) => ({ ...p, pickup: pickupForHop(p.shut), reach: reachForHop(p.ins), item: p.recipe ?? null }),
    waysTo(k, y, i, kept) {
      k.shutTo(y, i, kept.shut ?? 0);
      k.insTo(y, i, kept.ins ?? 0);
    },
    keeps,
    room,
    give(k, y, i, n) {
      y.holders.also[k.holderOf(y, i)] = n;
    },
    work(k, y, i, r, speed, wire) {
      const h = y.holders;
      const setting = wire.arms[r] ?? 0;
      if (h.also[r] === k.NONE) {
        if (!(setting & PASSING)) return false;
        const from = setting >> SOURCE_SHIFT;
        const n = y.item[from] ?? k.NONE;
        if (n === k.NONE || !k.pluck(y, i, n, wire)) return false;
        y.item[from] = k.NONE;
        y.prog[from] = y.via[from] = 0;
        k.roomBeside(y, from, wire.waiting);
        wire.waiting[from] = 0;
      }
      const work = (h.work[r] ?? 0) + speed;
      const need = setting & ARM_WORK;
      if (work < need) h.work[r] = work;
      else {
        h.work[r] = work - need;
        h.out[r] = h.also[r] ?? k.NONE;
        h.also[r] = k.NONE;
        if (y.first[i]) {
          y.first[i] = 0;
          wire.arms[r] = (setting & ~ARM_WORK) | hopWork(hopReach(y, i), hopPickup(y, i));
        }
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
      const target = `${reach + 1} tile${reach === 0 ? "" : "s"} ${direction(d)}`;
      if (k.isItem(out)) return { line: `Holding ${many(k, out)}. Check ${target}.`, stuck: out };
      const n = y.holders.also[r] ?? k.NONE;
      if (k.isItem(n)) return { line: `Moving ${many(k, n)} to the tile ${target}.` };
      if (state === "blocked") return { line: `Put a belt or machine ${target}.` };
      const only = y.set[i] ?? k.NONE;
      const back = hopPickup(y, i);
      return {
        line: `Waiting for ${k.isItem(only) ? many(k, only) : "an item"} ${back} tile${back === 1 ? "" : "s"} ${direction(d + 2)}.`,
      };
    },
    onto(k, y, i, r, o) {
      const ways = k.unpackWays(k.whole(o.ways, 255) ?? 0);
      const kept = keeps(k, o.kind, { recipe: o.recipe, ...ways });
      y.shut[i] = kept.shut ?? 0;
      y.ins[i] = kept.ins ?? 0;
      y.set[i] = kept.recipe ?? k.NONE;
      if (o.out !== undefined && k.isItem(o.out)) y.holders.out[r] = o.out;
      else if (o.also !== undefined && k.isItem(o.also)) y.holders.also[r] = o.also;
      if (y.holders.also[r] !== k.NONE) y.first[i] = ways.first + 1;
      workOnto(k, y, r, o, hopWork(hopReach(y, i), flightPickup(y, i)));
    },
  },
});
