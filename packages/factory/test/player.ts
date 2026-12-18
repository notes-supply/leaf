/**
 * Random play, for the tests: a seeded player (`Player`), and a yard with work for it to hand over.
 */
import { expect } from "bun:test";

import * as F from "../src/index.ts";
import { answerAsks } from "./designed.ts";
import { learn } from "./goals.ts";
import { near } from "./near.ts";
import { rng } from "./random.ts";
import { buying, delivering, must, walked } from "./yards.ts";

type Rec = Record<string, unknown>;

export const joiningLine = [
  { do: "build", kind: "mill", dir: 0, ...near(-3, 2) },
  { do: "build", kind: "mill", dir: 0, ...near(-2, 2) },
  { do: "joinMachines", on: true, ...near(-2, 2) },
  { do: "joinMachines", on: false, ...near(-3, 2) },
];
/** The places for blueprints random play picks from: as many as any yard had when its replays were kept (`replayed.ts`). */
const PLACES = 6;
/** The clocks a player told to name everything sets: under 100%, back to it, and over it by one to three slots. */
const CLOCKS = [
  { n: 1, d: 3 },
  { n: 37, d: 40 },
  { n: 1, d: 1 },
  { n: 3, d: 2 },
  { n: 7, d: 4 },
  { n: 5, d: 2 },
] as const;

/**
 * How many things, nodes and pieces of research random play names in its commands (`command`): those
 * there were before tier 6, so that what is added later changes no recorded play it is not open in;
 * or, for a player told to (`every`), all of them.
 */
const BEFORE_6 = { items: 40, nodes: 39, research: 37 } as const;

/**
 * The names a player told to name everything (`every`) gives blueprints, in turn: plain, spaced out,
 * an emoji family and a flag, a right-to-left override, one a place has already, none, one too long,
 * a tab and a line break, and a letter with more accents than one keeps.
 */
const PRINT_NAMES_GIVEN = [
  "Iron line",
  "  Glass   works  ",
  "\u{1F468}\u200d\u{1F469}\u200d\u{1F467} family",
  "\u202eevil",
  "Blueprint 1",
  "",
  "a".repeat(40),
  "\u00c5ngstr\u00f6m\tsmelter\n",
  "\u{1F1F8}\u{1F1EA} planks",
  `x${"\u0301".repeat(9)}`,
];

/** The towns a player told to name everything is told of: one no road reaches, two that roads do. */
const TOWNS: F.Towns = {
  names: ["Guild Town", "Saltby", "Windhill"],
  ways: [null, 900, 2_400],
  orders: [],
  builds: [[], [], [F.item("varnish")]],
};

/** A depot can send to Saltby before the yard has a loading dock. */
const planks = F.untally({ plank: F.CART_HOLDS }, F.CART_HOLDS);
export const pickupOrders: F.Towns["orders"] = [
  null,
  { n: 1, want: planks, cap: planks, limit: F.CART_HOLDS, last: [] },
];

/**
 * A seeded player who gives a yard commands off the wire, valid and not, with ticks between: every
 * kind of command, on pieces of every kind, now and then a tick ahead or in the past.
 */
