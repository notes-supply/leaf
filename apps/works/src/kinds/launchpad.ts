/**
 * The launch pad on the page (tier 8): a pale slab over five tiles by five, with its gantry, its rocket
 * standing on it in stages as its hull sections and fuel fill, and a band of pips round its edge that
 * fills with its charged cells and falls back on each beat (`art/launchpad.ts`). What it holds is read
 * once, by the rules' `padAt`, for its picture as for its words. At a launch its rocket rises off the
 * top of the screen and leaves a pale trail for 3 seconds (`fx.ts` holds when, as the page counted it).
 *
 * Its card shows each part filling, its charged cells by bars and in all, how long until every charged
 * cell loses a bar, the most it has held since its last launch or since the yard was opened and what
 * came in over the last minute (as the page counted them, `pads.ts`), and a button for each rocket the
 * yard may set it to (`padRockets`: the test rocket and the rocket, and from tier 10 each researched),
 * which names the rocket the card showed it set to. Setting it to another takes nothing out, so a
 * button says nothing more than its rocket's name. Its kind's card lists what each such rocket takes.
 */
import {
  CHARGED,
  direction,
  goal,
  GOALS,
  kind,
  outsAs,
  padAt,
  type PadReading,
  type Rocket,
  secondsTo,
} from "@sequoia-leaf/factory";
import type { Action, Block, Row, Stat } from "@sequoia-leaf/kit/card.ts";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { perMinute, whole } from "@sequoia-leaf/kit/say.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import {
  launchpadIcon,
  launchpadOf,
  launchRocket,
  launchTrail,
  litPip,
  PAD,
  PIP_AT,
  PIPS,
  ROCKET_FOOT,
  TALL,
  TRAIL_PIECE,
} from "../art/launchpad.ts";
import { LILAC } from "../art/pal.ts";
import { risenFor } from "../fx.ts";
import type { Hands, StandingPrint } from "../ui/cards.ts";
import { itemRef } from "../ui/refs.ts";
import type { KindPage } from "./kind.ts";

const LAUNCHPAD = kind("launchpad");
/** Seconds a launch is shown for: its rocket's rise and its trail fading. */
const SHOWN = 3;

/** Its way out, facing `d`: the tile of its box it leaves from, counted from its box's corner (its own tile is the middle, two in), and the way things leave. */
function outOf(d: number): readonly [number, number, number] {
  const o = outsAs(LAUNCHPAD, d)[0];
  return o ? [o.dx + 2, o.dy + 2, o.way] : [4, 2, d];
}

/** How its picture stands: how far its rocket is built (0 to 4: whole only once it holds every part), and how many of its pips are lit. */
export function lookOf(p: PadReading | null): { stage: number; lit: number } {
  if (!p) return { stage: 0, lit: 0 };
  const [has, need] = p.parts.reduce(([h, n], q) => [h + q.held, n + q.need], [0, 0]);
  const stage = p.ready ? 4 : Math.min(3, Math.floor((need === 0 ? 0 : has / need) * 4));
  return { stage, lit: Math.min(PIPS, Math.round((p.charged / Math.max(1, p.rocket.cells)) * PIPS)) };
}

/** What each rocket the yard may set it to takes, for its kind's card. */
const rockets = (p: { readonly rockets: readonly Rocket[] }): Row[] =>
  p.rockets.map((r) => ({
    label: r.name,
    things: [
      ...r.parts.map((q) => ({ ref: itemRef(q.item), note: whole(q.need) })),
      { ref: itemRef(CHARGED.gives), note: `${whole(r.cells)} at once` },
    ],
  }));

/** What it holds: each part filling, its charged cells by bars, and the cells with no charge leaving by its front. */
function holding(p: StandingPrint): Row[] {
  const pad = p.launch?.pad;
  if (!pad) return [];
  return [
    {
      label: "Parts",
      things: pad.parts.map((q) => ({ ref: itemRef(q.item), note: `${whole(q.held)} of ${whole(q.need)}` })),
    },
    {
      label: `Charged cells, ${whole(pad.charged)} of ${whole(pad.rocket.cells)}`,
      things: CHARGED.bars
        .toReversed()
        .map((n) => ({ ref: itemRef(n), note: whole(pad.bars[CHARGED.bars.indexOf(n)] ?? 0) })),
    },
    ...(pad.plain > 0
      ? [
          {
            label: `Leaving to the ${direction(p.straight)}`,
            things: [{ ref: itemRef(CHARGED.plain), note: whole(pad.plain) }],
          },
        ]
      : []),
  ];
}

/** The goal a yard's launches count toward until it keeps its log, by its own title. */
const LOG = GOALS[goal("launchlog")]?.title ?? "";

/** What a launch is for: the rockets the yard has launched, and, until it keeps its log, the goal they count toward. */
function launches(p: StandingPrint): Stat[] {
  const l = p.launch;
  if (!l?.pad) return [];
  const counted: Stat[] = [{ label: "Full launches", value: whole(l.launched) }];
  if (l.pad.rocket.id === "test") return [{ label: "Test flights", value: whole(l.tests) }, ...counted];
  return l.logged ? counted : [...counted, { label: "Counts toward", value: LOG }];
}

