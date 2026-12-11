/**
 * A throw, on the stage. The jar leaves the hand in an arc, takes the critter in, lands and rocks. It rocks
 * for as long as Leaf has not answered, and then plays the end Leaf gave it: sealed (a catch, a new species
 * and a moonlit one each their own, and better in that order), or burst, the critter out again or gone.
 * The page never knows the end before Leaf says it: `end` only tells this what to show.
 */
import type { Jar } from "@sequoia-leaf/critters/shapes.ts";
import { critterFrames } from "@sequoia-leaf/figures/critterpics.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { CREAM, GOLD, GREEN, LEAF } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx, Pt } from "@sequoia-leaf/kit/util.ts";

import { crsfx } from "./sound.ts";
import { type Actor, count, inTurn, type Rig } from "./stage.ts";
import { jarBody, jarLid, jarShut } from "./things.ts";

export type Feel = "catch" | "new" | "moonlit";
export type End =
  | { readonly is: "caught"; readonly feel: Feel }
  | { readonly is: "slipped" }
  | { readonly is: "gone" }
  | { readonly is: "refused" };

export interface Toss {
  /** What Leaf said of the throw: the end is played from wherever the jar has got to. */
  end(e: End): void;
  /** Over once the end has been played. */
  readonly done: Promise<End>;
}

const MOON = ["#8faad6", "#d3e6ff", "#ffffff"] as const;
const SHARDS: Readonly<Record<Jar, readonly string[]>> = {
  clay: ["#b0483a", "#e67967", "#f4a08c"],
  glass: ["#4a7fc0", "#6fb0e8", "#b6e2f7"],
  amber: [GOLD[0], GOLD[1], GOLD[2]],
};
// The least and most a jar rocks before it shows its end, and how long one rock takes, in seconds.
const ROCKS = { caught: 3, slipped: 1, each: 0.62 } as const;

interface JarNow {
  x: number;
  y: number;
  /** Eighths of a turn. */
  turn: number;
  lean: number;
  open: boolean;
  shown: boolean;
  rays: number;
  beam: number;
}

/** Where the jar waits in the hand before it is thrown, in the art's pixels. */
export function handAt(rig: Rig): Pt {
  const { free, feet } = rig.lay();
  return { x: Math.round(free.x + free.w * 0.24), y: feet + 7 };
}

function drawJar(g: Ctx, jar: Jar, j: JarNow): void {
  if (!j.shown) return;
  const pic = j.open ? jarBody(jar) : jarShut(jar);
  g.save();
  g.translate(Math.round(j.x), Math.round(j.y));
  if (j.turn !== 0) {
    g.translate(0, -Math.round(pic.height / 2));
    g.rotate((j.turn * Math.PI) / 4);
    g.translate(0, Math.round(pic.height / 2));
  }
  if (j.lean !== 0) g.transform(1, 0, -j.lean / pic.height, 1, 0, 0);
  g.drawImage(pic, -Math.round(pic.width / 2), -pic.height + 1);
  g.restore();
}

/** Light standing behind a sealed jar: rays for a new species, a beam from the moon for a moonlit one. */
function drawLight(g: Ctx, j: JarNow, t: number, top: number): void {
  if (j.rays > 0) {
    const turn = Math.floor(t * 6);
    for (let i = 0; i < 12; i++) {
      const a = ((i + (turn % 2) * 0.5) / 12) * Math.PI * 2;
      const colour = i % 2 === 0 ? GOLD[2] : GOLD[1];
      g.globalAlpha = 0.5 * j.rays;
      for (let r = 9; r < 9 + 26 * j.rays; r += 2)
        R(g, Math.round(j.x + Math.cos(a) * r), Math.round(j.y - 8 + Math.sin(a) * r), 2, 2, colour);
    }
    g.globalAlpha = 1;
  }
  if (j.beam > 0) {
    for (const [half, alpha] of [
      [15, 0.1],
      [10, 0.14],
      [5, 0.2],
    ] as const) {
      g.globalAlpha = alpha * j.beam;
      R(g, Math.round(j.x - half), top, half * 2, Math.round(j.y - top), MOON[1]);
    }
    g.globalAlpha = 1;
  }
}

