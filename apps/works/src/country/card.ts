// What the country's interface says and offers, worked out from what the page knows: no DOM, no clock of its own.
import { whole } from "@sequoia-leaf/core";
import { type Site, STAND, type Town, type World } from "@sequoia-leaf/world";
import { go, type Ride, seconds } from "@sequoia-leaf/world/ride";

export interface Claim {
  readonly site: number;
  readonly player: string;
  readonly name: string | null;
}
/** `GET /v1/game/world`. */
export interface Claims {
  readonly claims: readonly Claim[];
  readonly mine: number | null;
}
/** Where the trap is: standing at a node, or on a ride (`left` on the same clock as `now`). */
export type Trap = { readonly at: number } | { readonly ride: Ride };
export type Picked = { readonly site: number } | { readonly town: number } | null;
export type View = "yard" | "map";
/** What a claim or giving up was refused with: the server's codes, and `failed` for no answer. */
export type Refusal = "taken" | "outpost" | "no_such_site" | "world_shut" | "failed";

export interface Country {
  readonly world: World;
  readonly claims: Claims;
  readonly me: string;
  readonly trap: Trap;
  readonly picked: Picked;
  /** Seconds, on the clock rides are made on. */
  readonly now: number;
}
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
  | { readonly cancel: true };
export interface Button {
  readonly label: string;
  readonly does: Does;
  readonly tone: "go" | "yes" | "no" | "plain";
}
export interface Card {
  readonly title: string;
  readonly under: string;
  readonly lines: readonly string[];
  readonly said: string | null;
  readonly question: string | null;
  readonly buttons: readonly Button[];
}
export interface Status {
  readonly text: string;
  /** The home's gate, when Go home is offered. */
  readonly goHome: number | null;
}
export interface Mark {
  readonly site: number;
  readonly is: "home" | "held" | "free";
}

