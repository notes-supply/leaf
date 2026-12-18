// What the country's interface says and offers, worked out from what the page knows: no DOM, no clock of its own.
import { clamp, type PlayerName, type StreetInput, whole } from "@sequoia-leaf/core";
import { nextMark } from "@sequoia-leaf/core/keepers.ts";
import { fits, suggestedHome } from "@sequoia-leaf/country";
import { stopAt } from "@sequoia-leaf/country/city/stops.ts";
import { FELL_FLAT, FELLING, GOALS, HOME_ROOM, item, RISE_TOP, shareOf as split } from "@sequoia-leaf/factory";
import { type Site, STAND, type Stand, type Town, type World } from "@sequoia-leaf/world";
import { WEST_GATE } from "@sequoia-leaf/world/city";
import { go, type Ride, seconds } from "@sequoia-leaf/world/ride";

import { ROOM_TO_MOVE } from "../home/moving.ts";
import type { Freight } from "../outposts/freight.ts";
import type { Sale } from "../sends/prices.ts";
import { buildingGoods } from "./buyers.ts";
import { type Post, postAt, type PostCard, type PostReceipt, type Run } from "./post.ts";

export interface Claim extends PlayerName {
  readonly site: number;
  readonly player: string;
  /** A founder's (here before the country opened): their gate flies the founder's banner, and their trap. */
  readonly founder?: boolean;
}

/** `GET /v1/game/world`. */
export interface Claims {
  readonly claims: readonly Claim[];
  readonly mine: number | null;
  /** The player's yard stands on its site's land: its home is not given up. */
  readonly placed: boolean;
  /** It holds a plot of that land's own as well: it moves only to a site half as large again as its land. */
  readonly settled: boolean;
  /** Each home its yard stood on and left, with the box it left with: it comes back to one with no clear ground asked. */
  readonly stood: readonly { readonly site: number; readonly w: number; readonly h: number }[];
  /** Leaf picked this home for the yard as it laid it on the world (12-10): said once, on its card. */
  readonly housed: boolean;
  /** Pieces the yard's new land could not hold where they stood, given back as it was laid there: said once, on its card. */
  readonly returned: readonly { readonly piece: string; readonly count: number }[];
  /** A founder's gift their page has yet to say: the Coins it paid; none (or null) for none. */
  readonly gift?: { readonly coins: number } | null;
  /** Refunds their page has yet to say, with the reasons that contributed to the total. */
  readonly refund?: ({ readonly coins: number } & RefundReasons) | null;
}
/** A town's board as Leaf tells it (`GET /v1/game/world/towns`): its open order, its next, how many have filled, what you were paid. */
export interface Board {
  readonly town: number;
  readonly order: {
    readonly n: number;
    readonly want: Readonly<Record<string, number>>;
    readonly given: Readonly<Record<string, number>>;
    readonly members: number;
    readonly yours: Readonly<Record<string, number>>;
    readonly cap: Readonly<Record<string, number>>;
    readonly limit?: number;
    readonly last?: readonly string[];
    readonly pay: number;
    readonly cartPay?: number;
    /** The goods share one target. Help is measured in tenths of worth. */
    readonly target?: number;
    readonly help?: number;
    readonly helpGiven?: number;
  } | null;
  readonly next: Readonly<Record<string, number>> | null;
  readonly filled: number;
  /** All goods credited to orders, including earlier ones. Absent on older boards. */
  readonly orderGoods?: number;
  readonly streetCredit?: number;
  readonly paid: { readonly n: number; readonly coins: number; readonly help?: number } | null;
  /** How many of each good it builds with members have sold to its building for ever, and you (none from a Leaf before it). */
  readonly built?: { readonly all: Readonly<Record<string, number>>; readonly yours: Readonly<Record<string, number>> };
}
/** Where the trap is: standing at a node, or on a ride (`left` on the same clock as `now`). */
export type Trap = { readonly at: number } | { readonly ride: Ride };
/**
 * A site, a town, nothing, `nowhere` (a built yard on no site for which no free home fits: its card says so), or a card
 * said once: a founder's `gift`, or a Works `refund`.
 */
export type Picked =
  | { readonly site: number }
  | { readonly town: number; readonly viaPost?: true }
  | { readonly nowhere: true }
  | { readonly gift: number }
  | ({ readonly refund: number } & RefundReasons)
  | null;
/** A card said once, till it is left: Leaf is told by its kind (`POST /v1/game/world/<kind>`). */
export type Said = "gift" | "refund";
/** Which card said once is picked, if one is. */
export const saidOf = (p: Picked): Said | null =>
  p === null ? null : "gift" in p ? "gift" : "refund" in p ? "refund" : null;
export type View = "yard" | "map";
const REFUSALS = [
  "taken",
  "gone",
  "outpost",
  "settled",
  "too_small",
  "no_room",
  "not_placed",
  "not_laid",
  "no_such_site",
  "world_shut",
  "slow_down",
  "failed",
] as const;
/** What a claim or giving up was refused with: the server's codes, and `failed` for no answer. */
export type Refusal = (typeof REFUSALS)[number];
/** An answer's refusal as the card says it: its code where the card has words for it, else `failed`; null for none. */
export function refusalOf(status: number, body: unknown): Refusal | null {
  if (status === 200) return null;
  const code: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "code") : null;
  return REFUSALS.find((r) => r === code) ?? "failed";
}

