/** What critters do on the stage beside a throw: answer a touch, be chosen, set off, come home, change form. */
import { critterFrames } from "@sequoia-leaf/figures/critterpics.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { CREAM, GOLD, GREEN, LEAF } from "@sequoia-leaf/kit/palette.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { crsfx } from "./sound.ts";
import { type Actor, count, inTurn, type Rig, type Shown } from "./stage.ts";

const WARM = [GOLD[1], GOLD[2], CREAM] as const;

/** Goes to a point in so many hops. */
const walkTo = (rig: Rig, a: Actor, to: Pt, hops: number, arc: number): Promise<void> =>
  inTurn(count(hops), (n) => {
    const left = hops - n;
    return rig.hop(a, { x: a.x + (to.x - a.x) / left, y: a.y + (to.y - a.y) / left }, 0.15, arc);
  });

/** A critter touched: it ducks, hops and says so. */
export async function boop(rig: Rig, a: Actor): Promise<void> {
  if (a.go || a.hidden) return;
  const f = critterFrames(a.species, a.form);
  crsfx.chirp(f.tall);
  navigator.vibrate?.(8);
  a.named = rig.now() + 2.5;
  a.bend = { sx: 2, sy: -2, lean: 0, turn: 0 };
  await rig.after(0.08);
  a.bend = null;
  rig.spark({ x: a.x, y: a.y - f.tall - 4, vx: 0, vy: -14, pull: 0, life: 0.6, colour: "#e88fb4", size: 2, pic: null });
  await rig.hop(a, { x: a.x, y: a.y }, 0.3, 6);
}

/** One of the first three is picked out: it steps up, the others stand back where they were. */
export function stepUp(rig: Rig, key: string | null, rest: number): void {
  for (const a of rig.actors()) {
    const to = { x: a.x, y: rest + (a.key === key ? 7 : 0) };
    if (Math.abs(a.y - to.y) > 0.5) void rig.hop(a, to, 0.24, a.key === key ? 6 : 2);
  }
}

/** The first critter is taken: it leaps for it, and the two not chosen go off into the woods. */
export async function taken(rig: Rig, key: string): Promise<void> {
  const mine = rig.actor(key);
  if (!mine) return;
  rig.hold(true);
  crsfx.chosen();
  const { free } = rig.lay();
  for (const a of rig.actors()) {
    if (a === mine) continue;
    const away = a.x < mine.x ? free.x - 30 : free.x + free.w + 30;
    a.named = 0;
    const hops = Math.ceil(Math.abs(away - a.x) / 18);
    void inTurn(count(hops), () => rig.hop(a, { x: a.x + Math.sign(away - a.x) * 18, y: a.y }, 0.16, 4)).then(() => {
      a.hidden = true;
      return undefined;
    });
  }
  rig.burst(mine.x, mine.y - 8, 22, WARM, 54, 1);
  await inTurn(count(3), (n) => rig.hop(mine, { x: mine.x, y: mine.y }, 0.3, 9 - n * 2));
  rig.burst(mine.x, mine.y - 8, 14, [LEAF, GREEN[4], GOLD[2]], 44, 0.9);
  await rig.after(0.5);
  rig.hold(false);
}

const DUST = ["#79553a", "#966c4a", CREAM] as const;

/**
 * A meeting on the way, as it is told: the walk stops, the wild step out, dust flies, and they are seen off or
 * the party is set back on its heels. No fight is played: Leaf has fought it already.
 */