export class Player {
  readonly r: () => number;
  readonly y: F.Yard;
  readonly took: Map<string, number>;
  readonly every: boolean;
  readonly names: { readonly items: number; readonly nodes: number; readonly research: number };
  /** How many blueprint names it has given, for the next (`PRINT_NAMES_GIVEN`): counted, never drawn. */
  printNames = 0;
  /** The tiles of the block it last stood to keep as a design (`designBlock`): a mill and the belt it hands to. */
  block: readonly number[] = [];
  constructor(y: F.Yard, seed: number, took: Map<string, number>, every = false) {
    this.y = y;
    this.r = rng(seed);
    this.took = took;
    this.every = every;
    // Told the roads to the towns, as Leaf tells a yard on a site: so that its loading docks may send.
    if (every) (y.home ?? y).towns = y.open.kinds[F.LOADING] ? TOWNS : { ...TOWNS, orders: pickupOrders };
    this.names = every ? { items: F.ITEMS.length, nodes: F.NODES.length, research: F.RESEARCH.length } : BEFORE_6;
  }
  int(n: number): number {
    return Math.floor(this.r() * n);
  }
  pick<T>(xs: readonly T[]): T | undefined {
    return xs[this.int(xs.length)];
  }
  /**
   * The plots the yard plays on: those it owns or may buy. Plots further out are no part of its
   * play, so the same player plays the same on a land with more of them.
   */
  plotsNear(): string[] {
    return walked(this.y.land)
      .filter((p) => F.plotState(this.y, p.plot).state !== "not yet")
      .map((p) => p.id);
  }
  /** Anywhere the yard plays: a tile of a plot it owns or may buy (`plotsNear`). */
  anywhere(): { x: number; y: number } {
    const y = this.y;
    const near = y.land.plots.filter((p) => F.plotState(y, p.plot).state !== "not yet");
    const x0 = Math.min(...near.map((p) => p.x));
    const y0 = Math.min(...near.map((p) => p.y));
    const x1 = Math.max(...near.map((p) => p.x + p.w));
    const y1 = Math.max(...near.map((p) => p.y + p.h));
    return { x: x0 + this.int(x1 - x0), y: y0 + this.int(y1 - y0) };
  }
  /** The tiles whose piece's kind `has` takes, in the land's order: one pass, as large as the land is. */
  tilesWith(has: (kind: number) => boolean): number[] {
    const out: number[] = [];
    const kinds = this.y.kind;
    for (let i = 0; i < kinds.length; i++) if (has(kinds[i] ?? F.NONE)) out.push(i);
    return out;
  }
  /** A tile: usually one with something on it, now and then anywhere, once in a while off the map. */
  spot(): { x: number; y: number } {
    const { w, h } = this.y.land;
    const standing = this.tilesWith((k) => k !== F.NONE);
    const i = this.r() < 0.65 ? this.pick(standing) : undefined;
    if (i !== undefined) return { x: i % w, y: Math.floor(i / w) };
    return this.r() < 0.05 ? { x: w + this.int(3), y: this.int(h) } : this.anywhere();
  }
  /**
   * The first tile from a spot on, in the land's order and round again, with a piece on it that can be
   * copied (not the depot), drawing nothing; the spot itself if none is, or if it is off the land.
   */
  copyable(at: { x: number; y: number }): { x: number; y: number } {
    const { w, h } = this.y.land;
    if (at.x < 0 || at.y < 0 || at.x >= w || at.y >= h) return at;
    const n = w * h;
    for (let k = 0; k < n; k++) {
      const i = (at.y * w + at.x + k) % n;
      const kind = this.y.kind[i] ?? F.NONE;
      if (kind !== F.NONE && F.FIXED[kind] !== 1) return { x: i % w, y: Math.floor(i / w) };
    }
    return at;
  }
  /** A tile with one of some kinds of piece on it, if there is one; else any spot. */
  of(...kinds: readonly F.Kind[]): { x: number; y: number } {
    const { w } = this.y.land;
    const tiles = this.tilesWith((kind) => kinds.some((k) => k === kind));
    const i = this.r() < 0.8 ? this.pick(tiles) : undefined;
    return i === undefined ? this.spot() : { x: i % w, y: Math.floor(i / w) };
  }
  /** Switch the first machine with room beside its outlets, without drawing another random number. */
  frontInputs(): Rec | null {
    const y = this.y;
    const i = y.kind.findIndex((k, t) => F.FRONT_INPUTS[k] === 1 && y.part[t] === F.OWN);
    return i < 0 ? null : { do: "frontInputs", x: i % y.land.w, y: Math.floor(i / y.land.w), on: y.ins[i] === 0 };
  }
  /** A piece of some kind the yard may build (or of `only`), on a tile where it may stand, if one is found soon; else any. */
  where(only?: F.Kind): Rec {
    const y = this.y;
    // The loading dock as it was open before tier 2's commission opened it, with an outpost, for a player not told to
    // name everything: so that it changes no play it was not open in.
    const home = y.home ?? y;
    const docks = this.every || home.outposts.length > 0;
    // Factory builds require a quote. factoryLine plays all sizes separately
    // so they do not disturb the seeded commands for ordinary pieces.
    const open = F.ALL_KINDS.filter(
      (k) => (y.open.kinds[k] ?? 0) > 0 && (k !== F.LOADING || docks) && k !== F.LEAPFROG && !F.isFactory(k),
    );
    // Try the new piece on the first yard that can build it, then keep
    // the seeded draws for older pieces (including the rare Factory swap).
    const spring = this.every && !this.took.has("piece leapfrog") && y.open.kinds[F.LEAPFROG];
    const kind = only ?? (spring ? F.LEAPFROG : this.pick(open)) ?? F.BELT;
    // A waterwheel stands only beside the stream: it takes many tries to find a tile for one.
    for (let tries = 0; tries < 200; tries++) {
      const { x, y: z } = this.anywhere();
      const dir = this.int(4);
      if (F.refusal(y, kind, x, z, Infinity, dir) === null) return { kind: F.kindName(kind), x, y: z, dir };
    }
    return { kind: F.kindName(kind), ...this.spot(), dir: 0 };
  }
  /** The code of one of a yard's kept blueprints, a fifth of the time cut short; one of no blueprint, for none. */
  code(y: F.Yard): string {
    const print = this.pick(y.blueprints.filter((p) => p !== null && !p.whole));
    const code = (print && F.blueprintCode(print)) ?? `${F.CODE_PREFIX}AAAA`;
    return this.r() < 0.2 ? code.slice(0, -2) : code;
  }