export interface Country {
  readonly world: World;
  readonly claims: Claims;
  readonly me: string;
  readonly trap: Trap;
  readonly picked: Picked;
  /** Seconds, on the clock rides are made on. */
  readonly now: number;
  /** A new member with no yard yet (`no_yard`): a free home's card offers it as where their yard is made, and nothing else. */
  readonly first?: boolean;
  /** Outposts: whether they are offered (dark till the server holds them), the sites of yours, the one you build on (none: your home), and who holds a gate. */
  readonly outposts?: {
    readonly live: boolean;
    readonly mine: readonly number[];
    readonly building: number | null;
    /** Who holds a gate, by Leaf's last word (`outposts/calls.ts`); none for a free one. */
    readonly holder: (site: number) => string | null;
    /** What this outpost gathers and where its loads go. */
    readonly freight?: (site: number) => Freight | null;
  };
  /** A built yard that stands on no site yet (with the world open): the site suggested offers to move it there, or later. */
  readonly homeless?: boolean;
  /** The box the member's yard needs on a site (`yardNeeds`): a free site that does not fit it is not offered. */
  readonly need: Need | (() => Need);
  /** What the yard needs of a home it stood on and comes back to (`backTo`), where that is less than `need`. */
  readonly needAt?: (site: number) => Need | undefined;
  /** Whether the member's yard lays on a free home that fits it, as the move there lays it: Move is offered only where it does. */
  readonly lays?: (site: number) => Lays;
  /** Whether a free home has room for the member's yard as the move lays it (`yardRoom`); undefined till known. */
  readonly room?: Room;
  /** The towns' boards, by the town's place, once Leaf has told them. */
  readonly boards?: readonly Board[];
  /** A town's ground may have room for a shorter street. */
  readonly plots?: (town: Town) => number;
  readonly post?: Post | null;
  readonly postError?: string | null;
  readonly receipt?: PostReceipt | null;
  /** The home yard's tier sets what its building goods sell for. */
  readonly tier?: number;
  /** A home before the loading dock opens can send its spare depot goods to one order. */
  readonly depot?: { readonly pickup: { town: number; n: number } | null; readonly ways: readonly (number | null)[] };
  readonly help?: { readonly pending: boolean; readonly worth: number };
  /** A good's name as many of it ("pipes"); its own name where none is given. */
  readonly many?: (name: string) => string;
  /** Whether the town hall is open. */
  readonly hall?: boolean;
  readonly onFoot?: boolean;
  readonly traveller?: { x: number; y: number; driving: boolean; yard?: number };
}
/** Whether a site has room for the member's yard as the move lays it: undefined till known, when only its box is judged. */
export type Room = (site: number) => boolean | undefined;
/** Whether a free home holds a yard needing `need`: its box (`fits`), and its room as the move lays it where known. */
const holds = (s: Site, need: Size, room: Room | undefined): boolean => fits(s, need) && room?.(s.id) !== false;

/** Whether a yard lays on a site: still being seen, it lays, or why not in Leaf's words. */
export type Lays = "seeing" | "lays" | { readonly refused: string };
/** Said on a free home's card while the page lays the member's yard there. */
export const SEEING = "Seeing if your yard fits here…";

/** What the card is in the middle of: a question asked once, and the last refusal, each for one site. */
export interface Asked {
  readonly asking: { readonly move: number } | { readonly giveUp: number } | null;
  readonly refused: { readonly site: number; readonly why: Refusal } | null;
}
export const NOTHING_ASKED: Asked = { asking: null, refused: null };

export type Does =
  | { readonly go: number }
  | { readonly claim: number }
  | { readonly askMove: number }
  | { readonly askGiveUp: number }
  | { readonly giveUp: number }
  | { readonly cancel: true }
  | { readonly later: true }
  | { readonly hall: true }
  | { readonly post: Run }
  | { readonly follow: number }
  /** A loading dock's carts sent to the town (its place among the world's towns) while it picks one (`pick.ts`). */
  | { readonly send: number }
  /** An outpost gate taken at the price its card shows; the next free gate of its kind; built on; home built on again (`outposts/`). */
  | { readonly take: number }
  | { readonly nextGate: number }
  | { readonly buildHere: number }
  | { readonly home: true }
  | { readonly map: true }
  | { readonly told: true };
export interface Button {
  readonly label: string;
  readonly does: Does;
  readonly tone: "go" | "yes" | "no" | "plain" | "send";
  /**
   * Greyed where it does not apply now (Go where the trap is, or rides to; Build here where you build), kept in its place:
   * a press never leaves another button where the one pressed was.
   */
  readonly off?: boolean;
}
/** A card's row: its label, and its one value. */
export type Fact = readonly [label: string, value: string];
/** A card's rows as a screen reader says them. */
export const factWords = (facts: readonly Fact[]): string =>
  facts.map(([label, value]) => `${label}: ${value}.`).join(" ");

export interface Card {
  readonly title: string;
  readonly under: string;
  readonly lines: readonly (string | PlayerName)[];
  readonly said: string | null;
  readonly question: string | null;
  readonly buttons: readonly Button[];
  readonly outpost?: { readonly town: number; readonly freight: Freight | null };
  /** One full cart of each good, before the loading dock is sent. */
  readonly sale?: { readonly town: number; readonly length: number; readonly goods: readonly Sale[] };
  /** The site whose land is shown on the card, as a yard made there would stand on it (a first home's). */
  readonly land?: number;
  readonly town?: {
    readonly homes: { readonly free: number; readonly of: number };
    readonly away: number;
    readonly distance?: string;
    readonly riding: boolean;
    readonly order: ReturnType<typeof orderOf>;
    readonly builds: ReturnType<typeof buildingGoods>;
    readonly post?: PostCard;
    readonly viaPost?: true;
  };
  /** The captions under the three pictures of a founder's gift. */
  readonly gift?: { readonly banner: string; readonly trap: string; readonly coins: string };
  /** Coins the card gives, shown under the coin picture as `coinsGiven` says them. */
  readonly given?: number;
  /** Facts of one value each, a row each under the lines: a town's road from the dock that picks it. */
  readonly facts?: readonly (readonly [label: string, value: string])[];
}
export interface Status {
  readonly text: string;
  /**
   * The line's own buttons, each kept in its place and greyed where it does not apply, so that a press never leaves
   * another where it was: Go home to the home's gate (none with no home), greyed where the trap stands or is going.
   */
  readonly goHome: { readonly node: number; readonly off: boolean } | null;
  /** Your outposts' gates the trap may go to, each with its site's name: greyed where it stands or is going. */
  readonly goOutposts: readonly { readonly node: number; readonly name: string; readonly off: boolean }[];
  /** Build at home, while you hold an outpost, from anywhere on the map: greyed while you build at home. */
  readonly buildAtHome: { readonly off: boolean } | null;
}
/** A box in tiles. */
export interface Size {
  readonly w: number;
  readonly h: number;
}
/** What the member's yard needs of a site (`yardNeeds`): the box it must have, and the yard box that holds it with room. */
export type Need = Size & { readonly room?: Size };
export interface Mark {
  readonly site: number;
  /** `small`: free, but too small for the member's yard (`fits`). */
  readonly is: "home" | "held" | "free" | "small";
}

const REFUSED: Readonly<Record<Refusal, string>> = {
  taken: "Somebody took it a moment ago.",
  gone: "This account was joined to another. Sign in again.",
  outpost: "Outposts come later.",
  settled: ROOM_TO_MOVE,
  too_small: "This site cannot hold all your yard's plots.",
  no_room: "This site has no room for your yard. Choose another.",
  not_placed: "Your yard cannot be set on this site.",
  not_laid: "Leaf could not make that land just now. Try again.",
  no_such_site: "This site is not on Leaf's map.",
  world_shut: "The country is shut for now.",
  slow_down: "Homes are being taken fast right now. Try again in a few seconds.",
  failed: "Leaf did not answer. Try again.",
};