export async function meet(rig: Rig, wild: readonly Shown[], won: boolean): Promise<void> {
  if (lessMotion() || wild.length === 0) return;
  const { free, feet } = rig.lay();
  rig.hold(true);
  const out = wild.map((w, i) => rig.add(w, "wild", free.x + free.w + 16 + i * 14, feet + (i % 2) * 3 - 1));
  for (const a of out) a.left = true;
  await Promise.all(out.map((a, i) => walkTo(rig, a, { x: free.x + free.w * 0.84 + i * 13, y: a.y }, 3, 4)));
  const between = free.x + free.w * 0.76;
  await inTurn(count(3), async (n) => {
    rig.burst(between + n * 3 - 3, feet - 5, 9, DUST, 34, 0.45);
    crsfx.hop();
    await rig.after(0.24);
  });
  const reel = won ? out : rig.actors().filter((a) => a.role === "critter");
  for (const a of reel) a.flash = true;
  await rig.after(0.12);
  for (const a of reel) a.flash = false;
  if (won) rig.burst(between, feet - 12, 10, WARM, 40, 0.7);
  await Promise.all(out.map((a) => walkTo(rig, a, { x: free.x + free.w + 24, y: a.y }, 3, won ? 5 : 3)));
  for (const a of out) rig.drop(a.key);
  rig.hold(false);
}

/** The party goes off along the way, one after another. */
export async function setOff(rig: Rig): Promise<void> {
  const hollow = rig.hollow();
  if (!hollow || lessMotion()) return;
  rig.hold(true);
  crsfx.setOff();
  await Promise.all(
    rig.actors().map(async (a, i) => {
      await rig.after(i * 0.09);
      const hops = Math.max(2, Math.round(Math.abs(hollow.way.x - a.x) / 22));
      await walkTo(rig, a, hollow.way, hops, 4);
    }),
  );
  rig.hold(false);
}

/** The party comes in along the way and each goes to its place. */
export async function arrive(rig: Rig): Promise<void> {
  const hollow = rig.hollow();
  if (!hollow || lessMotion()) return;
  rig.hold(true);
  await Promise.all(
    rig.actors().map(async (a, i) => {
      const home = { x: a.x, y: a.y };
      Object.assign(a, { x: hollow.way.x + i * 14, y: hollow.way.y });
      await walkTo(rig, a, home, Math.max(2, Math.round(Math.abs(a.x - home.x) / 22)), 4);
    }),
  );
  rig.hold(false);
}

/**
 * A critter changes form, as the event it is: it comes forward and goes pale, the old shape and the new
 * change places faster and faster, and the new one lands in its colours.
 */
export async function changeForm(rig: Rig, key: string, to: number, name: string): Promise<void> {
  const a = rig.actor(key);
  const hollow = rig.hollow();
  if (!a || !hollow) return;
  const was = a.form;
  const home = { x: a.x, y: a.y };
  rig.hold(true);
  a.named = Infinity;
  await rig.hop(a, { x: hollow.fore.x, y: hollow.fore.y }, 0.4, 8);
  a.left = false;
  crsfx.change();
  a.flash = true;
  // The old shape and the new, by turns, each turn shorter than the last.
  await inTurn(count(11), async (n) => {
    a.form = n % 2 === 0 ? was : to;
    rig.spark({
      x: a.x + ((n * 7) % 16) - 8,
      y: a.y - 2,
      vx: 0,
      vy: -34,
      pull: 0,
      life: 0.5,
      colour: WARM[n % 3] ?? CREAM,
      size: 1,
      pic: null,
    });
    a.bend = { sx: n % 2, sy: 1 + (n % 2), lean: 0, turn: 0 };
    await rig.after(lessMotion() ? 0.12 : Math.max(0.05, 0.24 * 0.82 ** n));
  });
  a.form = to;
  a.name = name;
  a.bend = { sx: -2, sy: 4, lean: 0, turn: 0 };
  await rig.after(0.09);
  a.flash = false;
  a.bend = null;
  crsfx.changed();
  navigator.vibrate?.([12, 30, 24]);
  const f = critterFrames(a.species, to);
  rig.burst(a.x, a.y - f.tall / 2, 26, WARM, 66, 1.1);
  rig.burst(a.x, a.y - f.tall / 2, 14, [LEAF, GREEN[4]], 40, 1.3);
  await inTurn(count(2), () => rig.hop(a, { x: a.x, y: a.y }, 0.32, 8));
  await rig.after(1.1);
  a.named = rig.now() + 2;
  await rig.hop(a, home, 0.4, 7);
  rig.hold(false);
}
