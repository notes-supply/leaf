/**
 * The country's own interface, out of the gate on your yard on its site (`figure/out.ts`). As you go
 * out, what is for building and running the yard steps back (`body.abroad`, `index.html`: the tools,
 * the line over them, the power, the books, the research and the nudges, a little slid and faded as
 * a panel comes in), the commission folds smaller, and what was in hand, the card and an open panel
 * are put away; as you come back in, it all returns. The purse, Back to town and the settings stay.
 *
 * In the tools' place, a bar (`#abroad`): where you are (the town, and whose site you are on or
 * beside, from the room's marks: `figure/claims.ts`; or Guild Town's gate, `figure/square.ts`); the
 * pony trap and how it is; Home, which takes you back to your own gate (`Out.home`), or with no yard
 * here (`wander.ts`) "Guild Town", to its gate; on your own site, Land, the yard's list of its plots
 * for sale (`land-list.ts`), most wanted when you stand on them; with no yard here, on a free home
 * site that holds your yard, the offer to take it there (`home/here.ts`); and the people nearest you,
 * each a press to look at them, as a visit shows the yard's owner.
 *
 * From the Site rung out the yard's own building steps back (`body.far`) and the page is the map: there
 * the bar shows inside your fence too, so the trap is called from every rung (`barShows`); inside your
 * own fence it has no Home, which would take you nowhere.
 */
import { CAPITAL_NAME, townNames } from "@sequoia-leaf/country";
import { close as closeCards, shown as cardUp } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { CORAL } from "@sequoia-leaf/kit/palette.ts";
import { faceFor, facesCame } from "@sequoia-leaf/kit/skin.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";
import type { Town } from "@sequoia-leaf/land";

import { type Whose, whoseAt } from "../figure/claims.ts";
import { callTrap, HOME_WALK, type Out, out, outHooks } from "../figure/out.ts";
import { atTownGate, townGate } from "../figure/square.ts";
import { float } from "../fx.ts";
import type { Here, Offered } from "../home/here.ts";
import { toCountry } from "../origin.ts";
import { leftWords, roadWayTo, townKindWords, wayWords } from "../places.ts";
import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { type YardNow, yardNow } from "../stills/awaited.ts";
import { awayBySite, awayWords } from "../stills/catching.ts";
import { walkedIn, type Watched } from "../stills/watched.ts";
import { setTool } from "../tools.ts";
import { coversMoved } from "./covers.ts";
import { $, button, pic, shows } from "./parts.ts";
import { listsPlaces, pressHome } from "./places-card.ts";
import { beyondYard } from "./rungs.ts";

/** How many of the people nearest you the bar shows. */
export const NEAR = 4;
/** The capital's name. */
const CAPITAL = CAPITAL_NAME;
/** Where you are, at the capital's hall on its square: the way back into the town. */
export const TOWN_GATE = "Guild Town's gate";

/** The town you stand in: the nearest whose home parcels' reach (`Town.home`, in tiles) of its middle you are within; none in open country. */
function townHere(o: Out): Town | undefined {
  const at = toCountry(o.abroad.place.x, o.abroad.place.y);
  const far = (t: Town): number => Math.hypot(at.x / 16 - t.x, at.y / 16 - t.y);
  return o.region.layout.towns.filter((t) => far(t) <= t.home).toSorted((a, b) => far(a) - far(b))[0];
}

/** The towns' names, worked out once for the plan the page has (`townNames`). */
const named: { towns: readonly Town[] | null; names: ReadonlyMap<number, string> } = { towns: null, names: new Map() };

/** A town's name: the capital's, else as the plan names it. */
function townNameOf(o: Out, t: Town): string {
  if (t.id === 0) return CAPITAL;
  if (named.towns !== o.region.layout.towns)
    Object.assign(named, { towns: o.region.layout.towns, names: townNames(o.region.layout.towns) });
  return named.names.get(t.id) ?? CAPITAL;
}

/**
 * Whose site you are on or beside, in words (`me`, your player id): "Your yard", "Beside Quillon's
 * yard"; inside a neighbour's fence (`inside`), where you are their visitor, "Visiting Quillon's
 * yard". A neighbour's home as the page knows it now (`yard`, `stills/awaited.ts`): its yard not
 * drawn yet, "Quillon's yard, coming"; Leaf's word that the site holds none, "Quillon's site", for
 * there is no yard there to name. A neighbour's outpost is what it is: "Quillon's outpost". Null for
 * none.
 */