export const secondsText = (n: number): string => (n === 1 ? "1 second" : `${whole(n)} seconds`);

const siteOf = (w: World, id: number): Site | undefined => w.sites.find((s) => s.id === id);
const townOf = (w: World, id: number): Town | undefined => w.towns.find((t) => t.id === id);

/** Seconds left on a ride at `now`, whole and rounded up; 0 once it has arrived. */
export function secondsLeft(c: Country, ride: Ride): number {
  return Math.max(0, Math.ceil(seconds(c.world, ride) - (c.now - ride.left) - 1e-9));
}

/** The node the trap stands at, or null while it rides. */
export function standing(c: Country): number | null {
  if ("at" in c.trap) return c.trap.at;
  return secondsLeft(c, c.trap.ride) === 0 ? c.trap.ride.to : null;
}

/** Whole seconds from where the trap is to node `to`: 0 there, and the rest of the ride where it is going there. */
export function rideTo(c: Country, to: number): number {
  if (standing(c) === to) return 0;
  if ("ride" in c.trap && c.trap.ride.to === to) return secondsLeft(c, c.trap.ride);
  const from = "at" in c.trap ? c.trap.at : c.trap.ride;
  return Math.ceil(seconds(c.world, go(c.world, from, to, c.now)) - 1e-9);
}

/** A node as a sentence names it: a site's gate by the site, a town's middle as its square. */
function placeAt(w: World, node: number): string {
  const site = w.sites.find((s) => s.node === node);
  if (site !== undefined) return site.name;
  const town = w.towns.find((t) => t.node === node);
  return town === undefined ? "the road" : `${town.name} square`;
}

/** The country's status line, shown from where the yard's building steps back (`COUNTRY_FROM`, `wired.ts`). */
export function statusOf(c: Country): Status {
  const at = standing(c);
  const where =
    at === null && "ride" in c.trap
      ? `Riding to ${placeAt(c.world, c.trap.ride.to)}: ${secondsText(secondsLeft(c, c.trap.ride))}.`
      : `At ${placeAt(c.world, at ?? -1)}.`;
  if (c.homeless === true) return { text: `${where} ${NO_HOME_YET}`, goHome: null, goOutposts: [], buildAtHome: null };
  const home = c.claims.mine === null ? undefined : siteOf(c.world, c.claims.mine);
  if (home === undefined)
    return {
      text: `${where} Press a free site to make it your home.`,
      goHome: null,
      goOutposts: [],
      buildAtHome: null,
    };
  const town = townOf(c.world, home.town)?.name ?? "";
  const yard = c.traveller?.yard === undefined ? undefined : siteOf(c.world, c.traveller.yard);
  const there = (node: number): boolean =>
    yard ? yard.node === node : at === node || (at === null && "ride" in c.trap && c.trap.ride.to === node);
  const mine = c.outposts?.mine ?? [];
  const goOutposts = mine.flatMap((id) => {
    const s = siteOf(c.world, id);
    return s === undefined ? [] : [{ node: s.node, name: s.name, off: there(s.node) }];
  });
  return {
    text: yard
      ? yard.name + " · " + (townOf(c.world, yard.town)?.name ?? town)
      : `${where} Your home: ${home.name}, ${town}.`,
    goHome: { node: home.node, off: there(home.node) },
    goOutposts,
    buildAtHome: mine.length > 0 ? { off: (c.outposts?.building ?? null) === null } : null,
  };
}

/** What the map marks for this member: their home, or every free home site while they have none, those too small for their yard (`need`) apart. */
export function marksOf(w: World, claims: Claims, need: Size | (() => Size), room?: Room): Mark[] {
  const others: Mark[] = claims.claims.filter((c) => c.site !== claims.mine).map((c) => ({ site: c.site, is: "held" }));
  if (claims.mine !== null) return [...others, { site: claims.mine, is: "home" }];
  const held = new Set(claims.claims.map((c) => c.site));
  const free = w.sites.filter((s) => s.kind === "home" && !held.has(s.id));
  const box = typeof need === "function" ? need() : need;
  return [...others, ...free.map((s): Mark => ({ site: s.id, is: holds(s, box, room) ? "free" : "small" }))];
}

/** Where else a label's post may stand, and which way its board goes from there: under it, or off to its left or right. */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly way: "down" | "left" | "right";
}
/** A label over the Map: its words, and the world point its sign stands on. */
/** What a label or sign names, so that a press anywhere on it picks that: a site, or a town. */
export type Named = { readonly site: number } | { readonly town: number };

export interface Label {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  /** What it names (none for a mark that names nothing to press). */
  readonly of?: Named;
  /** A point on a walk, shared by the street sign and the map. */
  readonly walk?: StreetInput;
  /**
   * For a held or free site's name: its box's width in tiles, which must carry the widest name among its kind with
   * margin (`hasRoom`), so that a step names every site of a kind clear of other labels, or none.
   */
  readonly room?: { readonly tiles: number; readonly among: "held" | "free" };
  /** Where it stands instead, best first, where it would cover a label placed before it (your home's). */
  readonly otherwise?: readonly Spot[];
  /** Its own board instead of a sign's with its words (`gateSign`): a town's mark while a dock picks a town (`pick.ts`). */
  readonly sign?: HTMLCanvasElement;
  /** Its own board's pixels to a sign's, where not the Map's (`names`): a mark drawn smaller on a cramped screen. */
  readonly scale?: number | "compact";
  /** Where no spot is free, a smaller picture or a shorter name on a low post. */
  readonly small?: HTMLCanvasElement | string;
  /** Placed though every spot is taken (its smaller board, where it has one): a mark the player must see. */
  readonly keep?: boolean;
}
/** Screen pixels a tile from which sites' labels are drawn; further out, only your home's and the towns'. */
export const PLATES_FROM = 1;
/** Pixels of margin each side of a site's name, inside its box on screen. */
export const ROOM_MARGIN = 12;

/** Whether a site `tiles` wide, at `pxPerTile`, carries a name `nameW` pixels wide with margin each side. */
export const hasRoom = (nameW: number, tiles: number, pxPerTile: number): boolean =>
  tiles * pxPerTile >= nameW + 2 * ROOM_MARGIN;

/** Tiles north of a square in which what stands fronts it: its north row of houses, and the capital's hall. */
const FRONTING = 2;

/** A stand's picture as tiles: its foot and what rises north of it (`STAND`). */
const coverOf = (s: Stand): Size & { readonly x: number; readonly y: number } => ({
  x: s.x,
  y: s.y - STAND[s.kind].reach,
  w: s.w,
  h: s.h + STAND[s.kind].reach,
});