/** The jar standing in the hand, a little way up and down by the clock, until it is thrown; or wherever a hand carries it (`carried`). */
export function showInHand(rig: Rig, jar: Jar, honey: boolean, carried: () => Pt | null = () => null): void {
  rig.draws((g, t) => {
    const held = carried();
    const at = held ?? handAt(rig);
    const up = held ? 0 : Math.floor(t * 2.2) % 2;
    drawJar(g, jar, { x: at.x, y: at.y - up, turn: 0, lean: 0, open: false, shown: true, rays: 0, beam: 0 });
    if (honey)
      for (let i = 0; i < 2; i++) R(g, at.x - 3 + i * 5, at.y - 13 - ((Math.floor(t * 5) + i * 2) % 4), 1, 2, GOLD[1]);
  });
}

async function caught(rig: Rig, target: Actor, j: JarNow, feel: Feel): Promise<void> {
  crsfx.seal();
  await rig.tween(0.12, (k) => (j.y = target.y - Math.sin(k * Math.PI) * 3));
  if (feel === "moonlit") crsfx.moonlit();
  else if (feel === "new") crsfx.fresh();
  else crsfx.caught();
  navigator.vibrate?.(feel === "catch" ? 12 : [14, 40, 14, 40, 30]);
  const gold = [GOLD[1], GOLD[2], CREAM];
  rig.burst(j.x, j.y - 8, feel === "catch" ? 12 : 22, feel === "moonlit" ? MOON : gold, 46);
  if (feel === "new") {
    void rig.tween(0.3, (k) => (j.rays = k));
    await rig.after(0.35);
    rig.burst(j.x, j.y - 10, 18, [LEAF, GREEN[4], GOLD[2]], 62, 1.1);
  }
  if (feel === "moonlit") {
    void rig.tween(0.5, (k) => (j.beam = k));
    const { free } = rig.lay();
    for (const i of count(34))
      rig.later(i * 0.05, () =>
        rig.spark({
          x: j.x + ((i * 37) % 40) - 20,
          y: free.y + ((i * 13) % 20),
          vx: 0,
          vy: 16 + (i % 5) * 4,
          pull: 0,
          life: 1.6,
          colour: MOON[i % 3] ?? MOON[1],
          size: i % 4 === 0 ? 2 : 1,
          pic: null,
        }),
      );
    await rig.after(1.7);
  }
  // Out it comes, beside its jar: yours now.
  await rig.after(feel === "catch" ? 0.25 : 0.5);
  j.open = true;
  Object.assign(target, { hidden: false, flash: false, bend: null, lift: 0, x: j.x + 13, y: target.y, left: true });
  rig.burst(target.x, target.y - 6, 8, feel === "moonlit" ? MOON : gold, 30);
  await inTurn(count(feel === "catch" ? 2 : 3), async () => {
    crsfx.hop();
    await rig.hop(target, { x: target.x, y: target.y }, 0.3, 6);
  });
  if (feel !== "catch") await rig.after(0.5);
  // The light stays a little while it is looked at, then dims: a beam stays on a moonlit one.
  void rig.tween(1.2, (k) => {
    j.rays = Math.min(j.rays, 1 - k);
    j.beam = Math.min(j.beam, 1 - k * 0.55);
  });
}

async function burst(rig: Rig, target: Actor, jar: Jar, j: JarNow, home: Pt, gone: boolean): Promise<void> {
  crsfx.burst();
  navigator.vibrate?.(20);
  j.shown = false;
  rig.burst(j.x, j.y - 6, 14, SHARDS[jar], 58, 0.8);
  rig.spark({ x: j.x, y: j.y - 12, vx: -18, vy: -70, pull: 190, life: 0.9, colour: CREAM, size: 1, pic: jarLid(jar) });
  Object.assign(target, { hidden: false, flash: false, bend: null, lift: 0, x: j.x, y: home.y });
  await rig.hop(target, { x: home.x, y: home.y }, 0.34, 9);
  if (!gone) {
    await rig.hop(target, home, 0.22, 3);
    target.left = true;
    return;
  }
  crsfx.away();
  const { free } = rig.lay();
  const hops = Math.ceil((free.x + free.w + 40 - home.x) / 18);
  await inTurn(count(hops), (i) => rig.hop(target, { x: home.x + 16 + i * 18, y: home.y }, 0.13, 4));
  target.hidden = true;
}

