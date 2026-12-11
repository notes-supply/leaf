/**
 * A match watched: both parties take the stage and the fight is played as it was fought, stepped from its
 * replay (`replay.ts`) as the stage's clock goes, the way the raid plays its fights back. The board lies on its
 * side: this player's party at the left, the other's at the right, its columns as depth. It can be skipped at
 * any moment, and whoever is left then stands as the fight ended.
 */
import type { Match } from "@sequoia-leaf/critters/shapes.ts";
import { critterFrames } from "@sequoia-leaf/figures/critterpics.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { CORAL, CREAM, GOLD, GREEN, INK, LEAF, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { stepFight } from "@sequoia-leaf/raid/fight/engine.ts";
import type { FightEvent, Unit } from "@sequoia-leaf/raid/fight/types.ts";
import { colOf, COLS, rowOf, ROWS } from "@sequoia-leaf/raid/hex.ts";

import { openReplay, paceOf } from "./replay.ts";
import { crsfx } from "./sound.ts";
import { type Actor, count, inTurn, type Rig } from "./stage.ts";
import { formNo, kindName } from "./told.ts";

export interface Watched {
  /** Puts whoever still stands where they are now. The stage asks whenever it lays itself out. */
  readonly stand: () => void;
  /** Plays the fight: done at its end, or as soon as it is skipped. */
  readonly run: () => Promise<void>;
  readonly skip: () => void;
}

// In pixels of the art: a column of the board is so much nearer, and every other one stands a little aside.
const DEPTH = 5;
const ASIDE = 3;
const BAR = 12;
const DUST = ["#79553a", "#966c4a", CREAM] as const;
const SIDE = [LEAF, CORAL] as const;

const face = (a: Actor, x: number): void => {
  if (Math.abs(x - a.x) >= 1) a.left = x < a.x;
};
/** Half-way up one, where a blow lands and a shot leaves from. */
const middle = (a: Actor): number => a.y - critterFrames(a.species, a.form).tall / 2;