/** The hall itself, including its tower. The square's notice board belongs to the square. */
export function onHall(stands: readonly Stand[], at: { readonly x: number; readonly y: number }): boolean {
  const hall = stands.find((s) => s.kind === "hall");
  if (hall === undefined) return false;
  const b = coverOf(hall);
  return at.x >= b.x && at.y >= b.y && at.x < b.x + b.w && at.y < b.y + b.h;
}

/**
 * A town's name, standing over its square's middle, above the roofs of the row fronting its north side; where that is
 * covered (the map's line, a card), under its square, or beside it: a town is never left off the map for want of a spot.
 */
export function townLabel(w: World, t: Town): Label {
  const q = t.square;
  const roofs = w.stands
    .filter((s) => s.x + s.w > q.x && s.x < q.x + q.w && s.y + s.h <= q.y && s.y + s.h >= q.y - FRONTING)
    .map((s) => s.y - STAND[s.kind].reach);
  return {
    text: t.name,
    x: q.x + q.w / 2,
    y: Math.min(q.y, ...roofs),
    of: { town: t.id },
    otherwise: [
      { x: q.x + q.w / 2, y: q.y + q.h, way: "down" },
      { x: q.x, y: q.y + q.h / 2, way: "left" },
      { x: q.x + q.w, y: q.y + q.h / 2, way: "right" },
    ],
  };
}

/**
 * The Map's labels, best first: placed in this order (`placeLabels`). The towns; your home; the site picked; held
 * sites and free ones where their boxes have room for their kind's names. Where the gate signs are drawn (`signs`,
 * `signsAt`), they are the sites' names: no site's label.
 */
export function labelsOf(
  w: World,
  claims: Claims,
  picked: Picked,
  scale: number,
  signs: boolean,
  outposts: readonly number[] = [],
  signFor?: (town: Town) => Pick<Label, "sign" | "small"> | undefined,
): Label[] {
  const home = claims.mine === null ? undefined : siteOf(w, claims.mine);
  const named = (s: Site): Label => ({
    text: plateOf(s, claims),
    x: s.x + s.w / 2,
    y: s.y + s.h / 2,
    of: { site: s.id },
  });
  const out = w.towns.map((t) => Object.assign(townLabel(w, t), signFor?.(t)));
  if (signs) return out;
  if (home) out.push(yoursLabel(home, scale, "home"));
  // Your outposts, as your home is: signed at every step of the map, in your words.
  const yours = outposts.flatMap((id) => siteOf(w, id) ?? []);
  for (const s of yours) {
    const sign = yoursLabel(s, scale, "outpost");
    out.push(yours.length > 1 && scale < PLATES_FROM ? { ...sign, text: s.name, scale: "compact" } : sign);
  }
  const pick = picked !== null && "site" in picked ? siteOf(w, picked.site) : undefined;
  if (pick !== undefined && pick !== home && !yours.includes(pick)) out.push(named(pick));
  if (scale < PLATES_FROM) return out;
  const held = { has: (site: number): boolean => claimOn(claims, site) !== undefined };
  const others = w.sites.filter((s) => s !== home && s !== pick && !yours.includes(s));
  const roomy = (s: Site): Label => {
    const among = held.has(s.id) ? "held" : "free";
    return {
      text: plateOf(s, claims),
      x: s.x + s.w / 2,
      y: s.y + s.h / 2,
      room: { tiles: s.w, among },
      of: { site: s.id },
    };
  };
  out.push(...others.filter((s) => held.has(s.id)).map(roomy));
  out.push(...others.filter((s) => !held.has(s.id)).map(roomy));
  return out;
}

/**
 * Your home's label, or an outpost of yours: over its site, else below it, left or right of it; where no site is named,
 * two words ("Your home", "Your outpost"). An outpost's is kept however crowded the map.
 */
function yoursLabel(s: Site, scale: number, what: "home" | "outpost"): Label {
  const [mx, my] = [s.x + s.w / 2, s.y + s.h / 2];
  return {
    text: scale < PLATES_FROM ? `Your ${what}` : `${s.name}: your ${what}`,
    x: mx,
    y: s.y,
    of: { site: s.id },
    otherwise: [
      { x: mx, y: s.y + s.h, way: "down" },
      { x: s.x, y: my, way: "left" },
      { x: s.x + s.w, y: my, way: "right" },
      // With the town card open, there may only be room just under the flag.
      ...(what === "home" ? [{ x: mx, y: my, way: "down" as const }] : []),
    ],
    small: what === "home" ? "Home" : s.name,
    keep: true,
  };
}

/** A box on the screen: left, top, width, height. */
export type Box = readonly [number, number, number, number];
/** A label as drawn: its board, and its post from the board to its foot (none where the board covers the foot). */
export interface Placed {
  readonly text: string;
  readonly board: Box;
  readonly post: Box | null;
  /** What it names (`Label.of`). */
  readonly of?: Named;
  /** A point on a walk, shared by the street sign and the map. */
  readonly walk?: StreetInput;
  /** Its own board, where it has one (`Label.sign`). */
  readonly sign?: HTMLCanvasElement;
}
/** A label's sizes on the screen: its board's, where its foot comes along it, and its post's length, width and left edge from the foot. */
export interface LabelSize {
  readonly w: number;
  readonly h: number;
  readonly ax: number;
  readonly post: number;
  readonly postW: number;
  readonly postX: number;
}
/** Pixels kept clear between one label and every other, so that none stack. */
export const LABEL_GAP = 4;