export function siteWords(whose: Whose | null, me: string, inside = false, yard: YardNow = "drawn"): string | null {
  if (whose === null) return null;
  const { claim, on } = whose;
  const words = claim.owner === me ? "your yard" : neighbours(claim.name, claim.kind === "outpost" ? "outpost" : yard);
  if (inside && on && claim.owner !== me) return `Visiting ${words}`;
  return on ? words.charAt(0).toUpperCase() + words.slice(1) : `Beside ${words}`;
}

/** A neighbour's place in words, by their name (null while Leaf knows none): a home as its yard is now (drawn, coming, or none), or an outpost. */
const NEIGHBOURS: Readonly<Record<YardNow | "outpost", (name: string | null) => string>> = {
  drawn: (name) => (name === null ? "a home" : `${name}'s yard`),
  coming: (name) => (name === null ? "a home, its yard coming" : `${name}'s yard, coming`),
  none: (name) => (name === null ? "a held site" : `${name}'s site`),
  outpost: (name) => (name === null ? "an outpost" : `${name}'s outpost`),
};
const neighbours = (name: string | null, place: YardNow | "outpost"): string => NEIGHBOURS[place](name);

/**
 * Where you are, in words: the town's country, and whose site you are on or beside, or Guild Town's
 * gate (null for none). Inside a neighbour's yard whose watch gave up (`stills/watched.ts`), "Not
 * live" in the town's place: what you see of it runs by the rules alone. On or beside a neighbour's
 * yard that stands at its away limit (`stills/catching.ts`), "Standing still: away more than 24 h" there: their owner
 * has been away longer than it runs on by itself, and it is not broken.
 */
export function whereWords(o: Out): { town: string; site: string | null } {
  const gate = townGate(o.region);
  if (gate !== null && atTownGate(gate, o.abroad.place)) return { town: CAPITAL, site: TOWN_GATE };
  const whose = whoseAt(o.region, o.claims(), o.abroad.place);
  const w = walkedIn.now;
  const here = townHere(o);
  const name = here === undefined ? null : townNameOf(o, here);
  const town = siteState(o, whose, w) ?? name ?? "The country";
  // A neighbour's home as the page knows its yard now: drawn, coming, or none (`stills/awaited.ts`).
  const yard = whose === null ? "drawn" : yardNow(whose.claim.site, whose.claim.kind);
  const site = siteWords(whose, o.who, w !== null && w.site === whose?.claim.site, yard);
  // In a town with nobody's site to name: the town, and what kind of town under it, as its card says (arrived somewhere).
  if (site === null && here !== undefined && town === name) return { town: townKindWords(here.kind), site: name };
  return { town, site };
}

/** What the site you stand on is doing, where the bar says so instead of the town: a watch that gave up, a neighbour away longer than their yard runs on by itself. */
function siteState(o: Out, whose: Whose | null, w: Watched | null): string | null {
  const away = whose === null || whose.claim.owner === o.who ? undefined : awayBySite.get(whose.claim.site);
  return notLive(w, whose?.claim.site) ?? (away === undefined ? null : awayWords(away));
}

/** "Not live" on the site of a watch that gave up (`watch`, the yard you walked into; `site`, the one you are on); null for any other. */
export const notLive = (watch: Pick<Watched, "site" | "state"> | null, site: number | undefined): string | null =>
  watch !== null && watch.site === site && watch.state === "failed" ? "Not live" : null;

/**
 * Where you stand, as the trap's button tells it: inside a fence (and the gate the trap would wait at,
 * "your gate", "Quillon's gate"), on a road or a lane, or off them (and on whose land, if anybody's).
 */
export type TrapPlace =
  | { readonly is: "fence"; readonly gate: string }
  | { readonly is: "way"; readonly way: "road" | "lane" }
  | { readonly is: "open"; readonly land: string | null };