  box(): number[] {
    const { x, y } = this.spot();
    const r = 1 + this.int(5);
    return F.within(this.y, x - r, y - r, x + r, y + this.int(5));
  }
  /**
   * A block a design may be kept of, which a box at random seldom is, with nothing drawn for it: kept,
   * where the one it last stood still stands; else stood on the first tiles in a row it may stand on,
   * a mill making planks fed along a belt and handing onto two; none where it finds no such tiles.
   */
  designBlock(): Rec | null {
    const y = this.y;
    const [mill, belt] = this.block;
    if (mill !== undefined && belt !== undefined && y.kind[mill] === F.MILL && y.kind[belt] === F.BELT) {
      // Reopen the first design and keep a copy, without changing the seeded draws.
      const first = y.designs[0];
      if (first && !this.took.has("saveInterior"))
        return F.writeAct({ do: "saveInterior", layout: F.inside(first, first.w + 2, first.h + 2), tall: false });
      return { do: "saveDesign", tiles: this.block };
    }
    const row = [F.BELT, F.MILL, F.BELT, F.BELT];
    const fits = (i: number): boolean =>
      row.every((k, dx) => {
        const [x, z] = [(i % y.land.w) + dx, Math.floor(i / y.land.w)];
        return x < y.land.w && F.refusal(y, k, x, z, Infinity, 0) === null;
      });
    const at = y.kind.findIndex((_k, i) => fits(i));
    if (at < 0) return null;
    this.block = [at + 1, at + 2];
    const [x, z] = [at % y.land.w, Math.floor(at / y.land.w)];
    const pieces = row.map((kind, dx): F.Piece => {
      const p: F.Piece = { kind, x: x + dx, y: z, dir: 0, span: 0 };
      return kind === F.MILL ? Object.assign(p, { recipe: F.item("plank") }) : p;
    });
    return { do: "stand", pieces: this.named(pieces) };
  }
  /**
   * A box of one of its designs, drawing nothing: where a box stands it swaps to another design, kept
   * first where there is none (`designBlock`); else one is built on the first tile it may stand on,
   * facing east. None with no design.
   */
  designBox(): Rec | null {
    const y = this.y;
    const [first, second] = y.designs;
    if (!first) return null;
    const [standing] = y.boxes.entries();
    if (standing) {
      const [i, run] = standing;
      const to = run.design === first.id ? second : first;
      if (!to) return this.designBlock();
      return { do: "swapBox", x: i % y.land.w, y: Math.floor(i / y.land.w), design: to.id };
    }
    const at = y.kind.findIndex(
      (_k, i) =>
        F.refusal(y, F.BOX, i % y.land.w, Math.floor(i / y.land.w), Infinity, 0, { design: first.id }) === null,
    );
    if (at < 0) return null;
    return { do: "build", kind: "box", x: at % y.land.w, y: Math.floor(at / y.land.w), dir: 0, design: first.id };
  }
  /** Pieces as the wire names them. */
  named(pieces: readonly F.Piece[]): Rec[] {
    return pieces.map((p) => ({
      ...p,
      kind: F.kindName(p.kind),
      ...(p.recipe === undefined ? {} : { recipe: F.itemName(p.recipe) }),
    }));
  }
  grade(): Rec {
    return this.r() < 0.3 ? { grade: 1 + this.int(3) } : {};
  }
  /** For a player told to name everything (`every`), the next name in turn: none for any other, and nothing drawn either way. */
  printName(): Rec {
    return this.every ? { name: PRINT_NAMES_GIVEN[this.printNames++ % PRINT_NAMES_GIVEN.length] } : {};
  }
  command(): Rec {
    const y = this.y;
    if (this.every && y.towns.orders[1] && !y.townPickup && !y.open.kinds[F.LOADING])
      return { do: "townPickup", town: 1, n: y.towns.orders[1].n, send: true };
    const redo = y.redo.at(-1);
    if (this.every && redo && !this.took.has("hand redo")) return { do: "redo", entry: redo.id };
    if (this.every && y.projects) {
      const first = projectAct(y);
      if (first) return first;
    }
    if (this.every && !this.took.has("hand hop")) {
      const i = y.kind.indexOf(F.LEAPFROG);
      if (i >= 0) return { do: "hop", reach: 3, item: "plank", x: i % y.land.w, y: Math.floor(i / y.land.w) };
    }
    const at = this.spot();
    const orders = y.board.map((o) => o.id);
    // Names of things, nodes and research: those there were before tier 6, so that what is added
    // later changes no play it is not open in, as with the kinds' names below.
    const things = [...F.ITEMS.slice(0, this.names.items), "moss"];
    switch (this.int(28)) {
      case 0:
        // Any name, of a kind or none: the names of the first sixteen kinds, so a kind added later
        // changes no play it is not open in (it is built where it may stand, by `where`).
        return {
          do: "build",
          kind: this.pick([...F.KINDS.slice(0, 16), "cart"]),
          dir: this.int(4),
          ...this.grade(),
          ...at,
        };
      case 1:
        return { do: "build", ...this.where(), ...this.grade() };
      case 2:
        return { do: "remove", ...at };
      case 3:
        return { do: "turn", dir: this.int(5), ...at };
      case 4: {
        const to = this.spot();
        const legs = F.route(y, [at.x, at.y], [to.x, to.y], { tunnels: this.r() < 0.7 }) ?? [];
        return F.writeAct({ do: "lay", legs: legs.map((l) => Object.assign({}, l, this.grade())) });
      }
      case 5:
        return { do: "stand", pieces: this.named(F.placed(F.piecesAt(y, this.box()), this.int(4), at.x, at.y)) };
      case 6: {
        const slot = this.int(PLACES);
        if (!y.blueprints[slot]) return { do: "deleteBlueprint", slot };
        // A player told to name everything (`every`) names it half the times another throws it away: the same draws either way.
        const r = this.r();
        // Or now and then (`every`) forgets one of its designs.
        const design = y.designs[slot % Math.max(1, y.designs.length)];
        if (this.every && design && r >= 0.1 && r < 0.14) return { do: "forgetDesign", design: design.id };
        if (r < 0.2)
          return this.every && r < 0.1
            ? { do: "namePrint", slot, ...this.printName() }
            : { do: "deleteBlueprint", slot };
        // Half the time from a tile where a piece may stand, which a spot at random seldom is.
        const from = this.r() < 0.5 ? this.where() : at;
        return { do: "placeBlueprint", slot, turns: this.int(4), x: from.x, y: from.y };
      }
      case 7: {
        // A yard that may keep the whole yard now and then does, or pastes a code of one of its
        // blueprints (now and then broken in the copying): the same draws as ever for one that may not.
        const r = F.locked(y.open, { use: "whole" }) === null ? this.r() : 1;
        if (r < 0.15) return { do: "saveYard", slot: this.int(PLACES), ...this.printName() };
        if (r < 0.3) return { do: "pasteBlueprint", slot: this.int(PLACES), code: this.code(y) };
        // Named as it is saved, by a player told to name everything (`every`): nothing drawn for it. Now and
        // then (`every`) kept as a design instead, from the same draws.
        const slot = this.int(PLACES);
        const tiles = this.box();
        if (this.every && r >= 0.35 && r < 0.4) return this.designBox() ?? { do: "saveDesign", tiles };
        if (this.every && r < 0.35) return this.designBlock() ?? { do: "saveDesign", tiles };
        return { do: "saveBlueprint", slot, tiles, ...this.printName() };
      }
      case 8: {
        // Now and then a copy of one piece onto ground where a piece may stand, which a box at
        // random seldom finds; else a move or a copy, by the size of the box: the same draws either way.
        if (this.r() < 0.15) {
          const from = this.copyable(this.spot());
          const to = this.where();
          return { do: "copy", tiles: F.within(y, from.x, from.y, from.x, from.y), turns: 0, x: to.x, y: to.y };
        }
        const tiles = this.box();
        return { do: tiles.length % 3 === 0 ? "copy" : "move", tiles, turns: this.int(4), ...this.spot() };
      }
      case 9:
        return { do: "clear", tiles: this.box() };
      case 10: {
        // At the price the yard asks now, as the page sends it.
        const tiles = this.box();
        return { do: "upgrade", tiles, price: F.upgradePrice(y, tiles) };
      }
      case 11:
        return { do: "paint", tint: this.int(8), ...at };
      case 12: {
        const m = this.of(F.MILL, F.BENCH, F.WORKSHOP);
        const made = (F.MADE_BY[y.kind[F.at(y, m.x, m.y)] ?? F.NONE] ?? [])
          .filter((r) => r.out < this.names.items)
          .map((r) => F.itemName(r.out));
        // Or for a player told to name everything, now and then its clock set (`clocks.ts`), by the command for
        // one clock or the one that gives each tile its own: the same draws, and the same yard, either way.
        const r = this.r();
        if (this.every && r >= 0.9) {
          const [tiles, c] = [[F.at(y, m.x, m.y)], this.pick(CLOCKS)];
          return r >= 0.95 ? { do: "clocks", tiles, each: [{ ...c }] } : { do: "clock", tiles, ...c };
        }
        return { do: "recipe", item: r < 0.1 ? null : this.pick(this.r() < 0.7 ? made : things), ...m };
      }
      case 13: {
        // Set to a thing, or to none; now and then flipped to one side or the other, or for a player
        // told to name everything, set to send everything but its thing or back: the same draws either way.
        const r = this.r();
        if (r < 0.25) return { do: "side", right: r < 0.15, ...this.of(F.SORTER) };
        if (this.every && r >= 0.9) return { do: "sortBut", but: r >= 0.95, ...this.of(F.SORTER) };
        return { do: "sort", item: r < 0.4 ? null : this.pick(things), ...this.of(F.SORTER) };
      }
      case 14:
        // For a player told to name everything, now and then a belt line cleared, so that recorded play is as it was.
        if (this.every && this.r() < 0.2)
          return { do: "clearLine", ...this.of(F.BELT, F.SPLITTER, F.JOINER, F.SORTER, F.TUNNEL) };
        return {
          do: "tipOut",
          item: this.r() < 0.5 ? null : this.pick(things),
          ...this.of(F.MILL, F.BENCH, F.WORKSHOP, F.CRATE, F.BOILER, F.STUDY),
        };
      case 15: {
        // Opened or shut, or for a player told to name everything, now and then told the most it holds, or a Study's
        // switch turned: the same draws either way.
        const r = this.r();
        if (this.every && r >= 0.9 && r < 0.95) return { do: "studyGoods", on: r < 0.925, ...this.of(F.STUDY) };
        if (this.every && r >= 0.8) return { do: "crateHolds", most: r >= 0.95 ? null : 64, ...this.of(F.CRATE) };
        const crate = { do: "crate", open: r < 0.5, ...this.of(F.CRATE) };
        return this.every && r < 0.2 ? (this.frontInputs() ?? crate) : crate;
      }
      case 16: {
        // Opened or shut, or now and then turned to take things in, or a tunnel mouth side toggled (`every`): the same draws either way.
        const way = this.int(4);
        const r = this.r();
        if (this.every && y.open.mouths && r >= 0.86) {
          if (!y.kind.includes(F.TUNNEL)) return { do: "build", ...this.where(F.TUNNEL) };
          return { do: "mouth", dir: way, open: r >= 0.93, ...this.of(F.TUNNEL) };
        }
        if (r < 0.25) {
          // A yard that may turn a splitter's ways in, with no splitter standing, builds one first.
          if (y.open.ins && !y.kind.includes(F.SPLITTER)) return { do: "build", ...this.where(F.SPLITTER) };
          return { do: "wayIn", way, on: r < 0.18, ...this.of(F.SPLITTER) };
        }
        // Now and then (`every`) given shares, from the draws already made, or none again.
        if (this.every && y.open.first && r >= 0.55 && r < 0.62)
          return {
            do: "shares",
            each: r < 0.6 ? [1 + (way % 3), way, 2] : null,
            spill: r < 0.58,
            ...this.of(F.SPLITTER),
          };
        return { do: "way", way, open: r < 0.55, ...this.of(F.SPLITTER) };
      }
      case 17: {
        // A plot it owns or may buy, one not for sale yet, or one there is none of: bought, or its
        // clearing taken on; or the clearing handed over, or now and then stopped.
        const plot = this.pick([...this.plotsNear(), "seam", "moon"]) ?? "moon";
        const r = this.r();
        if (r < 0.7) return buying(y, plot);
        if (r < 0.85) return { do: "clearPlot", plot };
        // Now and then (`every`, with the order clerk) lined up to clear, from the draws already made.
        if (this.every && y.open.autohand && r < 0.88) return { do: "clearQueue", plots: r < 0.87 ? [plot] : [] };
        // The clearing being done, as the player saw it; now and then one stopped since, or one when there is none.
        const c = y.clearing;
        const start = c && !(r >= 0.95 && r < 0.97) ? c.start : "#0";
        return { do: r < 0.98 ? "handClearing" : "stopClearing", plot: c ? F.plotName(F.LAND, c.plot) : plot, start };
      }
      case 18:
        return { do: "take", node: this.pick([...F.NODES.slice(0, this.names.nodes).map((n) => n.id), "nap"]) };
      case 19: {
        // Any research to study; mostly research in the line to take out, as a player takes one out.
        const any = F.RESEARCH.slice(0, this.names.research).map((r) => r.id);
        if (this.r() < 0.7) return { do: "study", research: this.pick(any) };
        const lined = y.line.flatMap((g) => F.GOALS[g]?.id ?? []);
        return { do: "unstudy", research: this.pick(lined.length > 0 && this.r() < 0.8 ? lined : any) };
      }
      case 20:
        // A swap; for a player told to name everything, now and then the board set back or forward,
        // or further back than it may go, so that recorded play is as it was.
        if (this.every && this.r() < 0.25) return { do: "boardBack", back: this.r() < 0.95 ? this.int(2) : 2 };
        return { do: "swap", order: this.pick(orders) ?? this.int(50) };
      case 21: {
        const filled = y.board.filter((o) => F.isFilled(o.want, o.filled)).map((o) => o.id);
        return { do: "handOver", order: this.pick(filled.length > 0 ? filled : orders) ?? 0 };
      }
      case 22:
        // For a player told to name everything, now and then a loading dock sent to a town, mostly one
        // that stands, or another cart bought for a route at its price; nothing drawn otherwise.
        if (this.every && this.r() < 0.2) {
          const home = y.home ?? y;
          if (this.r() < 0.5) {
            const docks = Array.from(y.kind.keys()).filter((i) => y.kind[i] === F.LOADING && (y.part[i] ?? 0) === 0);
            const i = this.r() < 0.85 ? this.pick(docks) : undefined;
            const dock = i === undefined ? at : { x: i % y.land.w, y: Math.floor(i / y.land.w) };
            const town = this.int(TOWNS.names.length + 1);
            return town === 2
              ? { do: "dispatch", town, item: "varnish", order: null, price: 0, ...dock }
              : { do: "send", town, ...dock };
          }
          const r = this.pick(home.routes);
          return {
            do: "cart",
            route: r?.id ?? this.int(4),
            price: (r && F.nextCart(r)) ?? F.cartPrice(F.CARTS_FIRST) ?? 0,
          };
        }
        // For a player told to name everything, now and then a track of endless research raised, mostly
        // from the level it stands at; so that recorded play is as it was, nothing drawn otherwise.
        if (this.every && this.r() < 0.3) {
          const track = this.int(F.TRACK_IDS.length);
          const from = (y.launches.levels[track] ?? 0) + (this.r() < 0.9 ? 0 : 1);
          return { do: "raiseTrack", track: F.TRACK_IDS[track] ?? "", from };
        }
        return { do: "collect" };
      case 23:
        return { do: "first", way: this.pick([null, 0, 1, 2, 3]), ...this.of(F.SPLITTER) };
      case 24: {
        const named = F.NODES.slice(0, this.names.nodes);
        const any = [...named.map((n) => n.id), "nap"];
        // Mostly a node that may go in line, as a player picks one; now and then any, or none.
        if (this.r() < 0.7) {
          const may = named.filter((n) => F.queueRefusal(y, F.goal(n.id)) === null).map((n) => n.id);
          return { do: "queue", node: this.pick(may.length > 0 && this.r() < 0.8 ? may : any) };
        }
        // Mostly a node that is in line, as a player takes one out; now and then any, or none.
        const lined = y.queue.flatMap((g) => F.GOALS[g]?.id ?? []);
        return { do: "unqueue", node: this.pick(lined.length > 0 && this.r() < 0.8 ? lined : any) };
      }
      case 26:
        // Undo, mostly of what the yard would undo next; now and then of something else, as another tab would ask.
        return { do: "undo", entry: this.r() < 0.9 ? (y.history.at(-1)?.id ?? "") : `elsewhere-${this.int(1e6)}` };
      case 27: {
        // Mostly a tile of a redwood still standing, on a plot the yard owns or one it may buy; now and then anywhere.
        const near = (i: number): boolean => {
          const plot = y.land.plots[y.land.plot[i] ?? F.NONE];
          return plot !== undefined && F.plotState(y, plot.plot).state !== "not yet";
        };
        const standing = y.land.trees.flatMap((tiles) => tiles.filter((i) => near(i) && F.redwoodAt(y, i)));
        const i = this.r() < 0.85 ? this.pick(standing) : undefined;
        return {
          do: "fell",
          ...(i === undefined ? at : { x: i % y.land.w, y: Math.floor(i / y.land.w) }),
          price: F.fellPrice(y),
        };
      }
      default:
        return (
          this.pick<Rec>([
            { do: "build", kind: "belt", x: -1, y: 2, dir: 0 },
            { do: "fly" },
            // A grade past the highest there is: a command that does not read.
            { do: "build", kind: "belt", x: 1, y: 2, dir: 0, grade: F.TOP + 1 },
            { do: "clear", tiles: [1, 2, F.TILES] },
            { do: "stand", pieces: "all" },
          ]) ?? {}
        );
    }
  }
  /**
   * Plays `n` commands, now and then a tick ahead or in the past, with ticks between; `after` is
   * shown the yard after each command and the ticks after it.
   */
  play(n: number, after?: (y: F.Yard) => void, opening: readonly Rec[] = []): void {
    const y = this.y;
    for (let k = 0; k < n; k++) {
      const ahead = this.r() < 0.2 ? this.int(80) : 0;
      const tick = this.r() < 0.05 ? Math.max(0, y.tick - 1 - this.int(5)) : y.tick + ahead;
      const c = F.readCommand({ ...(opening[k] ?? this.command()), tick });
      if (!c || noSuchPlot(c)) continue;
      // What the page would write for it reads back as the same command.
      expect(F.readCommand(JSON.parse(JSON.stringify(F.writeCommand(c))))).toEqual(c);
      const alone = F.decode(F.encode(y), y.land);
      if (!alone) throw new Error("the yard does not read back");
      F.stepTo(alone, tick);
      const did = F.play(y, c);
      // What Leaf's worker does after a command, at once: a design asked to be measured, measured and on its way.
      answerAsks(y);
      if ("refused" in did) expect([F.check(y), F.encode(y)]).toEqual([F.check(alone), F.encode(alone)]);
      else {
        this.took.set(c.do, (this.took.get(c.do) ?? 0) + 1);
        if (handedApartFromSeen(alone, y)) this.took.set(`hand ${c.do}`, 1);
      }
      for (const kind of y.kind) if (F.isKind(kind)) this.took.set(`piece ${F.kindName(kind)}`, 1);
      // Ticks never change what is in the owner's hand (`hand.ts`).
      const hand = F.handOf(y);
      if (this.r() < 0.3) for (let t = 1 + this.int(this.r() < 0.1 ? 400 : 30); t > 0; t--) F.step(y);
      expect(F.handOf(y)).toBe(hand);
      if (k % 50 === 49) {
        const back = F.decode(F.encode(y), y.land);
        expect(back && [F.check(back), F.encode(back)]).toEqual([F.check(y), F.encode(y)]);
      }
      after?.(y);
    }
  }
}