export function placeLabels(
  labels: readonly Label[],
  screen: {
    readonly w: number;
    readonly h: number;
    readonly clear: readonly Box[];
    readonly pxPerTile: number;
    readonly walker?: Box;
  },
  sizeOf: (l: Label) => LabelSize,
  toScreen: (x: number, y: number) => { readonly x: number; readonly y: number },
  widestGiven?: { readonly held: number; readonly free: number },
): Placed[] {
  const taken = [...screen.clear];
  const apart = (a: Box, b: Box): boolean =>
    a[0] + a[2] + LABEL_GAP <= b[0] ||
    b[0] + b[2] + LABEL_GAP <= a[0] ||
    a[1] + a[3] + LABEL_GAP <= b[1] ||
    b[1] + b[3] + LABEL_GAP <= a[1];
  const widest = widestGiven ?? widestOf(labels, sizeOf);
  const out: Placed[] = [];
  // A mark to keep may stand on a taller post, a board's height and a gap at a time, before it gives way.
  const standsOf = (l: Label): { board: Box; post: Box | null }[] => {
    const z = sizeOf(l);
    const post = l.scale === "compact" ? 2 : z.post;
    const spots = [{ x: l.x, y: l.y, way: "up" as const }, ...(l.otherwise ?? [])];
    return (l.keep === true ? [0, 1, 2] : [0]).flatMap((lift) =>
      spots.flatMap((spot) => {
        const foot = toScreen(spot.x, spot.y);
        const tall = { ...z, post: post + lift * (z.h + LABEL_GAP) };
        return foot.x < 0 || foot.y < 0 || foot.x >= screen.w || foot.y >= screen.h
          ? []
          : [standAt(foot, spot.way, tall, screen)];
      }),
    );
  };
  const free = ({ board, post }: { board: Box; post: Box | null }): boolean =>
    (!screen.walker || apart(board, screen.walker)) &&
    [board, post ?? board].every((b) => taken.every((t) => apart(b, t)));
  function nearby([left, top, w, h]: Box) {
    if (w > screen.w || h > screen.h) return;
    const xs = [left],
      ys = [top];
    const room = screen.walker ? [...taken, screen.walker] : taken;
    for (const [x, y, a, b] of room) {
      xs.push(Math.floor(x - w - LABEL_GAP), Math.ceil(x + a + LABEL_GAP));
      ys.push(Math.floor(y - h - LABEL_GAP), Math.ceil(y + b + LABEL_GAP));
    }
    let distance = Infinity,
      best: Box | undefined;
    for (const x of xs) {
      const dx = (x - left) ** 2;
      if (x < 0 || x + w > screen.w || dx >= distance) continue;
      for (const y of ys) {
        const d = dx + (y - top) ** 2;
        if (d >= distance || y < 0 || y + h > screen.h) continue;
        const board: Box = [x, y, w, h];
        if (room.every((obstacle) => apart(board, obstacle))) {
          best = board;
          distance = d;
        }
      }
    }
    return best && { board: best, post: null };
  }
  for (const l of labels) {
    if (l.room && !hasRoom(widest[l.room.among], l.room.tiles, screen.pxPerTile)) continue;
    let look = l;
    let stands = standsOf(l);
    let at = stands.find(free);
    if (!at && l.small !== undefined && (l.scale !== "compact" || l.small !== l.text)) {
      look = typeof l.small === "string" ? { ...l, text: l.small, scale: "compact" } : { ...l, sign: l.small };
      stands = standsOf(look);
      at = stands.find(free);
    }
    if (!at && l.keep && stands[0]) at = nearby(stands[0].board);
    if (!at) continue;
    // A post ends at its destination. When you stand there, leave your feet clear for a tap.
    if (at.post && screen.walker && !apart(at.post, screen.walker)) at.post = null;
    taken.push(at.board, ...(at.post ? [at.post] : []));
    out.push({
      text: look.text,
      ...at,
      ...(look.sign ? { sign: look.sign } : {}),
      ...(l.of ? { of: l.of } : {}),
      ...(l.walk ? { walk: l.walk } : {}),
    });
  }
  return out;
}

/**
 * What is worked out from `inputs` (compared one by one), handed out again, the same, till one of them changes: so a
 * frame whose inputs held does no work for it, and whoever keeps something by it (`labelIndex`) keeps it too.
 */
export function keptList<T>(): (inputs: readonly unknown[], make: () => T) => T {
  const kept: { inputs: readonly unknown[] | null; made: T | null } = { inputs: null, made: null };
  return (inputs, make) => {
    const was = kept.inputs;
    if (kept.made !== null && was !== null && was.length === inputs.length && inputs.every((x, k) => x === was[k]))
      return kept.made;
    const made = make();
    Object.assign(kept, { inputs, made });
    return made;
  };
}

/** The widest name of each kind of site among `labels` (`Label.room`). */
export function widestOf(
  labels: readonly Label[],
  sizeOf: (l: Label) => LabelSize,
): { readonly held: number; readonly free: number } {
  const widest = { held: 0, free: 0 };
  for (const l of labels) if (l.room) widest[l.room.among] = Math.max(widest[l.room.among], sizeOf(l).w);
  return widest;
}

function standAt(
  foot: { readonly x: number; readonly y: number },
  way: Spot["way"] | "up",
  z: LabelSize,
  screen: { readonly w: number; readonly h: number },
): { board: Box; post: Box | null } {
  const edge = foot.x + z.postX;
  const left = way === "left" ? edge + z.postW - z.w : way === "right" ? edge : foot.x - z.ax;
  const top = way === "down" ? foot.y + z.post : foot.y - z.post - z.h;
  const board: Box = [clamp(Math.round(left), 0, screen.w - z.w), clamp(top, 0, screen.h - z.h), z.w, z.h];
  const [from, to] = way === "down" ? [foot.y, board[1]] : [board[1] + z.h, foot.y];
  return { board, post: to > from ? [edge, from, z.postW, to - from] : null };
}

/** Each read of the claims indexed once by site, for the labels' pass over every site. */
const bySite = new WeakMap<Claims, ReadonlyMap<number, Claim>>();
function claimOn(claims: Claims, site: number): Claim | undefined {
  const index = bySite.get(claims) ?? new Map(claims.claims.map((c) => [c.site, c]));
  bySite.set(claims, index);
  return index.get(site);
}

/** A site's plate: its name, and whose it is where somebody else holds it. */
export function plateOf(site: { readonly id: number; readonly name: string }, claims: Claims): string {
  const held = claimOn(claims, site.id);
  return held === undefined || held.site === claims.mine ? site.name : `${site.name}: ${held.name ?? "a member"}`;
}

/** What a site's signpost at its gate says: its name, and whose it is where it is held, your own too; an outpost of yours (`outposts`), that it is yours. */
export function signOf(
  site: { readonly id: number; readonly name: string },
  claims: Claims,
  outposts: readonly number[] = [],
): string {
  if (outposts.includes(site.id)) return `${site.name}: your outpost`;
  const held = claims.claims.find((c) => c.site === site.id);
  return held === undefined ? site.name : `${site.name}: ${held.name ?? "a member"}`;
}

function distance(c: Country, node: number) {
  const pos = c.traveller;
  const to = c.world.towns.some((t) => t.kind === "capital" && t.node === node) ? WEST_GATE : c.world.nodes[node];
  if (!pos || !to) return;
  const tiles = Math.round(Math.hypot(pos.x - to.x, pos.y - to.y));
  return tiles <= 2 ? "Here" : whole(tiles) + " tiles";
}
function rideLine(c: Country, node: number): string {
  const d = distance(c, node);
  if (d) return d === "Here" ? "You’re here." : d + " away.";
  const n = rideTo(c, node);
  if (n === 0) return "Your trap is here.";
  const going = standing(c) === null && "ride" in c.trap && c.trap.ride.to === node;
  return going ? `On the way: ${secondsText(n)}.` : `${secondsText(n)} away.`;
}