/** What the trap's button says and does where you stand on foot: its words, and its tip. */
export function callWords(where: TrapPlace): { button: string; tip: string } {
  switch (where.is) {
    case "fence":
      return {
        button: "Trap to the gate",
        tip: `A trap cannot come inside a fence. It waits at ${where.gate}, and you walk out to it and get up.`,
      };
    case "way":
      return { button: "Call the trap", tip: `It draws up beside you on the ${where.way}. Press again to get down.` };
    case "open":
      return {
        button: "Call the trap",
        tip: `It draws up beside you${where.land === null ? "" : ` on ${where.land}`}. It is slower off the lanes and roads. Press again to get down.`,
      };
  }
}

/** Where you stand, as the trap's button tells it (`TrapPlace`). */
export function trapPlace(o: Out): TrapPlace {
  const gate = o.gateName();
  if (gate !== null) return { is: "fence", gate };
  const way = o.abroad.groundUnder();
  if (way !== "off") return { is: "way", way };
  const whose = whoseAt(o.region, o.claims(), o.abroad.place);
  if (whose === null || !whose.on) return { is: "open", land: null };
  const { owner, name } = whose.claim;
  return { is: "open", land: owner === o.who ? "your land" : name === null ? "a home's land" : `${name}'s land` };
}

/** How the trap is, in words: what its button does and says where you stand (`tip`), and how it is going (null where nothing is to say). */
export function trapWords(o: Out): { button: string; busy: boolean; state: string | null; tip: string } {
  const waits = o.trapWaitsAt;
  // Where it waits for you, under the button's words while it comes and waits: "At Quillon's gate".
  const at = waits === null ? null : `At ${waits}`;
  switch (o.abroad.phase) {
    case "coming":
      return { button: "The trap is coming", busy: true, state: at, tip: "It draws up for you." };
    case "waiting":
      return {
        button: "Send the trap away",
        busy: false,
        state: at,
        tip: `It waits at ${waits ?? "the gate"}: walk to it and you get up${o.drivesOn ? ", and it drives you where you chose" : ""}. Press this, or walk 12 tiles away from it, and it goes.`,
      };
    case "up":
      return { button: "Getting up", busy: true, state: null, tip: "You get up into the trap." };
    case "riding":
      return {
        button: "Get down",
        busy: false,
        state: ridingWords(o),
        tip: "It draws up, and you get down beside it.",
      };
    case "down":
      return { button: "Getting down", busy: true, state: null, tip: "You get down beside the trap." };
    case "foot":
    case "going":
      return { ...callWords(trapPlace(o)), busy: false, state: null };
  }
}

/**
 * How far is left of a drive to a place you chose, in tiles, while the bar says it ("973 tiles left"):
 * up in the trap while it drives itself there, on a trip (`Out.trip`); none at any other time, nor once
 * it has drawn up, whatever the estimate still says. A place's mark stays on the map for as long
 * (`ui/place-card.ts`): the one condition, read by both.
 */
export function tilesLeftSaid(o: Pick<Out, "abroad" | "trip">): number | null {
  // The drive is on while the trap drives itself along a way to where it was sent (`Trap.goingTo`): through a turn on
  // the spot and a wait for land at a corner; over as it draws up there, gets stuck, takes the keys, or you get down.
  // Not its speed, and not the estimate of how far is left.
  const going = o.abroad.trap?.goingTo ?? null;
  return o.abroad.phase === "riding" && going !== null ? o.trip.left : null;
}

/**
 * How the trap is while you are up in it, at every rung: on a drive to a place you chose (`tilesLeftSaid`,
 * the one condition, from the press), where to (`Trip.to`) and how far is left; else setting off; stopped
 * short, and why, in words (`Trap.why`: no way, stuck, as near as it gets); standing; or driven. The drives
 * proof reads the bar by it (`test/drives.ts`).
 */
export function ridingWords(o: Pick<Out, "abroad" | "trip">): string {
  const [t, to, left] = [o.abroad.trap, o.trip.to, tilesLeftSaid(o)];
  // Tiles left alone, as ever: no time while the trap's way is being changed under it. Standing for its way on, it says so.
  if (left !== null) {
    // How much is left, in the words it set off with (`leftWords`): about how long, or under a minute its tiles.
    const words = `${t?.waiting === true ? "finding the way on, " : ""}${leftWords(o.trip, Math.max(1, left))} left`;
    return to === null ? words.charAt(0).toUpperCase() + words.slice(1) : `To ${to}: ${words}`;
  }
  // Its way being looked for (`figure/asking.ts`): a moment, said as setting off.
  if (t?.settingOff === true) return "Setting off";
  if (t?.why != null) return t.why;
  if (t?.waiting === true) return "Finding the way on";
  return t === null || t.speed <= 0 ? "In the trap" : "Driving";
}