/**
 * Whether a command done to `before` (the yard as it was, run on to the command's tick), making
 * `after`, changed what is in its owner's hand apart from where they were last there (`seen`, which
 * every command moves): its pieces as set, its plots, and the rest `hand.ts` keeps.
 */
function handedApartFromSeen(before: F.Yard, after: F.Yard): boolean {
  const seen = after.seen;
  after.seen = before.seen;
  const handed = !F.sameHand(before, after);
  after.seen = seen;
  return handed;
}

/** The delivering yard with every order on its board filled, so handing over is done as well as refused. */
/** The ids of the guild's plots table: what a plot's name had to be to read, before a plot was named on its own land. */
const TABLED: ReadonlySet<string> = new Set(F.PLOTS.map((p) => p.id));

/**
 * Whether a command names a plot by an id the guild's plots table lacks. Before a plot's number was its
 * place on its land, such a command did not read; the record of the tick was written passing over it,
 * as the player still does. The rules now read it, and refuse it where the yard's land has no such
 * plot (`test/plots.test.ts`).
 */
function noSuchPlot(c: F.Command): boolean {
  const named = c.do === "buyPlot" || c.do === "clearPlot" || c.do === "handClearing" || c.do === "stopClearing";
  return named && !TABLED.has(c.plot);
}