/** Go: greyed where the trap stands or rides to already, so that the buttons after it keep their places. */
const goButton = (c: Country, node: number, label: string): Button[] => {
  const pos = c.traveller;
  if (pos?.yard !== undefined && siteOf(c.world, pos.yard)?.node === node)
    return [{ label: "Walk out of the gate", does: { go: node }, tone: "go" }];
  return [
    {
      label: c.traveller?.driving ? "Drive there" : c.traveller ? "Walk there" : label,
      does: { go: node },
      tone: "go",
      ...(!c.traveller && (rideTo(c, node) === 0 || ("ride" in c.trap && c.trap.ride.to === node))
        ? { off: true }
        : {}),
    },
  ];
};

function siteCard(c: Country, site: Site, asked: Asked): Card {
  const claim = c.claims.claims.find((k) => k.site === site.id);
  const home = c.claims.mine === null ? undefined : siteOf(c.world, c.claims.mine);
  const mine = c.claims.mine === site.id || claim?.player === c.me;
  const yourOutpost = site.kind === "outpost" && (c.outposts?.mine.includes(site.id) ?? false);
  const holder = site.kind === "outpost" ? (c.outposts?.holder(site.id) ?? null) : null;
  const who =
    site.kind === "outpost"
      ? yourOutpost
        ? "Your outpost."
        : holder !== null
          ? `${holder}'s outpost.`
          : c.outposts?.live === true
            ? "An outpost gate."
            : "Outposts come later."
      : mine
        ? "Your home."
        : claim === undefined
          ? "Free."
          : { name: claim.name, ...(claim.title && { title: claim.title }) };
  const refused = asked.refused;
  // A first home refused, the next is suggested: its card says why the last one was not made.
  const said =
    refused === null
      ? null
      : refused.site === site.id
        ? REFUSED[refused.why]
        : c.first === true || c.homeless === true
          ? `${siteOf(c.world, refused.site)?.name ?? "That site"}: ${REFUSED[refused.why]}`
          : null;
  const card = {
    title: site.name,
    under: townOf(c.world, site.town)?.name ?? "",
    lines: [who, rideLine(c, site.node)],
    said,
  };
  // An outpost of yours: Build here builds on it, Build at home on your home again (`outposts/building.ts`).
  if (yourOutpost) {
    const building = c.outposts?.building ?? null;
    // Both always, each greyed where you build already: pressed, neither leaves the other in its place.
    const build: Button[] = [
      {
        label: "Build here",
        does: { buildHere: site.id },
        tone: "yes",
        ...(building === site.id ? { off: true } : {}),
      },
      { label: "Build at home", does: { home: true }, tone: "go", ...(building === null ? { off: true } : {}) },
    ];
    const town = c.world.towns.findIndex((t) => t.id === site.town);
    return {
      ...card,
      outpost: { town, freight: c.outposts?.freight?.(site.id) ?? null },
      question: null,
      buttons: [...goButton(c, site.node, "Go"), ...build],
    };
  }
  // A free home that does not hold the member's yard says so, with both sizes, and offers no take or move.
  if (site.kind === "home" && claim === undefined && !mine) {
    const need = c.needAt?.(site.id) ?? (typeof c.need === "function" ? c.need() : c.need);
    if (!fits(site, need))
      return {
        ...card,
        lines: [who, tooSmall(site, need), rideLine(c, site.node)],
        question: null,
        buttons: goButton(c, site.node, "Go"),
      };
  }
  // Whether the member's yard lays on a free home it could be moved to: seen first, as the move lays it.
  // A yard that has bought land is told here what a site it moves to must hold (`settledRefusal`), as the move tells it.
  const layable = site.kind === "home" && claim === undefined && (home !== undefined || c.homeless === true);
  const lays = layable && c.lays !== undefined ? c.lays(site.id) : "lays";
  const layLine = lays === "lays" ? [] : [lays === "seeing" ? SEEING : lays.refused];
  const moveYard: Button[] =
    lays === "lays" ? [{ label: "Move my yard here", does: { claim: site.id }, tone: "yes" }] : [];
  // A built yard on no site yet: moved whole to a home that fits it (its own, where a merge left one unplaced), or later.
  if (c.homeless === true && site.kind === "home" && (claim === undefined || mine))
    return {
      ...card,
      lines: [MOVE_HERE, ...layLine, rideLine(c, site.node)],
      question: null,
      buttons: [...moveYard, { label: "Later", does: { later: true }, tone: "no" }],
    };
  if (c.first === true && site.kind === "home" && claim === undefined)
    return {
      ...card,
      lines: [FIRST_HOME, rideLine(c, site.node)],
      land: site.id,
      question: null,
      buttons: [{ label: "Make my home here", does: { claim: site.id }, tone: "yes" }],
    };
  const no: Button = { label: "Cancel", does: { cancel: true }, tone: "no" };
  const asking = asked.asking;
  if (asking !== null && "move" in asking && asking.move === site.id && home !== undefined)
    return {
      ...card,
      question: `Move your home from ${home.name} to ${site.name}?`,
      buttons: [{ label: "Move", does: { claim: site.id }, tone: "yes" }, no],
    };
  if (asking !== null && "giveUp" in asking && asking.giveUp === site.id && mine)
    return {
      ...card,
      question: `Give up ${site.name}? Anyone may then make it their home.`,
      buttons: [{ label: "Give it up", does: { giveUp: site.id }, tone: "yes" }, no],
    };
  // A home Leaf picked for the yard says so, with the map a press away to choose another; and the pieces its new land
  // could not hold, given back.
  const picked = c.claims.housed && !c.claims.settled;
  if (mine && (picked || c.claims.returned.length > 0))
    return {
      ...card,
      lines: [
        who,
        ...(picked ? [PICKED] : []),
        ...(c.claims.returned.length > 0 ? [givenBack(c.claims.returned)] : []),
        rideLine(c, site.node),
      ],
      question: null,
      buttons: picked ? [{ label: "Map", does: { map: true }, tone: "go" }] : goButton(c, site.node, "Go"),
    };
  const offer: Button[] =
    site.kind === "outpost" || (claim !== undefined && !mine) || (mine && c.claims.placed)
      ? []
      : mine
        ? [{ label: "Give up this home", does: { askGiveUp: site.id }, tone: "plain" }]
        : home === undefined
          ? [{ label: "Make this my home", does: { claim: site.id }, tone: "yes" }]
          : lays === "lays"
            ? [{ label: "Move my home here", does: { askMove: site.id }, tone: "yes" }]
            : [];
  // Your home, while you hold an outpost: Build here builds on it again, as an outpost's card does; greyed while you do.
  const buildHome: Button[] =
    mine && (c.outposts?.mine.length ?? 0) > 0
      ? [
          {
            label: "Build here",
            does: { home: true },
            tone: "yes",
            ...((c.outposts?.building ?? null) === null ? { off: true } : {}),
          },
        ]
      : [];
  return {
    ...card,
    lines: [...card.lines.slice(0, -1), ...layLine, ...card.lines.slice(-1)],
    question: null,
    buttons: [...goButton(c, site.node, "Go"), ...buildHome, ...offer],
  };
}

