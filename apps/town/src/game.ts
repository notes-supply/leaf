import { DAY_MS, utcDay } from "@sequoia-leaf/core";
import type { Body, Dir } from "@sequoia-leaf/kit/skin.ts";
import type { Pt, Rect } from "@sequoia-leaf/kit/util.ts";
import { seedOf, stagedBy } from "@sequoia-leaf/town/clock.ts";
import type { Doing as FolkDoing, Townsperson } from "@sequoia-leaf/town/folk.ts";
import type { SeatAt } from "@sequoia-leaf/town/map/kinds.ts";
import { RESTS } from "@sequoia-leaf/town/map/map.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

import type { FolkArt } from "./folkart.ts";
import type { GameId, Toward } from "./games.ts";
import type { Deeds, Moment, Tone } from "./guild.ts";
import type { Place } from "./screen.ts";

/** A place whose card opens in the town's panel: every place but the Hollow, which opens Critters over the town. */
export type CardPlace = Exclude<PlaceId, "hollow">;
export type PanelId = CardPlace | "profile";

export interface Seat {
  x: number;
  y: number;
  dir: Dir;
  from: Pt;
  at: SeatAt;
  taken: boolean;
  yours?: boolean;
}

export const SEATS: Seat[] = RESTS.map((r) => ({
  x: r.x,
  y: r.y,
  dir: r.dir,
  from: { ...r.from },
  at: r.at,
  taken: false,
  yours: r.yours,
}));
export type Doing = FolkDoing | "table" | "grove" | "home";

export interface Who {
  name: string;
  rank: string;
  level: number;
  voice: number;
}

export type Move =
  | { readonly kind: "still" }
  | { readonly kind: "walking"; readonly path: Pt[]; readonly done: (() => void) | null }
  | {
      readonly kind: "toSeat";
      readonly seat: Seat;
      readonly path: Pt[];
      readonly done: ((sat: Seat | null) => void) | null;
    }
  | { readonly kind: "seated"; readonly seat: Seat }
  | { readonly kind: "puppet"; readonly seat: Seat | null };

export interface Actor {
  id: string;
  who: Who;
  body: Body | null;
  folk: { t: Townsperson; art: FolkArt } | null;
  lift: number;
  dozing: number | null;
  you: boolean;
  x: number;
  y: number;
  aside: Pt;
  dir: Dir;
  side: -1 | 1;
  speed: number;
  move: Move;
  readonly seat: Seat | null;
  readonly goal: Seat | null;
  readonly path: readonly Pt[];
  walked: number;
  moving: boolean;
  sat: number;
  hold: number;
  hop: number;
  hops: number;
  say: string;
  sayFor: number;
  // A line of your own the server has not yet said: drawn faint.
  sayDim: boolean;
  alpha: number;
  away: boolean;
  doing: Doing;
  carry: boolean;
  greeted: number;
  named: number;
}

export const ROOM = "town";
export const SEED = seedOf(ROOM);

export interface Game {
  t: number;
  now: number;
  player: Actor | null;
  cinfy: Actor | null;
  folk: Actor[];
  visitors: Actor[];
  cam: Pt;
  view: { w: number; h: number; z: number; dpr: number };
  panel: string | null;
  home: boolean;
  near: string | null;
  where: Place;
  dark: number;
  stall: number;
}

export const G: Game = {
  t: 0,
  now: 0,
  player: null,
  cinfy: null,
  folk: [],
  visitors: [],
  cam: { x: 96, y: 0 },
  view: { w: 320, h: 190, z: 4, dpr: 1 },
  panel: null,
  home: false,
  near: null,
  where: "town",
  dark: 0,
  stall: 0,
};

export interface Prompted {
  name: string;
  prompt: Pt;
}

export const show: {
  prompt: Prompted | null;
  promptT: number;
  dest: Pt | null;
  touch: boolean;
  sign: Rect | null;
  hover: Rect | null;
  pointed: Actor | null;
  card: Actor | null;
  found: { a: Actor; until: number; glide: boolean | null } | null;
  /** The place the guide is walking a newcomer to: bracketed in the town, lit on the dock; `telling` while it speaks there, when no prompt covers its words. */
  guide: { readonly box: Rect; readonly place: PlaceId; readonly telling: boolean } | null;
} = {
  prompt: null,
  promptT: 0,
  dest: null,
  touch: false,
  sign: null,
  hover: null,
  pointed: null,
  card: null,
  found: null,
  guide: null,
};

export type Going =
  | { readonly to: "town" | "grove" }
  | { readonly to: "camp"; readonly of?: string; readonly name?: string }
  | { readonly to: "game"; readonly game: GameId; readonly toward?: Toward };

export const hooks: {
  visit: (id: PlaceId) => void;
  feed: (text: string, tone?: Tone) => void;
  accolade: (text: string) => void;
  go: (where: Going) => void;
  groveBanner: () => string | null;
  tell: (name: string) => void;
  say: (c: number, text: string) => boolean;
  deeds: () => Deeds;
} = {
  visit: () => undefined,
  feed: () => undefined,
  accolade: () => undefined,
  go: () => undefined,
  groveBanner: () => null,
  tell: () => undefined,
  say: () => false,
  deeds: () => ({ moments: [], day: { from: 0, party: 0, war: 0 } }),
};

export function today(kind: Moment["kind"], ms = 0): ReturnType<typeof stagedBy> {
  const { moments, day } = hooks.deeds();
  const now = utcDay(G.now);
  const whens = moments.flatMap((m) => (m.kind === kind && utcDay(m.happened) === now ? [m.at + ms] : []));
  return stagedBy(day.from === now * DAY_MS ? day[kind] : 0, whens, G.now);
}

const watchers: (() => void)[] = [];
export function watch(fn: () => void): void {
  watchers.push(fn);
}
export function changed(): void {
  for (const fn of watchers) fn();
}

export function toPage(x: number, y: number): Pt {
  const k = G.view.z / G.view.dpr;
  return { x: (x - Math.round(G.cam.x)) * k, y: (y - Math.round(G.cam.y)) * k };
}

// In milliseconds.
const LATE = 1000;
const cues: { at: number; where: Game["where"]; play: () => void }[] = [];
let since: number | null = null;

export function cue(at: number, play: () => void): void {
  cues.push({ at, where: G.where, play });
}

export function stepCues(): void {
  since ??= G.now;
  for (let i = cues.length - 1; i >= 0; i--) {
    const c = cues[i];
    if (!c || c.at > G.now) continue;
    cues.splice(i, 1);
    if (c.where === G.where && c.at >= since && G.now - c.at < LATE) c.play();
  }
}

interface Later {
  at: number;
  where: Game["where"];
  fn: () => void;
}
const later: Later[] = [];

export function after(secs: number, fn: () => void): void {
  later.push({ at: G.t + secs, where: G.where, fn });
}

export function stepLater(): void {
  for (let i = later.length - 1; i >= 0; i--) {
    const l = later[i];
    if (!l || G.t < l.at || l.where !== G.where) continue;
    later.splice(i, 1);
    l.fn();
  }
}

export function forgetLater(where: Game["where"]): void {
  for (let i = later.length - 1; i >= 0; i--) if (later[i]?.where === where) later.splice(i, 1);
}