/** Throws a jar at whoever stands on the stage. `from` is where a hand let it go, if it was flung. */
export function toss(rig: Rig, target: Actor, jar: Jar, honey: boolean, from: Pt | null = null): Toss {
  const hand = from ?? handAt(rig);
  const home = { x: target.x, y: target.y };
  const f = critterFrames(target.species, target.form);
  const j: JarNow = { x: hand.x, y: hand.y, turn: 0, lean: 0, open: false, shown: true, rays: 0, beam: 0 };
  const said = { end: null as End | null };
  // A jar that will burst rocks once or twice first, so a second rock promises nothing.
  const before = ROCKS.slipped + (Math.floor(rig.now() * 10) % 2);
  const top = Math.round(rig.lay().free.y);
  rig.draws((g, t) => {
    drawLight(g, j, t, top);
    drawJar(g, jar, j);
  });
  rig.grabs(null);
  rig.hold(true);

  async function play(): Promise<End> {
    const quick = lessMotion();
    const over = { x: home.x, y: home.y - f.tall - 9 };
    await rig.tween(0.13, (k) => (j.y = hand.y + Math.sin(k * Math.PI) * 2));
    crsfx.whoosh();
    const high = Math.max(22, (hand.y - over.y) * 0.5 + 26);
    await rig.tween(quick ? 0.2 : 0.56, (k) => {
      j.x = hand.x + (over.x - hand.x) * k;
      j.y = hand.y + (over.y - hand.y) * k - Math.sin(k * Math.PI) * high;
      j.turn = Math.floor(k * 9) % 8;
      if (honey && Math.floor(k * 20) % 2 === 0)
        rig.spark({ x: j.x, y: j.y - 5, vx: 0, vy: 12, pull: 60, life: 0.5, colour: GOLD[1], size: 1, pic: null });
    });
    // It hangs open over the critter, which goes pale and is drawn up into it.
    Object.assign(j, { turn: 4, open: true });
    target.flash = true;
    crsfx.gulp();
    await rig.tween(0.3, (k) => {
      target.bend = { sx: -Math.round(f.w * k * 0.8), sy: -Math.round(f.h * k * 0.8), lean: 0, turn: 0 };
      target.lift = k * (f.tall + 4);
      if (Math.floor(k * 12) % 3 === 0)
        rig.spark({
          x: home.x + (k - 0.5) * 8,
          y: home.y - target.lift,
          vx: 0,
          vy: -30,
          pull: 0,
          life: 0.25,
          colour: CREAM,
          size: 1,
          pic: null,
        });
    });
    target.hidden = true;
    Object.assign(j, { turn: 0, open: false });
    await rig.tween(0.24, (k) => (j.y = over.y + (home.y - over.y) * k * k));
    crsfx.land();
    rig.burst(j.x, home.y, 6, ["#79553a", "#966c4a"], 26, 0.35);
    await rig.tween(0.16, (k) => (j.y = home.y - Math.sin(k * Math.PI) * 4));
    j.y = home.y;

    // It rocks while Leaf decides, and at least as often as its end asks.
    const rocked = (n: number): boolean => {
      const e = said.end;
      if (rig.gone() || e?.is === "refused") return true;
      if (e?.is === "caught") return n >= ROCKS.caught;
      return e !== null && n >= before;
    };
    const rock = async (n: number): Promise<void> => {
      if (rocked(n)) return;
      await rig.after(n > ROCKS.caught ? 0.5 : 0.2);
      crsfx.rock(Math.min(n, 5));
      await rig.tween(ROCKS.each - 0.2, (k) => {
        j.lean = Math.round(Math.sin(k * Math.PI * 2) * 3);
        j.y = home.y - (Math.abs(j.lean) > 1 ? 1 : 0);
      });
      j.lean = 0;
      return rock(n + 1);
    };
    await rock(0);
    if (rig.gone()) return { is: "refused" };
    const e = said.end ?? { is: "refused" };
    if (e.is === "caught") await caught(rig, target, j, e.feel);
    else if (e.is === "refused") {
      // Leaf did nothing: the jar opens and it steps out as it was.
      j.shown = false;
      Object.assign(target, { hidden: false, flash: false, bend: null, lift: 0, x: home.x, y: home.y });
    } else await burst(rig, target, jar, j, home, e.is === "gone");
    rig.hold(false);
    return e;
  }

  return {
    end(e) {
      said.end ??= e;
    },
    done: play(),
  };
}