const sum = (goods: Readonly<Record<string, number>>): number => Object.values(goods).reduce((a, b) => a + b, 0);

/**
 * Freeze the member's share as soon as the goods arrive. Others can fill the rest,
 * but cannot dilute it. Older boards have separate ceilings for their goods.
 */
export function shareOf(o: NonNullable<Board["order"]>) {
  const target = o.target ?? sum(o.want);
  const gave =
    o.target === undefined
      ? Object.entries(o.yours).reduce((n, [k, v]) => n + Math.min(v, o.cap[k] ?? 0), 0)
      : sum(o.yours);
  const can = o.target === undefined ? sum(o.cap) : target - sum(o.given) + gave;
  const help = o.helpGiven ?? split(o.help ?? 0, gave, target);
  return {
    now: split(o.pay, gave, target),
    most: split(o.pay, can, target),
    ...(o.help === undefined ? {} : { help, possible: help + split(o.help, can - gave, target) }),
  };
}

/** One bar and one share, whichever goods were sent. */
export const orderProgress = (o: NonNullable<Board["order"]>) => ({ done: sum(o.given), of: o.target ?? sum(o.want) });
function orderOf(b: Board, c: Country) {
  const o = b.order;
  if (o === null) return null;
  const many = c.many ?? ((name: string) => name);
  const pickup = c.depot?.pickup;
  const collect = c.depot && (c.depot.ways[b.town] ?? -1) >= 0;
  return {
    town: b.town,
    n: o.n,
    bar: orderProgress(o),
    members: o.members,
    filled: b.filled,
    nextMark: nextMark(b),
    gave: sum(o.yours),
    goods: Object.keys(o.want).map((key) => ({
      item: key,
      name: many(key),
      given: o.given[key] ?? 0,
      yours: o.yours[key] ?? 0,
    })),
    pay: o.pay,
    cartPay: o.cartPay,
    share: shareOf(o),
    paid: b.paid,
    bank: c.help ?? { pending: false, worth: 0 },
    collecting: !collect ? null : pickup?.town === b.town && pickup.n === o.n,
    other:
      collect && pickup && pickup.town !== b.town
        ? { name: c.world.towns[pickup.town]?.name ?? "", town: pickup.town }
        : undefined,
    next: Object.keys(b.next ?? {}).map((key) => ({ item: key, name: many(key) })),
  };
}

function townCard(c: Country, town: Town): Card {
  const homes = c.world.sites.filter((s) => s.town === town.id && s.kind === "home");
  const held = new Set(c.claims.claims.map((k) => k.site));
  const free = homes.filter((s) => !held.has(s.id)).length;
  const place = c.world.towns.indexOf(town);
  const board = c.boards?.find((b) => b.town === place);
  const away = c.onFoot ? 0 : rideTo(c, town.node);
  const fromHere = distance(c, town.node);
  const post =
    !c.traveller && c.post && c.claims.mine !== null && !c.homeless && !c.first
      ? postAt(c.world, town, c.post, board, c.receipt, c.plots?.(town))
      : null;
  const route = post?.route;
  const buttons = c.onFoot ? [] : goButton(c, town.node, "Go to the square");
  if (route?.carrying) {
    if (route.node !== town.node || away === 0 || ("ride" in c.trap && c.trap.ride.to === route.node)) {
      buttons.push({
        label: c.onFoot
          ? route.destination
            ? "Find the boxes"
            : "Walk to " + route.to
          : standing(c) === route.node
            ? "Show boxes"
            : "Follow post",
        does: { follow: route.run.to },
        tone: "send",
      });
    }
  } else if (away === 0 && route) {
    buttons.push({
      label: c.onFoot ? `Take post to ${route.to}` : `Ride to ${route.to}`,
      does: { post: route.run },
      tone: "send",
    });
  }
  return {
    title: town.name,
    under:
      stopAt(town)?.trade ??
      {
        capital: "The capital",
        harbour: "Harbour",
        crossing: "River crossing",
        hills: "Hill town",
        "wood-edge": "Woodland",
        open: "Farmland",
      }[town.kind],
    lines: board?.order === null ? ["No order on the board yet."] : [],
    town: {
      homes: { free, of: homes.length },
      ...(fromHere ? { distance: fromHere } : {}),
      away,
      riding: away > 0 && "ride" in c.trap && c.trap.ride.to === town.node,
      builds: buildingGoods(town, c.tier ?? 1),
      order: board === undefined ? null : orderOf(board, c),
      ...(post ? { post } : {}),
      ...(c.picked && "town" in c.picked && c.picked.viaPost ? { viaPost: true } : {}),
    },
    said: post ? (c.postError ?? null) : null,
    question: null,
    buttons: [
      ...buttons,
      ...(town.kind === "capital" && c.hall === true
        ? [{ label: "Town hall", does: { hall: true }, tone: "plain" } as const]
        : []),
    ],
  };
}

/** Said on the card of a home that fits a built yard on no site yet: what moving it there does, and what it keeps. */
export const MOVE_HERE = `Your whole yard moves here. ${ROOM_TO_MOVE}`;
/** The status line while a built yard stands on no site. */
export const NO_HOME_YET = "Your yard has no home yet. Press a site that fits to move it there.";

/** The card a founder is shown once, the first time they open the Works after their gift was paid: what they got, drawn. */
export function giftCard(coins: number): Card {
  return {
    title: "A founder's gift",
    under: "",
    lines: ["Thank you for testing Leaf."],
    said: null,
    question: null,
    buttons: [{ label: "Thanks", does: { told: true }, tone: "yes" }],
    gift: { banner: "Banner", trap: "Trap", coins: whole(coins) },
  };
}
/**
 * The card as `next` is picked over `now`, `after` the card a card said once held back. Leaving a card said once however
 * it is left (its button, its close, a press on the map) tells Leaf once, by its kind (`told`); closed, the card that
 * waited shows (`shown`); something else picked instead, the one that waited is kept for a later open.
 */