/** What Home is called: with no yard here, the town its gate takes you to. */
export const homeName = (o: Out): string => (o.yardless ? CAPITAL : "Home");

/** What Home does from where you are, in words. */
export function homeWords(o: Out): string {
  // With an outpost, Home lists your places (`places-card.ts`): its tip says so.
  if (listsPlaces(o))
    return "Shows your places: home, then each outpost, with how far each is. Choose one to go there.";
  // The page's own way to your gate: in tiles when walked, else about how long the drive is.
  const to = o.homeAt();
  const parts = roadWayTo(o.region, toCountry(o.abroad.place.x, o.abroad.place.y), toCountry(to.x, to.y));
  const far = wayWords({ parts, walk: o.homeTiles() <= HOME_WALK });
  const gate = o.yardless ? TOWN_GATE : "your gate";
  const [waits, by] = [o.trapWaitsAt, o.gateName()];
  const away = o.homeTiles() < 1 ? "You are there." : `It is ${far} away.`;
  if (o.abroad.phase === "riding") return `Drives you to ${gate} by the roads. ${away}`;
  if (waits !== null) return `Walks you to the trap at ${waits}, and it drives you to ${gate} by the roads. ${away}`;
  if (o.homeTiles() <= HOME_WALK) return `Walks you to ${gate}. ${away}`;
  if (by !== null)
    return `Calls the trap to ${by}, walks you out to it, and drives you to ${gate} by the roads. ${away}`;
  return `Calls the trap and drives you to ${gate} by the roads. ${away}`;
}

/**
 * What is offered where you stand (`home/here.ts`): with no yard here, on foot, on a free home site that
 * holds your yard; and the capital's homes as Leaf has said them so far, for the square's signpost.
 */
export const offering: {
  at: ((tx: number, ty: number) => Offered | null) | null;
  show: (site: number) => void;
  homes: (() => ReturnType<Here["homes"]>) | null;
} = { at: null, show: () => {}, homes: null };

/** The offer where you stand, on foot with no yard here: its site, its name and its words; null for none. */
function offerHere(o: Out): { site: number; name: string; words: string; taking: boolean } | null {
  const p = o.abroad.phase;
  if (!o.yardless || offering.at === null || (p !== "foot" && p !== "going" && p !== "waiting")) return null;
  const at = toCountry(o.abroad.place.x, o.abroad.place.y);
  const f = offering.at(Math.floor(at.x / 16), Math.floor(at.y / 16));
  return f === null ? null : { site: f.site.site, name: f.site.name, words: f.words, taking: f.taking };
}

/** Where you are, in words, with the free site you stand on named where it is offered you (`whereWords`). */
function whereHere(o: Out, offer: { readonly name: string } | null): { town: string; site: string | null } {
  const where = whereWords(o);
  return offer === null ? where : { town: where.town, site: offer.name };
}

/** The people nearest you, nearest first: who, and where (the page's pixels). */
export function nearest(o: Out): { player: string; name: string; x: number; y: number }[] {
  const at = o.abroad.place;
  return o.crowd
    .seen()
    .toSorted((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))
    .slice(0, NEAR)
    .map((p) => ({ player: p.player, name: p.name, x: p.x, y: p.y }));
}

/**
 * Whether the bar shows: out of your fence; and from the Site rung out (`far`, the yard's own interface
 * stepped back) inside it too, where it is the only way to call the trap.
 */
export const barShows = (o: Pick<Out, "outside">, far: boolean): boolean => o.outside || far;

/** Whether Home does anything from where you stand: not inside your own fence, where you are home already. */
export const homeHere = (o: Pick<Out, "wayTo" | "homeAt">): boolean => o.wayTo(o.homeAt()) !== "inside";