export function watchMatch(rig: Rig, m: Match): Watched {
  const replay = openReplay(m);
  const { fight } = replay;
  const pace = paceOf(replay.ticks);
  const secs = (ticks: number): number => ticks / pace;
  const actors = new Map<number, Actor>();
  const at = { skipped: !replay.plays || lessMotion(), struck: -1 };
  const gate = { open: (): void => {} };
  const skipped = new Promise<void>((done) => {
    gate.open = done;
  });

  function spot(cell: number): Pt {
    const { free, feet } = rig.lay();
    const [row, col] = [rowOf(cell), colOf(cell)];
    const along = (ROWS - 1 - row) / (ROWS - 1);
    const lane = col - (COLS - 1) / 2 + (row % 2 === 1 ? 0.5 : 0);
    return {
      x: Math.round(free.x + free.w * (0.06 + 0.86 * along) + (col % 2 === 1 ? ASIDE : -ASIDE)),
      y: Math.round(feet + 4 + lane * DEPTH),
    };
  }

  function enter(u: Unit): Actor | null {
    const c = replay.stood(u);
    if (c === null) return null;
    const { x, y } = spot(u.cell);
    const key = `f${u.id}`;
    rig.drop(key);
    const a = rig.add(
      { key, species: c.species, form: formNo(c.species, c.level), moonlit: c.moonlit, name: kindName(c.species) },
      u.side === 0 ? "critter" : "rival",
      x,
      y,
    );
    a.left = u.side === 1;
    actors.set(u.id, a);
    return a;
  }

  function stand(): void {
    for (const a of actors.values()) rig.drop(a.key);
    actors.clear();
    for (const u of fight.units) if (u.alive) enter(u);
  }

  /** Over each one still up: how much it has left, in its side's colour. */
  function bars(g: CanvasRenderingContext2D): void {
    for (const u of fight.units) {
      const a = actors.get(u.id);
      if (!a || !u.alive || a.hidden) continue;
      const f = critterFrames(a.species, a.form);
      const [x, y] = [Math.round(a.x - BAR / 2), Math.round(a.y - a.lift - f.tall - 5)];
      R(g, x - 1, y - 1, BAR + 2, 3, INK);
      R(g, x, y, BAR, 1, "#4a3340");
      R(g, x, y, Math.max(1, Math.round((BAR * Math.max(0, u.hp)) / Math.max(1, u.maxHp))), 1, SIDE[u.side]);
    }
  }

  function moved(a: Actor, cell: number, seconds: number, arc: number): void {
    const to = spot(cell);
    face(a, to.x);
    void rig.hop(a, to, seconds, arc);
  }

  function struck(a: Actor, hard: boolean): void {
    a.flash = true;
    rig.later(0.07, () => {
      a.flash = false;
    });
    rig.burst(a.x, middle(a), hard ? 6 : 3, [CREAM, GOLD[2]], hard ? 34 : 22, 0.3);
    // Blows land many to a second: one is heard in so many, the hard ones always.
    if (!hard && rig.now() - at.struck < 0.11) return;
    at.struck = rig.now();
    crsfx.blow(hard);
  }

  function fell(a: Actor, id: number): void {
    actors.delete(id);
    a.pose = "fallen";
    a.says = null;
    rig.burst(a.x, a.y - 3, 8, DUST, 30, 0.45);
    crsfx.down();
    void (async () => {
      await rig.tween(0.5, (k) => {
        a.alpha = 1 - k;
      });
      // It may have risen again meanwhile, as a new actor under the same key: only the fallen one is taken off.
      if (rig.actor(a.key) === a) rig.drop(a.key);
    })();
  }

  /** One thing that happened in the fight, shown on whoever it happened to. */
  function show(ev: FightEvent): void {
    if (ev.t === "summon" || ev.t === "rise") {
      const u = fight.units.find((o) => o.id === ev.id);
      const a = u && enter(u);
      if (a && ev.t === "rise") rig.burst(a.x, middle(a), 10, [GOLD[2], CREAM], 30, 0.5);
      return;
    }
    const a = "id" in ev ? actors.get(ev.id) : undefined;
    if (!a) return;
    if (ev.t === "move")
      moved(a, ev.to, Math.max(0.08, secs(ev.ticks)), critterFrames(a.species, a.form).flies ? 0 : 2);
    else if (ev.t === "leap") {
      crsfx.hop();
      moved(a, ev.to, 0.26, 9);
    } else if (ev.t === "swing") {
      const t = actors.get(ev.target);
      if (t) face(a, t.x);
      a.bend = { sx: 1, sy: -1, lean: a.left ? 3 : -3, turn: 0 };
      rig.later(0.09, () => {
        a.bend = null;
      });
    } else if (ev.t === "shot") {
      const [from, to] = [spot(ev.from), spot(ev.to)];
      face(a, to.x);
      const life = Math.max(0.1, secs(ev.ticks));
      rig.spark({
        x: from.x,
        y: middle(a),
        vx: (to.x - from.x) / life,
        vy: (to.y - from.y) / life,
        pull: 0,
        life,
        colour: ev.what === "ability" ? WATER[3] : GOLD[2],
        size: 2,
        pic: null,
      });
    } else if (ev.t === "hit") struck(a, ev.hard);
    else if (ev.t === "cast") {
      a.pose = "cast";
      a.says = { text: ev.name, until: rig.now() + 0.9 };
      rig.later(0.4, () => {
        if (a.pose === "cast") a.pose = "idle";
      });
      rig.burst(a.x, middle(a), 8, [WATER[3], CREAM, GOLD[2]], 30, 0.5);
      crsfx.move();
    } else if (ev.t === "heal") rig.burst(a.x, middle(a), 4, [LEAF, GREEN[4]], 18, 0.5);
    else if (ev.t === "fall") fell(a, ev.id);
  }

  /** Both parties come on from their own sides. */
  async function arrive(): Promise<void> {
    const { free } = rig.lay();
    const far = free.w * 0.45 + 24;
    await Promise.all(
      [...actors.values()].map((a, i) => {
        const to = { x: a.x, y: a.y };
        a.x += a.left ? far : -far;
        return inTurn(count(4), (n) => {
          const left = 4 - n;
          return rig.hop(a, { x: a.x + (to.x - a.x) / left, y: to.y }, 0.14 + (i % 3) * 0.012, 4);
        });
      }),
    );
  }

  /** Those of the side that won hop for it; after a draw nobody does. */
  async function cheer(): Promise<void> {
    const won = m.result === "win" ? 0 : m.result === "loss" ? 1 : -1;
    const glad = fight.units.flatMap((u) => (u.alive && u.side === won ? (actors.get(u.id) ?? []) : []));
    await rig.after(0.25);
    if (glad.length === 0) return;
    if (won === 0) for (const a of glad) rig.burst(a.x, middle(a), 10, [GOLD[1], GOLD[2], CREAM], 40, 0.8);
    await inTurn(count(2), async () => {
      await Promise.all(glad.map((a) => rig.hop(a, { x: a.x, y: a.y }, 0.26, 7)));
    });
  }

  async function play(): Promise<void> {
    await arrive();
    if (at.skipped) return;
    rig.draws(bars);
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
      // However it stopped, the fight is stepped to its end and whoever is left stands as it ended.
      at.skipped = true;
      if (replay.plays) while (!fight.over) stepFight(fight);
      rig.draws(null);
      const settled = [...actors.values()].every((a) => a.go === null && a.pose !== "fallen" && a.alpha === 1);
      const same = fight.units.every((u) => actors.has(u.id) === (u.alive && replay.stood(u) !== null));
      if (!settled || !same) stand();
      for (const a of actors.values()) a.says = null;
    },
    skip() {
      at.skipped = true;
      gate.open();
      rig.wake();
    },
  };
}