/** A yard past tier 4's commission that owns today's nine plots and is clearing The Old Workings, all it wants delivered. */
export function clearingFilled(): F.Yard {
  const y = F.create({ seed: 16, tier: 5 });
  for (let more = true; more;) {
    const p = y.land.plots.find((q) => q.ring === 1 && F.plotState(y, q.plot).state === "for sale");
    more = p !== undefined;
    if (p) must(y, buying(y, F.plotName(F.LAND, p.plot)));
  }
  must(y, { do: "clearPlot", plot: "workings" });
  y.clearing?.filled.set(F.LAND.plots[F.plotOn(F.LAND, "workings")]?.clearing ?? F.counts());
  y.history = [];
  return y;
}

export function boardFilled(): F.Yard {
  const y = delivering(5);
  for (const o of y.board) for (const n of F.ALL_ITEMS) o.filled[n] = o.want[n] ?? 0;
  return y;
}

/**
 * A yard with tier 8 open and every order on its board counting and filled: with the research that
 * lets the page hand orders over by itself (`clerk`, the order clerk) known by its Studies' folios
 * (`learn`), or not.
 */
export function clerkFilled(clerk: boolean, seed = 31): F.Yard {
  const y = F.create({ seed, tier: 8 });
  if (clerk) learn(y, F.goal("clerk"));
  F.stepTo(y, y.tick + F.ORDER_WAITS);
  for (const o of y.board) for (const n of F.ALL_ITEMS) o.filled[n] = o.want[n] ?? 0;
  return y;
}