export function nextCard(
  now: Picked,
  next: Picked,
  after: Picked,
): { readonly picked: Picked; readonly told: Said | null; readonly shown: boolean } {
  const told = saidOf(now);
  if (told === null || (next !== null && saidOf(next) !== null)) return { picked: next, told: null, shown: false };
  return next === null ? { picked: after, told, shown: after !== null } : { picked: next, told, shown: false };
}

/** The Coins a card gives, as its value says them beside the coin picture: "+5,401,000 Coins". */
export const coinsGiven = (coins: number): string => `+${whole(coins)} Coins`;

/** Why a refund came back, on its card, where land stopping its rise at step 10 paid it (13-12). */
export const FLAT_REFUND = `Land stops rising at ${RISE_TOP / 1000} times its starting price, so what you paid above that came back.`;

export const ROOM_REFUND = `You pay 1 Coin in 10 on the first ${whole(HOME_ROOM)} Coins of home plots that open from tier 3. You got the difference back.`;

/** Why a refund came back, on its card, where felling stopping its rise at the tenth redwood paid it (13-12). */
export const FELL_REFUND = `A redwood after your first ${whole(FELLING.risesFor)} costs ${whole(FELL_FLAT)} Coins, so what you paid above that came back.`;

/** The order clerk's price now, in Star folios (`content/tier8.ts`): tier 8's cheapest research. */
const CLERK_STAR = GOALS.find((g) => g.id === "clerk")?.want[item("star")] ?? 0;

/** Why a refund came back, on its card, where the order clerk getting cheaper paid it (14-12). */
export const CLERK_REFUND = `The order clerk costs ${whole(CLERK_STAR)} Star folios now, as little as any tier 8 research, so what you paid above that came back at what the depot pays for them.`;

interface RefundReasons {
  readonly flat?: boolean;
  readonly room?: boolean;
  readonly felled?: boolean;
  readonly clerk?: boolean;
  readonly outposts?: boolean;
  /** Included in the total Coins, plus the general launches returned. */
  readonly sky?: { readonly coins: number; readonly launches: number };
}

/** One card for every refund paid since the member last acknowledged it. */
export function refundCard(coins: number, { flat, room, felled, clerk, outposts, sky }: RefundReasons): Card {
  const what = [
    ...(room || flat || (!felled && !clerk && !outposts && !sky) ? ["land"] : []),
    ...(felled ? ["felling"] : []),
    ...(clerk ? ["the order clerk"] : []),
    ...(outposts ? ["outposts"] : []),
  ];
  const named = what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what.at(-1) ?? ""}` : (what[0] ?? "");
  return {
    title: sky ? "Works refund" : `${named.charAt(0).toUpperCase()}${named.slice(1)} got cheaper`,
    under: "",
    lines: [
      ...(sky
        ? [
            `Sky Islands are gone. You got back ${sky.coins === coins ? "your" : whole(sky.coins)} Coins and ${whole(sky.launches)} rocket ${sky.launches === 1 ? "launch" : "launches"}.`,
          ]
        : []),
      ...(room ? [ROOM_REFUND] : []),
      ...(flat ? [FLAT_REFUND] : []),
      ...(felled ? [FELL_REFUND] : []),
      ...(clerk ? [CLERK_REFUND] : []),
      ...(outposts ? ["You got the difference back for every outpost you paid for, even one you gave up."] : []),
    ],
    said: null,
    question: null,
    buttons: [{ label: "Thanks", does: { told: true }, tone: "yes" }],
    given: coins,
  };
}

/** Said on the card of a home Leaf picked for a yard as it laid it on the world. */
export const PICKED = `Leaf picked this home for your yard. You can move it on the Map. ${ROOM_TO_MOVE}`;

/** What the card of a yard's home says of the pieces its new land could not hold: which came back, and how. */
export const givenBack = (pieces: readonly { readonly piece: string; readonly count: number }[]): string =>
  `Your yard's new land could not hold ${pieces.map((p) => `${whole(p.count)} ${p.piece}`).join(", ")}: pieces you had to hand are in your hand again, and the rest were paid back in Coins.`;

/** Said on a free home's card to a member with no yard yet: what taking it does. */
export const FIRST_HOME = `Your yard goes here. You can move later. ${ROOM_TO_MOVE}`;

/** What a free home too small for the member's yard says: what it holds, and what the yard needs, in tiles. */
export const tooSmall = (holds: Size, need: Size): string =>
  `Too small for your yard. It holds a yard up to ${whole(holds.w)} by ${whole(holds.h)}; yours is ${whole(need.w)} by ${whole(need.h)}.`;

/** The free home that best fits the member's yard (`suggestedHome`: the smallest box that holds it, then the nearest), but those in `skip`. */
export const suggestHome = (
  w: World,
  claims: Claims,
  need: Need,
  skip: ReadonlySet<number> = new Set(),
  room?: Room,
): Site | undefined =>
  suggestedHome(w, need, (s) => skip.has(s.id) || claimOn(claims, s.id) !== undefined || room?.(s.id) === false);

/**
 * The home suggested to a built yard on no site (`homeless`): the site it already holds, where a merge left it unplaced,
 * if that holds it; else the nearest free home that does. None where no free home fits it.
 */
export function homeFor(w: World, claims: Claims, need: Need, room?: Room): Site | undefined {
  const held = claims.mine === null ? undefined : siteOf(w, claims.mine);
  return held !== undefined && holds(held, need, room) ? held : suggestHome(w, claims, need, new Set(), room);
}

/** Whether a refused take means this site will not do, so the next one that fits is suggested; any other is asked again here. */
export const movesOn = (why: Refusal): boolean =>
  why === "taken" || why === "too_small" || why === "no_room" || why === "gone";

/** Said to a built yard on no site when no free home holds it. */
export const NO_FIT = "No free site holds your yard yet. More homes come as the guild grows.";

/** The card for what is picked, or null for nothing (or something the world does not have). */
export function cardOf(c: Country, asked: Asked = NOTHING_ASKED): Card | null {
  if (c.picked === null) return null;
  if ("gift" in c.picked) return giftCard(c.picked.gift);
  if ("refund" in c.picked) return refundCard(c.picked.refund, c.picked);
  if ("nowhere" in c.picked)
    return {
      title: "No home yet",
      under: "",
      lines: [NO_FIT],
      said: null,
      question: null,
      buttons: [{ label: "Later", does: { later: true }, tone: "no" }],
    };
  if ("site" in c.picked) {
    const site = siteOf(c.world, c.picked.site);
    return site === undefined ? null : siteCard(c, site, asked);
  }
  const town = townOf(c.world, c.picked.town);
  return town === undefined ? null : townCard(c, town);
}
