/**
 * A match watched: both parties take the stage and the fight is played as it was fought, stepped from its
 * replay (`replay.ts`) as the stage's clock goes, the way the raid plays its fights back. It is shown so that
 * it reads, not as the board lay: each side has its own ground, this player's at the left, and each critter
 * a place of its own there, front or back as the fight seats it. One that strikes steps out to whom it
 * strikes and back, and the blow shows as it lands. It can be skipped at any moment, and whoever is left
 * then stands as the fight ended.
 */
import { critterFrames } from "@sequoia-leaf/figures/critterpics.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { CORAL, CREAM, GOLD, GREEN, LEAF, WATER } from "@sequoia-leaf/kit/palette.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { HZ } from "@sequoia-leaf/raid/fight/core.ts";
import { stepFight } from "@sequoia-leaf/raid/fight/engine.ts";
import type { FightEvent, Unit } from "@sequoia-leaf/raid/fight/types.ts";

import { placesOf, type Placing, spareSpot, spotOf } from "./formation.ts";
import { type Fought, openReplay, paceOf } from "./replay.ts";
import { crsfx, type FightSounds } from "./sound.ts";
import { type Actor, count, inTurn, type Rig } from "./stage.ts";
import { formNo, kindName } from "./told.ts";

export interface Watched {
  /** Puts whoever still stands where they are now. The stage asks whenever it lays itself out. */
  readonly stand: () => void;
  /** Plays the fight: done at its end, or as soon as it is skipped. */
  readonly run: () => Promise<void>;
  readonly skip: () => void;
}

const DUST = ["#79553a", "#966c4a", CREAM] as const;
const SIDE = [LEAF, CORAL] as const;
// How near one that strikes stands to whom it strikes, in pixels of the art.
const REACH = 13;

/** How much one has left of what it can have, 0 to 1. */
const share = (u: Unit): number => Math.max(0, u.hp) / Math.max(1, u.maxHp);
/** Half-way up one, where a blow lands and a shot leaves from. */
const middle = (a: Actor): number => a.y - critterFrames(a.species, a.form).tall / 2;

/**
 * A match played on `rig`, its sounds made by `sounds`: the page's, or a Discord clip's (`apps/town/src/video/fight.ts`).
 * The clip leaves out the walk-on (`walksOn` false): it opens with both parties at their places.
 */