/**
 * A yard with launches of every kind to spend on endless research (tier 10), as many as its pads might
 * have launched: so that raising a track is tried with launches to spend, and not only refused.
 */
export function withLaunches(y: F.Yard): F.Yard {
  y.launches.ever.set([60, 20, 20, 20, 20]);
  return y;
}

/** A yard with clocks unlocked both ways and three overclock slots, as no content gives yet (`clocks.ts`), until a goal reopens it. */
export function clocksOpen(y: F.Yard): F.Yard {
  y.open = { ...y.open, underclock: true, overclock: true, slots: 3 };
  return y;
}

/** A yard about to fund the first stage, or ready to visit its completed deck. */
export function projectStart(built: boolean): F.Yard {
  const y = F.create({ tier: 11, seed: 24 });
  y.projects = F.newBook();
  if (built) for (const stage of F.STAGES) y.projects.stages[stage.key] = null;
  F.reopen(y);
  return y;
}

export function projectAct(y: F.Yard): Rec | null {
  for (const s of F.STAGES) {
    if (s.deck && F.hasProjectKey(y, s.key) && !F.yardAt(y, s.deck.site)) return { do: "openDeck", deck: s.deck.site };
    if (y.projects?.stages[s.key] !== null)
      return y.projects?.stages[s.key] === undefined ? { do: "fundStage", stage: s.key, price: s.coins } : null;
  }
  return null;
}

/** Random play builds in one yard. Yard-to-yard routes need two (routes.test.ts). */
export const outpostless = (k: string): boolean => k !== "join" && k !== "changeDock" && k !== "queueAtDock";