/** What the bar prints: nothing where it does not show (`barShows`), or with you not out at all. */
function abroadPrint() {
  const o = out();
  if (o === null || !barShows(o, beyondYard())) return null;
  const offer = offerHere(o);
  return {
    where: whereHere(o, offer),
    land: landHere(o),
    offer,
    trap: trapWords(o),
    homeName: homeName(o),
    homeHere: homeHere(o),
    home: homeWords(o),
    people: nearest(o).map((p) => ({ player: p.player, name: p.name })),
    faces: facesCame(),
  };
}

/** Whether the bar carries the Land button: out of the gate, on your own site's land, where its plots for sale are. */
export const landHere = (o: Out): boolean => o.outside && o.onSite;

/** What the bar asks of the rest of the interface (`hud.ts`): to put an open panel away, to look at a place, and to open the yard's Land list. */
export interface AbroadAsks {
  closePanel(): void;
  look(x: number, y: number): void;
  land(): void;
}

/** The bar out of the gate, in the tools' place; gives back what draws it again when its print changes. */
export function abroadBar(asks: AbroadAsks): () => void {
  // As you cross the fence, the yard's interface steps back or returns, and what was in hand is put away going out.
  outHooks.crossed = (away) => {
    document.body.classList.toggle("abroad", away);
    if (!away) return;
    setTool(null);
    // The yard's cards go; the map's (a place's) is not the walk's, and stays.
    const up = cardUp();
    if (up === null || !outHooks.mapCard(up.ref)) closeCards();
    asks.closePanel();
    S.nudge = null;
    S.brought = null;
  };
  /** Looks at where somebody near you is now. */
  const lookAt = (player: string): void => {
    const o = out();
    const p = o === null ? undefined : nearest(o).find((q) => q.player === player);
    if (p) asks.look(p.x, p.y);
  };
  const host = $("abroad");
  const where = el("div", "where");
  const trap = button("wood", [], () => callTrap());
  const home = button("wood", ["Home"], () => pressHome(home));
  const land = button("wood", ["Land"], () => asks.land());
  const offer = button("gold", [], () => {
    const site = offer.dataset.site;
    if (site !== undefined) offering.show(Number(site));
  });
  const people = el("div", "people");
  const help = { home: "", trap: "" };
  tip(
    trap,
    () => "Pony trap",
    () => help.trap,
  );
  tip(land, () => "Land", "Your site's land for sale. Show me takes you to a plot and its card.");
  tip(
    home,
    () => "Home",
    () => help.home,
  );
  host.append(where, offer, el("div", "acts", {}, trap, home, land), people);
  const refresh = shows(abroadPrint, (p) => {
    // The bar coming or going changes what stands over the map (`ui/covers.ts`); grown, it is measured again (`main.ts`).
    if (host.hidden !== (p === null)) coversMoved();
    host.hidden = p === null;
    if (p === null) return;
    land.hidden = !p.land;
    offer.hidden = p.offer === null;
    if (p.offer !== null) {
      offer.dataset.site = String(p.offer.site);
      offer.replaceChildren(p.offer.words);
      offer.disabled = p.offer.taking;
    }
    home.replaceChildren(p.homeName);
    home.hidden = !p.homeHere;
    const town = el("span", "k-label", { text: p.where.town });
    where.replaceChildren(
      el("b", "k-name", { text: p.where.site ?? p.where.town }),
      ...(p.where.site === null ? [] : [town]),
    );
    trap.replaceChildren(p.trap.button);
    trap.disabled = p.trap.busy;
    trap.classList.toggle("down", p.trap.state !== null);
    if (p.trap.state !== null) trap.append(el("span", "k-label", { text: p.trap.state }));
    help.home = p.home;
    help.trap = p.trap.tip;
    people.replaceChildren(
      ...p.people.map((q) => {
        const b = button("person", [pic(faceFor(q.player, q.name, true), 2), el("span", "", { text: q.name })], () =>
          lookAt(q.player),
        );
        tip(b, () => `Find ${q.name}`, "Looks at where they are now.");
        return b;
      }),
    );
  });
  // Each frame you are out, so the trap's button says at once what it does now.
  outHooks.stepped = refresh;
  // Stopping short of where a press sent you says so over your head.
  outHooks.short = (at, words) => {
    yardSfx.no();
    float(at.x, at.y - 30, words, CORAL, 3);
  };
  return refresh;
}