/** How long a cell charged to its last bar lives, in minutes: a beat for each bar (600 ticks a minute). */
const CELL_LIFE = (CHARGED.bars.length * CHARGED.beat) / 600;

/** The beat to come, the most it has held since its last launch or since the yard was opened, and what came in over the last minute, as its card says them. */
function said(p: StandingPrint): Block[] {
  const l = p.launch;
  const pad = l?.pad;
  if (!l || !pad || pad.done) return [];
  const blocks: Block[] = [
    {
      body: pad.sustained
        ? "The Relay keeps cells charged in this pad."
        : `Every charged cell loses a bar in ${secondsTo(l.toBeat)}.`,
    },
  ];
  const c = l.counted;
  if (c && pad.ready) {
    const flat = !pad.sustained && c.stood && c.most < pad.rocket.cells ? " Cells go flat as fast as they come." : "";
    const since = c.sinceLaunch ? "its last launch" : "you opened the yard";
    blocks.push({ body: `The most it has held since ${since}: ${whole(c.most)}.${flat}` });
    const over = c.seconds >= 60 ? "the last minute" : `the last ${c.seconds} second${c.seconds === 1 ? "" : "s"}`;
    const holds = whole(pad.rocket.cells);
    blocks.push({
      body: pad.sustained
        ? `In ${over}, ${whole(c.came)} charged cells came in.`
        : `In ${over}, ${whole(c.came)} charged cells came in. To hold ${holds} at once, it needs about ${perMinute((pad.rocket.cells * 1.1) / CELL_LIFE)}.`,
    });
  }
  return blocks;
}

/**
 * A button for each rocket the yard may set it to: the one it is set to lit; each names the rocket the card shows it set
 * to. Once its test is done (`PadReading.done`), the rocket's stands out: that is where it goes next.
 */
export function rocketButtons(p: StandingPrint, hands: Pick<Hands, "act">): Action[] {
  const pad = p.launch?.pad;
  if (!pad) return [];
  return (p.launch?.rockets ?? []).map((r) => ({
    label: r.name,
    look: pad.done && r.id === "plain" ? "sm" : "wood sm",
    lit: r.n === pad.rocket.n,
    on: () => {
      if (r.n === pad.rocket.n) return;
      if (hands.act({ do: "recipe", x: p.x, y: p.y, item: r.sets, was: pad.rocket.sets })) sfx.tap();
    },
  }));
}

export const launchpad: KindPage = {
  picture: () => launchpadIcon(),
  draw(_art, y, at) {
    const pad = at.real ? padAt(y, at.i) : null;
    const { stage, lit } = lookOf(pad);
    const test = (pad?.rocket.id ?? "test") === "test";
    at.put(launchpadOf(outOf(at.d), test, stage, pad?.ready === true), at.x - PAD, at.top - PAD - TALL, at.z, at.a);
    // Its lit pips over the slab's band, the first `lit` of them.
    const pip = litPip();
    for (let p = 0; p < lit; p++) {
      const [px = 0, py = 0] = PIP_AT[p] ?? [];
      at.put(pip, at.x + px, at.top + py, at.z + 0.001, at.a);
    }
    // A launch: its rocket rises off the top of the screen, faster and faster, and its pale trail fades.
    const since = at.real && !lessMotion() ? risenFor(y, at.i, at.t, SHOWN) : null;
    if (since !== null) {
      const fx = at.x + ROCKET_FOOT.x;
      const foot = at.top + ROCKET_FOOT.y;
      const rise = Math.round(30 * since + 220 * since * since);
      const gone = foot - rise < -at.seenY - 80;
      // The trail, in pieces from the pad up to the rocket or the top of the screen, fainter toward the pad and fading.
      const pieces = Math.ceil(Math.min(rise, foot + at.seenY + 80) / TRAIL_PIECE);
      const fade = Math.max(0, 1 - since / SHOWN);
      for (let k = 0; k < pieces; k++)
        at.put(launchTrail(), fx - 1, foot - (k + 1) * TRAIL_PIECE, at.z + 0.02, fade * (0.25 + (0.45 * k) / pieces));
      const up = launchRocket(test);
      if (!gone) at.put(up, fx - up.width / 2, foot - rise - up.height + 6, at.z + 0.03, at.a);
    }
    return at.top + 4;
  },
  lamps: (y, i, x, foot, _at, out) => {
    // Its one small lilac light, at the top of its gantry, while it holds all its rocket takes but its cells.
    if (padAt(y, i)?.ready) out.push({ x: x - 20, y: foot - 74, r: 2, power: 0.35, reach: false });
  },
  pointer: "bare",
  rows: rockets,
  standing: {
    rows: holding,
    blocks: said,
    stats: launches,
    actions: (_art, p, hands) => [
      { label: "Sky Islands", look: "blue sm", on: () => hands.panel("sky") },
      ...(p.launch?.project ? [{ label: p.launch.project, look: "blue sm", on: () => hands.panel("orbit") }] : []),
      ...rocketButtons(p, hands),
    ],
  },
  holdsOwn: true,
  map: [LILAC[2], LILAC[1]],
  mapMid: { colour: LILAC[4], lit: (y, i) => padAt(y, i)?.ready === true },
  dot: LILAC[3],
  dock: 22,
  faces: true,
};