export function watchMatch(
  rig: Rig,
  m: Fought,
  { sounds = crsfx, walksOn = true }: { readonly sounds?: FightSounds; readonly walksOn?: boolean } = {},
): Watched {
  const replay = openReplay(m);
  const { fight } = replay;
  const pace = paceOf(replay.ticks);
  const secs = (ticks: number): number => ticks / pace;
  // A long fight is shown faster than it was fought: what a critter does in it is quicker by as much.
  const quick = (seconds: number): number => (seconds * HZ * 1.25) / pace;
  const placing: ReadonlyMap<number, Placing> = placesOf(fight.units);
  const spare = [0, 0];
  const called = new Map<number, Pt>();
  const actors = new Map<number, Actor>();
  /** A critter's strike under way: only the last one asked of it goes on. */
  const out = new Map<number, number>();
  /** When the blow of one that stepped out lands, on the stage's clock, and on whom. */
  const landing = new Map<number, { readonly on: number; readonly at: number }>();
  /** When the last blow shown on a critter lands: it does not fall before then. */
  const struckAt = new Map<number, number>();
  const at = { skipped: !replay.plays || lessMotion(), heard: -1 };
  const gate = { open: (): void => {} };
  const skipped = new Promise<void>((done) => {
    gate.open = done;
  });

  /** A critter's own place: where the fight seats it, or behind its side for one called up in the fight. */
  function placeOf(u: Unit): Pt {
    const lay = rig.lay();
    const seat = placing.get(u.id);
    if (seat) return spotOf(seat, lay.free, lay.feet);
    const had = called.get(u.id);
    if (had) return had;
    const spot = spareSpot(u.side, spare[u.side] ?? 0, lay.free, lay.feet);
    spare[u.side] = (spare[u.side] ?? 0) + 1;
    called.set(u.id, spot);
    return spot;
  }

  function enter(u: Unit): Actor | null {
    const c = replay.stood(u);
    if (c === null) return null;
    const place = placeOf(u);
    const key = `f${u.id}`;
    rig.drop(key);
    const a = rig.add(
      { key, species: c.species, form: formNo(c.species, c.level), moonlit: c.moonlit, name: kindName(c.species) },
      u.side === 0 ? "critter" : "rival",
      place.x,
      place.y,
    );
    a.left = u.side === 1;
    a.post = place;
    a.bar = { share: share(u), colour: SIDE[u.side] };
    actors.set(u.id, a);
    return a;
  }

  function stand(): void {
    for (const a of actors.values()) rig.drop(a.key);
    actors.clear();
    called.clear();
    spare.fill(0);
    for (const u of fight.units) if (u.alive) enter(u);
  }

  const unitOf = (id: number): Unit | undefined => fight.units.find((u) => u.id === id);

  /** A blow shown on whom it landed: a flash, a few sparks, and its bar as it then stood. */
  function struck(a: Actor, u: Unit, hard: boolean): void {
    // Its bar is brought to what it has left now, not to what this one blow left it: blows land in any order.
    if (a.bar) a.bar.share = share(u);
    a.flash = true;
    rig.later(0.07, () => {
      a.flash = false;
    });
    rig.burst(a.x, middle(a), hard ? 6 : 3, [CREAM, GOLD[2]], hard ? 34 : 22, 0.3);
    // Blows land many to a second: one is heard in so many, the hard ones always.
    if (!hard && rig.now() - at.heard < 0.11) return;
    at.heard = rig.now();
    sounds.blow(hard);
  }

  /** One steps out to whom it strikes, strikes, and steps back to its place. Answers how long until the blow lands. */
  function strike(u: Unit, a: Actor, target: Unit): number {
    const turn = (out.get(u.id) ?? 0) + 1;
    out.set(u.id, turn);
    const mine = (): boolean => out.get(u.id) === turn && actors.get(u.id) === a;
    // It goes to where its target is, or is on its way to: one that has stepped out itself is met there, and one
    // that is coming to strike it is struck where it arrives, so two that strike each other never pass.
    const t = actors.get(target.id);
    const aim = t ? (t.go?.to ?? { x: t.x, y: t.y }) : placeOf(target);
    const far = Math.hypot(aim.x - a.x, aim.y - a.y);
    const steps = far > REACH + 2;
    const to = steps
      ? { x: aim.x - ((aim.x - a.x) / far) * REACH, y: aim.y - ((aim.y - a.y) / far) * REACH + 1 }
      : { x: a.x, y: a.y };
    const reach = steps ? quick(0.12) : 0;
    a.bend = null;
    void (async () => {
      if (steps) await rig.hop(a, to, reach, 4);
      if (!mine()) return;
      a.left = aim.x < a.x;
      a.bend = { sx: 1, sy: -1, lean: a.left ? 3 : -3, turn: 0 };
      await rig.after(quick(0.09));
      if (!mine()) return;
      a.bend = null;
      await rig.hop(a, placeOf(u), quick(0.15), 3);
      if (mine()) a.left = u.side === 1;
    })();
    return reach;
  }

  function fell(a: Actor, id: number): void {
    actors.delete(id);
    out.delete(id);
    a.pose = "fallen";
    a.says = null;
    a.bar = null;
    a.bend = null;
    rig.burst(a.x, a.y - 3, 8, DUST, 30, 0.45);
    sounds.down();
    void (async () => {
      await rig.tween(0.5, (k) => {
        a.alpha = 1 - k;
      });
      // It may have risen again meanwhile, as a new actor under the same key: only the fallen one is taken off.
      if (rig.actor(a.key) === a) rig.drop(a.key);
    })();
  }

  /** Does something when the last blow shown on a critter has landed: at once if none is on its way. */
  function afterBlow(id: number, fn: () => void): void {
    const wait = (struckAt.get(id) ?? 0) - rig.now();
    if (wait > 0.01) rig.later(wait, fn);
    else fn();
  }

  /** One thing that happened in the fight, shown on whoever it happened to. */
  function show(ev: FightEvent): void {
    if (ev.t === "summon" || ev.t === "rise") {
      const u = unitOf(ev.id);
      const a = u && enter(u);
      if (a && ev.t === "rise") rig.burst(a.x, middle(a), 10, [GOLD[2], CREAM], 30, 0.5);
      return;
    }
    const a = "id" in ev ? actors.get(ev.id) : undefined;
    const u = "id" in ev ? unitOf(ev.id) : undefined;
    if (!a || !u) return;
    if (ev.t === "swing") {
      const target = unitOf(ev.target);
      if (target) landing.set(u.id, { on: target.id, at: rig.now() + strike(u, a, target) });
    } else if (ev.t === "hit") {
      // A blow from one that stepped out shows as it gets there; any other shows now.
      const by = landing.get(ev.by);
      const wait = by && by.on === ev.id ? Math.max(0, by.at - rig.now()) : 0;
      struckAt.set(ev.id, Math.max(struckAt.get(ev.id) ?? 0, rig.now() + wait));
      if (wait > 0.01) rig.later(wait, () => struck(a, u, ev.hard));
      else struck(a, u, ev.hard);
    } else if (ev.t === "shot") {
      const target = unitOf(ev.target);
      const to = actors.get(ev.target);
      if (!target || !to) return;
      const life = Math.max(0.1, secs(ev.ticks));
      rig.spark({
        x: a.x,
        y: middle(a),
        vx: (to.x - a.x) / life,
        vy: (middle(to) - middle(a)) / life,
        pull: 0,
        life,
        colour: ev.what === "ability" ? WATER[3] : GOLD[2],
        size: 2,
        pic: null,
      });
    } else if (ev.t === "cast") {
      a.pose = "cast";
      a.says = { text: ev.name, until: rig.now() + 0.9 };
      rig.later(0.4, () => {
        if (a.pose === "cast") a.pose = "idle";
      });
      rig.burst(a.x, middle(a), 8, [WATER[3], CREAM, GOLD[2]], 30, 0.5);
      sounds.move();
    } else if (ev.t === "heal") {
      if (a.bar) a.bar.share = share(u);
      rig.burst(a.x, middle(a), 4, [LEAF, GREEN[4]], 18, 0.5);
    } else if (ev.t === "fall") afterBlow(ev.id, () => (actors.get(ev.id) === a ? fell(a, ev.id) : undefined));
    else if ((ev.t === "move" || ev.t === "leap") && a.go === null && !out.has(u.id)) {
      // Where it went on the board is not shown: it stirs where it stands.
      void rig.hop(a, { x: a.x, y: a.y }, quick(0.14), ev.t === "leap" ? 6 : 2);
    }
  }

  /** Both parties come on from their own sides. Their bars are hung once they stand at their places. */
  async function arrive(): Promise<void> {
    const { free } = rig.lay();
    const far = free.w * 0.45 + 24;
    const bars = new Map([...actors.values()].map((a) => [a, a.bar]));
    await Promise.all(
      [...actors.values()].map((a, i) => {
        const to = { x: a.x, y: a.y };
        a.bar = null;
        a.x += a.left ? far : -far;
        return inTurn(count(4), (n) => {
          const left = 4 - n;
          return rig.hop(a, { x: a.x + (to.x - a.x) / left, y: to.y }, 0.14 + (i % 3) * 0.012, 4);
        });
      }),
    );
    for (const a of actors.values()) {
      a.left = a.role === "rival";
      a.bar = bars.get(a) ?? null;
    }
  }

  /** Those of the side that won hop for it; after a draw nobody does. */
  async function cheer(): Promise<void> {
    const won = m.result === "win" ? 0 : m.result === "loss" ? 1 : -1;
    const glad = fight.units.flatMap((u) => (u.alive && u.side === won ? (actors.get(u.id) ?? []) : []));
    await rig.after(0.4);
    if (glad.length === 0) return;
    if (won === 0) for (const a of glad) rig.burst(a.x, middle(a), 10, [GOLD[1], GOLD[2], CREAM], 40, 0.8);
    await inTurn(count(2), async () => {
      await Promise.all(glad.map((a) => rig.hop(a, { x: a.x, y: a.y }, 0.26, 7)));
    });
  }

  async function play(): Promise<void> {
    if (walksOn) await arrive();
    if (at.skipped) return;
    await rig.after(0.35);
    await rig.tween(secs(replay.ticks), (k) => {
      if (at.skipped) return false;
      const until = Math.ceil(k * replay.ticks);
      while (!fight.over && fight.tick < until) for (const ev of stepFight(fight)) show(ev);
      return !fight.over;
    });
    if (!at.skipped) await cheer();
  }

  return {
    stand,
    async run() {
      if (!at.skipped) await Promise.race([play(), skipped]);
      // However it stopped, the fight is stepped to its end and whoever is left stands as it ended, each at its place.
      at.skipped = true;
      if (replay.plays) while (!fight.over) stepFight(fight);
      out.clear();
      stand();
      for (const a of actors.values()) a.bar = null;
    },
    skip() {
      at.skipped = true;
      gate.open();
      rig.wake();
    },
  };
}