const REFUSED: Readonly<Record<Refusal, string>> = {
  taken: "Somebody took it a moment ago.",
  outpost: "Outposts come later.",
  no_such_site: "This site is not on Leaf's map.",
  world_shut: "The country is shut for now.",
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

/** The Map's status line: the Yard view has none (`wired.ts` puts the Map button in the top bar). */
export function statusOf(c: Country): Status {
  const at = standing(c);
  const where =
    at === null && "ride" in c.trap
      ? `Riding to ${placeAt(c.world, c.trap.ride.to)}: ${secondsText(secondsLeft(c, c.trap.ride))}.`
      : `At ${placeAt(c.world, at ?? -1)}.`;
  const home = c.claims.mine === null ? undefined : siteOf(c.world, c.claims.mine);
  if (home === undefined) return { text: `${where} Press a free site to make it your home.`, goHome: null };
  const town = townOf(c.world, home.town)?.name ?? "";
  const going = "ride" in c.trap && c.trap.ride.to === home.node;
  return {
    text: `${where} Your home: ${home.name}, ${town}.`,
    goHome: at === home.node || (at === null && going) ? null : home.node,
  };
}

export const NO_HOME = "No home yet. Choose one on the Map.";

/** What the Map button's tip says when pointed at: where a home is chosen only once Leaf's claims say there is none. */
export const mapTip = (read: boolean, home: number | null): string =>
  read && home === null ? NO_HOME : "The country: your home, your trap and the towns.";

/**
 * Whether the Map button says, on its own, where a home is chosen: once on a device, only once Leaf's claims are
 * read and say there is no home, after the lessons, while no lesson is said beside the bar.
 */
export function mapHint(h: {
  readonly read: boolean;
  readonly home: number | null;
  readonly lessonsDone: boolean;
  readonly barLesson: boolean;
  readonly said: boolean;
}): boolean {
  return h.read && h.home === null && h.lessonsDone && !h.barLesson && !h.said;
}

/** What the map marks for this member: their home, or every free home site while they have none. */
export function marksOf(w: World, claims: Claims): Mark[] {
  const others: Mark[] = claims.claims.filter((c) => c.site !== claims.mine).map((c) => ({ site: c.site, is: "held" }));
  if (claims.mine !== null) return [...others, { site: claims.mine, is: "home" }];
  const held = new Set(claims.claims.map((c) => c.site));
  const free = w.sites.filter((s) => s.kind === "home" && !held.has(s.id));
  return [...others, ...free.map((s): Mark => ({ site: s.id, is: "free" }))];
}

/** A label over the Map: its words, and the world point its sign stands on. */
export interface Label {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  /** For a free site's name: the site's width in tiles, which must carry the name with margin (`hasRoom`). */
  readonly room?: number;
}
/** Screen pixels a tile from which sites' labels are drawn; further out, only your home's and the towns'. */
export const PLATES_FROM = 1;
/** Pixels of margin each side of a free site's name, inside its box on screen. */
export const ROOM_MARGIN = 12;

/** Whether a site `tiles` wide, at `pxPerTile`, carries a name `nameW` pixels wide with margin each side. */
export const hasRoom = (nameW: number, tiles: number, pxPerTile: number): boolean =>
  tiles * pxPerTile >= nameW + 2 * ROOM_MARGIN;

/** Tiles north of a square in which what stands fronts it: its north row of houses, and the capital's hall. */
const FRONTING = 2;

/** A town's name, standing over its square's middle, above the roofs of the row fronting its north side. */
export function townLabel(w: World, t: Town): Label {
  const q = t.square;
  const roofs = w.stands
    .filter((s) => s.x + s.w > q.x && s.x < q.x + q.w && s.y + s.h <= q.y && s.y + s.h >= q.y - FRONTING)
    .map((s) => s.y - STAND[s.kind].reach);
  return { text: t.name, x: q.x + q.w / 2, y: Math.min(q.y, ...roofs) };
}

/**
 * The Map's labels, best first: drawn in this order, one that would cover another already drawn is dropped
 * (`names` in `country-behind.ts`). Your home; the towns; the site picked; held sites; free ones where their box has
 * room for the name. Where the gate signs are drawn (`signs`, `signsAt`), they are the sites' names: no site's label.
 */
export function labelsOf(w: World, claims: Claims, picked: Picked, scale: number, signs: boolean): Label[] {
  const home = claims.mine === null ? undefined : siteOf(w, claims.mine);
  const named = (s: Site): Label => ({ text: plateOf(s, claims), x: s.x + s.w / 2, y: s.y + s.h / 2 });
  const towns = w.towns.map((t) => townLabel(w, t));
  if (signs) return towns;
  const out: Label[] = home ? [{ text: `${home.name}: your home`, x: home.x + home.w / 2, y: home.y }] : [];
  out.push(...towns);
  const pick = picked !== null && "site" in picked ? siteOf(w, picked.site) : undefined;
  if (pick !== undefined && pick !== home) out.push(named(pick));
  if (scale < PLATES_FROM) return out;
  const held = { has: (site: number): boolean => claimOn(claims, site) !== undefined };
  const others = w.sites.filter((s) => s !== home && s !== pick);
  out.push(...others.filter((s) => held.has(s.id)).map(named));
  out.push(
    ...others
      .filter((s) => !held.has(s.id))
      .map((s): Label => ({ text: plateOf(s, claims), x: s.x + s.w / 2, y: s.y + s.h / 2, room: s.w })),
  );
  return out;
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

/** What a site's signpost at its gate says: its name, and whose it is where it is held, your own too. */
export function signOf(site: { readonly id: number; readonly name: string }, claims: Claims): string {
  const held = claims.claims.find((c) => c.site === site.id);
  return held === undefined ? site.name : `${site.name}: ${held.name ?? "a member"}`;
}

/** How far, said in the card: here, on the way, or the ride's seconds. */
function rideLine(c: Country, node: number): string {
  const n = rideTo(c, node);
  if (n === 0) return "Your trap is here.";
  const going = standing(c) === null && "ride" in c.trap && c.trap.ride.to === node;
  return going ? `On the way: ${secondsText(n)}.` : `${secondsText(n)} away.`;
}

const goButton = (c: Country, node: number, label: string): Button[] =>
  rideTo(c, node) === 0 || ("ride" in c.trap && c.trap.ride.to === node)
    ? []
    : [{ label, does: { go: node }, tone: "go" }];

function siteCard(c: Country, site: Site, asked: Asked): Card {
  const claim = c.claims.claims.find((k) => k.site === site.id);
  const home = c.claims.mine === null ? undefined : siteOf(c.world, c.claims.mine);
  const mine = c.claims.mine === site.id || claim?.player === c.me;
  const who =
    site.kind === "outpost"
      ? "Outposts come later."
      : mine
        ? "Your home."
        : claim === undefined
          ? "Free."
          : `${claim.name ?? "A member"}'s home.`;
  const said = asked.refused?.site === site.id ? REFUSED[asked.refused.why] : null;
  const card = {
    title: site.name,
    under: townOf(c.world, site.town)?.name ?? "",
    lines: [who, rideLine(c, site.node)],
    said,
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
  const offer: Button[] =
    site.kind === "outpost" || (claim !== undefined && !mine)
      ? []
      : mine
        ? [{ label: "Give up this home", does: { askGiveUp: site.id }, tone: "plain" }]
        : home === undefined
          ? [{ label: "Make this my home", does: { claim: site.id }, tone: "yes" }]
          : [{ label: "Move my home here", does: { askMove: site.id }, tone: "yes" }];
  return { ...card, question: null, buttons: [...goButton(c, site.node, "Go"), ...offer] };
}

function townCard(c: Country, town: Town): Card {
  const homes = c.world.sites.filter((s) => s.town === town.id && s.kind === "home");
  const held = new Set(c.claims.claims.map((k) => k.site));
  const free = homes.filter((s) => !held.has(s.id)).length;
  return {
    title: town.name,
    under: town.kind === "capital" ? "The capital" : "A town",
    lines: [`${whole(free)} of ${whole(homes.length)} home sites free.`, rideLine(c, town.node)],
    said: null,
    question: null,
    buttons: goButton(c, town.node, "Go to the square"),
  };
}

/** The card for what is picked, or null for nothing (or something the world does not have). */
export function cardOf(c: Country, asked: Asked = NOTHING_ASKED): Card | null {
  if (c.picked === null) return null;
  if ("site" in c.picked) {
    const site = siteOf(c.world, c.picked.site);
    return site === undefined ? null : siteCard(c, site, asked);
  }
  const town = townOf(c.world, c.picked.town);
  return town === undefined ? null : townCard(c, town);
}
