/**
 * What Fika is asked in the Works, and what it answers (`cat.ts` shows them): each question in a
 * player's words, finishing "How do I ...", listed only while the yard has what it is about. An answer
 * is the cat talking: what to do in the plainest words, then the number that matters, read from the
 * rules and your own yard, and at most a dry aside after the instructions. Where the page can show the
 * thing, it says where (`Show`): a tile's card and the button on it, a panel, a view of the yard's
 * sheet, or a button of the page's own. Showing never spends, builds or sends anything.
 *
 * Which come first: those about the card or panel open now, then those about what the yard got most
 * recently, by the tier where it opens in the rules.
 */
import {
  ALL_KINDS,
  BOILER,
  CART_HOLDS,
  CARTDOCK,
  cartEvery,
  CARTS_FIRST,
  cartsMost,
  clearingState,
  CLOCK_LEAST,
  clockOpenedBy,
  COAL_BURN,
  deckAt,
  drawAt,
  FACTORY1,
  GOALS,
  groundOutposts,
  hasClock,
  highest,
  HOUSE,
  isBare,
  isFactory,
  isGraded,
  ITEM_INFO,
  JOINABLE,
  joinTiles,
  keepsQueue,
  type Kind,
  KIND_INFO,
  kindName,
  LEAPFROG,
  LOADING,
  locked,
  machineAt,
  nextCart,
  OUTPOST_TIERS,
  plotPrice,
  plotState,
  POWER,
  power,
  QUEUE_MOST,
  REACH,
  RISE,
  RISE_TOP,
  rises,
  type Route,
  routeAt,
  SHARE_MOST,
  SLOT_POINTS,
  slotsUsed,
  status,
  TICK_MS,
  TICKS,
  UNDO_MOST,
  UNPACKER,
  wayTo,
  type Yard,
} from "@sequoia-leaf/factory";
import { GRADES } from "@sequoia-leaf/factory/content/machines.ts";
import { countryOpen } from "@sequoia-leaf/kit/live.ts";
import { coinsText, num, powerText, timeText, whole } from "@sequoia-leaf/kit/say.ts";
import { folk } from "@sequoia-leaf/town/folk.ts";

import { forSale } from "../borders.ts";
import { CLOCK_BUTTON, PERCENT_ID } from "../clock/names.ts";
import { ROOM_TO_MOVE } from "../home/moving.ts";
import { CARTS_WAIT_WORDS } from "../kinds/route-card.ts";
import { goodsWords, onRoadTo, stillAsked, WAY } from "../outposts/clearing-way.ts";
import { MORE_GATES, outpostOffer, outpostsOffered, outpostWait } from "../outposts/open.ts";
import { plotAsked } from "../press.ts";
import { clerkGoal, mayQueue } from "../queue.ts";
import { buildsOf, wantsOf } from "../sends/docks.ts";
import { SHARES_BUTTON, SHARES_ID } from "../shares/names.ts";
import { hasShares, sharesOpenedBy } from "../shares/shares.ts";
import { S } from "../state.ts";
import { usable } from "../tools.ts";
import { troubled } from "../trouble.ts";
import { landForSale } from "../ui/land-list.ts";
import type { PanelId } from "../ui/panels.ts";
import { tileRef } from "../ui/refs.ts";
import { helpLine } from "../ui/town-pay.ts";
import type { View } from "../ui/views.ts";

/** The Works' cat, as the town knows it. */
export const FIKA = folk("embertoe");

/**
 * Where "Show me" goes: a tile's card with the button on it to light (none: the card alone), a panel, a view of the
 * yard's sheet, a button of the page, the map picking a free outpost gate (`outposts/find.ts`), which takes nothing till
 * a gate's take is pressed, or the map picking a town for the loading dock on a tile
 * (`sends/offering.ts`), which sends nothing till a town is sent; or the settings menu at "Tell us what broke", where
 * nothing is sent till the player presses Send.
 */
export type Show =
  /** `lit`: parts lit beside the button, each by its selector whenever it is up while the light lasts (the Clock's way in, then its field). */
  | { readonly card: number; readonly button: string | null; readonly lit?: readonly string[] }
  | { readonly panel: PanelId }
  | { readonly view: View }
  | { readonly part: string }
  | { readonly outposts: true }
  | { readonly send: number }
  | { readonly tell: true };

/** A step of an answer, and where its own Show me goes: in the yard at `site` (null: home), the page going there first. */
export interface Step {
  readonly text: string;
  readonly site: number | null;
  readonly show: Show | null;
}

/** An answer: two or three short sentences, and where the page can show the thing; or a way in steps, a Show me on each. */
export interface Answer {
  readonly lines: readonly string[];
  readonly show: Show | null;
  readonly steps?: readonly Step[];
}

/** What is open as the question list is drawn: the tile whose card is pinned (-1 for none) and the panel up. */
export interface Open {
  readonly picked: number;
  readonly panel: string | null;
  /** Whether the yard's sheet has its lists yet (Trouble, Land): a yard of one plot has none. */
  readonly lists: boolean;
}

export interface Ask {
  readonly id: string;
  /** How a player asks it, after "How do I ...". */
  readonly ask: string;
  /** Whether the yard has what it is about: only then is it listed. */
  readonly has: () => boolean;
  /** Whether the card or panel open is about it: then it goes first. */
  readonly about: (open: Open) => boolean;
  /** The tier where what it is about opens: the higher, the more recently a yard got it. */
  readonly opens: () => number;
  readonly answer: (open: Open) => Answer;
}

// ---------- what the yard has ----------

/** The tier of the first goal that unlocks a kind; 0 for one a new yard has. */
function tierOfKind(k: Kind): number {
  const name = kindName(k);
  return GOALS.find((g) => g.unlocks.kinds?.some((n) => n === name))?.tier ?? 0;
}

/** The tier of the first goal that opens a second grade of anything. */
const gradesTier = (): number =>
  GOALS.find((g) => Object.values(g.unlocks.grades ?? {}).some((n) => (n ?? 0) >= 2))?.tier ?? 0;

/** No card and no panel open: a question asked of the yard as a whole. */
const NONE_OPEN: Open = { picked: -1, panel: null, lists: true };

/** The kind standing on the tile whose card is open, if any. */
const kindOpen = (open: Open): number | undefined => (open.picked < 0 ? undefined : S.world.kind[open.picked]);

/** The route of the dock whose card is open, if it is a dock on one. */
function routeOpen(open: Open): Route | null {
  const k = kindOpen(open);
  if (k !== LOADING && k !== CARTDOCK) return null;
  return routeAt(S.world, open.picked, k === LOADING);
}

/** A dock of a route standing in the yard you build in: its loading dock, else its cart dock; -1 for none. */
function dockHere(r: Route): number {
  if (r.from === S.world.site) return r.load;
  return r.to === S.world.site && r.town === null ? r.drop : -1;
}

/** The route an answer is about: the open card's, else the first with a dock here, else the first. */
const routeOf = (open: Open): Route | null =>
  routeOpen(open) ?? S.home.routes.find((r) => dockHere(r) >= 0) ?? S.home.routes[0] ?? null;

/** The first loading dock standing in a yard (this one unless said) with no route, else any loading dock there; -1 for none. */
function loadingDock(w: Yard = S.world): number {
  let any = -1;
  for (let i = 0; i < w.kind.length; i++) {
    if (w.kind[i] !== LOADING || (w.part[i] ?? 0) !== 0) continue;
    if (routeAt(w, i, true) === null) return i;
    if (any < 0) any = i;
  }
  return any;
}

/** The own tile of the first piece of a kind standing in a yard (this one unless said); -1 for none. */
function tileOf(k: Kind, w: Yard = S.world): number {
  for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === k && (w.part[i] ?? 0) === 0) return i;
  return -1;
}

/** The town an answer about towns names: the open dock's route's, any route's to a town, else the nearest by road. */
function townOf(open: Open): number | null {
  const r = routeOpen(open) ?? S.home.routes.find((x) => x.town !== null) ?? null;
  if (r !== null && r.town !== null) return r.town;
  const near = S.home.towns.names
    .map((_, t) => ({ t, way: wayTo(S.home, t) }))
    .filter((x) => x.way !== null)
    .toSorted((a, b) => (a.way ?? 0) - (b.way ?? 0))[0];
  return near?.t ?? null;
}

const townName = (t: number): string => S.home.towns.names[t] ?? "The town";

/** Whether the yard may send to towns: the loading dock open, and a home in the country that knows of a town. */
const sends = (): boolean => S.world.site === null && usable(LOADING) && S.home.towns.names.length > 0;

/** The highest grade any kind may be built at here. */
const topGrade = (): number => Math.max(0, ...ALL_KINDS.map((k) => (isGraded(k) ? highest(S.world.open, k) : 0)));

/** Whether a home is offered here: to choose (a yard on the guild land), to move (a yard in its home), or neither. */
const homeOffer = (): "choose" | "move" | null =>
  !countryOpen() || S.visiting || S.alone ? null : S.home.land.id === undefined ? "choose" : "move";

/** How many of this tier's lessons and its commission are not done yet; none where no tier comes after. */
function leftInTier(): number | null {
  const open = S.world.open;
  const closers = GOALS.flatMap((g, n) =>
    g.tier === open.tier && (g.kind === "lesson" || g.kind === "commission") ? [n] : [],
  );
  return closers.length === 0 ? null : closers.filter((n) => open.done[n] !== 1).length;
}

/** "2 pieces are" or "1 piece is". */
const are = (n: number, one: string, many: string): string => `${whole(n)} ${n === 1 ? `${one} is` : `${many} are`}`;

// ---------- the questions ----------

const carts: Ask = {
  id: "carts",
  ask: "get more carts?",
  has: () => S.home.routes.length > 0,
  about: (o) => routeOpen(o) !== null,
  opens: () => tierOfKind(LOADING),
  answer: (o) => {
    const r = routeOf(o);
    const at = r === null ? -1 : dockHere(r);
    const show = at < 0 ? null : { card: at, button: "Max" };
    if (r === null) return { lines: [], show };
    const price = nextCart(r);
    if (price === null)
      return {
        lines: [
          "This route has all the carts its road takes: send from another loading dock for more.",
          `A road of ${whole(r.length)} tiles takes ${whole(cartsMost(r.length))} carts at most.`,
        ],
        show,
      };
    return {
      lines: [
        "Pick how many carts to buy at either dock.",
        `The next cart costs ${coinsText(price)} and brings departures to one every ${timeText(cartEvery(r.length, r.carts + 1))}.`,
        `Max picks as many as you can afford, up to the road's limit of ${whole(cartsMost(r.length))} carts.`,
      ],
      show,
    };
  },
};

const send: Ask = {
  id: "send",
  ask: "send things to a town?",
  has: sends,
  about: (o) => kindOpen(o) === LOADING && routeOpen(o) === null,
  opens: () => tierOfKind(LOADING),
  answer: () => {
    const at = loadingDock();
    return {
      lines: [
        "Build a loading dock and belt things into it, then press Send to… on its card and pick a town on the map.",
        `A route is free and comes with ${whole(CARTS_FIRST)} carts of ${whole(CART_HOLDS)} things; the first leaves ${CARTS_WAIT_WORDS} after you send.`,
      ],
      show: at >= 0 && routeAt(S.world, at, true) === null ? { send: at } : { part: `#dock [data-tool="${LOADING}"]` },
    };
  },
};

const wants: Ask = {
  id: "wants",
  ask: "see what a town wants?",
  has: () => sends() && S.home.towns.orders.some((o) => o !== null),
  about: (o) => kindOpen(o) === LOADING || kindOpen(o) === CARTDOCK,
  opens: () => tierOfKind(LOADING),
  answer: (o) => {
    const t = townOf(o);
    const what = t === null ? null : wantsOf(t);
    const at = loadingDock();
    return {
      lines: [
        "Press Send to… on a loading dock's card: the map marks each town with what its order wants.",
        t !== null && what !== null
          ? `${townName(t)} wants ${what} now.`
          : "A town with no order wants nothing just now.",
      ],
      show: at < 0 ? null : routeAt(S.world, at, true) === null ? { send: at } : { card: at, button: null },
    };
  },
};

const fillTown: Ask = {
  id: "fill-town",
  ask: "fill a town order on my own?",
  has: () => S.world.site === null && S.home.towns.orders.some((o) => o !== null),
  about: (o) => kindOpen(o) === LOADING || (routeOpen(o)?.town ?? null) !== null,
  opens: () => 0,
  answer: () => ({
    lines: [
      sends()
        ? "Pick a town on the map. Send any mix of the listed goods from a loading dock."
        : "Pick a town on the map. Send spare goods from your depot for this order.",
      "When the order fills, you earn Coins and town help for your share.",
      helpLine,
    ],
    show: { part: "body:not(.on-map) #corner .map-out, .on-map .c-order-toggle" },
  }),
};

const full: Ask = {
  id: "full",
  ask: "sell for full price?",
  has: () => S.home.routes.some((r) => r.town !== null),
  about: (o) => (routeOpen(o)?.town ?? null) !== null,
  opens: () => tierOfKind(LOADING),
  answer: (o) => {
    const t = townOf(o);
    const what = t === null ? null : wantsOf(t);
    const r = routeOpen(o) ?? S.home.routes.find((x) => x.town !== null && x.town === t) ?? null;
    const at = r === null ? -1 : dockHere(r);
    return {
      lines: [
        "Send a town what its order wants or what it builds with: anything else sells for half.",
        t !== null && what !== null
          ? `${townName(t)}'s order wants ${what}.`
          : "A town with no order buys everything at full price.",
        `${FIKA.name} only eats what ${FIKA.name} asks for, too.`,
      ],
      show: at < 0 ? null : { card: at, button: null },
    };
  },
};

const builds: Ask = {
  id: "builds",
  ask: "sell for twice the depot's price?",
  has: () => sends() && (S.home.towns.builds?.some((b) => b.length > 0) ?? false),
  about: (o) => kindOpen(o) === LOADING || (routeOpen(o)?.town ?? null) !== null,
  opens: () => tierOfKind(LOADING),
  answer: (o) => {
    const t = townOf(o);
    const what = t === null ? null : buildsOf(t);
    const at = loadingDock();
    return {
      lines: [
        "Send a town what it builds with: it buys as many as you send at twice the depot's price.",
        ...(t !== null && what !== null ? [`${townName(t)} builds with ${what}.`] : []),
      ],
      show: at < 0 ? null : routeAt(S.world, at, true) === null ? { send: at } : { card: at, button: null },
    };
  },
};

const getHome: Ask = {
  id: "home",
  ask: "get a home?",
  has: () => homeOffer() === "choose",
  about: () => false,
  opens: () => 0,
  answer: () => ({
    lines: ["Press Map and pick a free home site.", "Your yard goes there with everything in it."],
    show: { part: "#corner .map-out" },
  }),
};

const moveHome: Ask = {
  id: "move",
  ask: "move my home?",
  has: () => homeOffer() === "move",
  about: () => false,
  opens: () => 0,
  answer: () => ({
    lines: [
      "Press Map, pick a free home site and press Move my home here.",
      ROOM_TO_MOVE,
      "You can also move back to a former home if it is free and your yard still fits.",
    ],
    show: { part: "#corner .map-out" },
  }),
};

const outpost: Ask = {
  id: "outpost",
  ask: "get an outpost?",
  has: () => outpostsOffered() || outpostWait() !== null,
  about: () => false,
  opens: () => OUTPOST_TIERS[groundOutposts(S.home)] ?? 0,
  answer: () => {
    const wait = outpostWait();
    return {
      lines: [
        wait ?? "Press Show me, pick a free gate and press Take on its card.",
        wait ? "Then press Find an outpost on the Tier screen." : outpostOffer(),
        MORE_GATES,
      ],
      show: wait ? { panel: "tier" } : { outposts: true },
    };
  },
};

const loads: Ask = {
  id: "loads",
  ask: "bring loads home from my outpost?",
  has: () => groundOutposts(S.home) > 0,
  about: (o) => [LOADING, CARTDOCK, UNPACKER].some((k) => kindOpen(o) === k),
  opens: () => OUTPOST_TIERS[0] ?? 0,
  answer: () => {
    const home = S.world.site === null;
    const at = home ? tileOf(CARTDOCK) : loadingDock();
    return {
      lines: [
        "Build a cart dock at home and belt its loads into an unpacker.",
        "At the outpost, belt loads from a gatherer on a seam into a loading dock.",
        "Press Send to… on the loading dock, pick Home and press Send here.",
      ],
      show: at < 0 ? { part: `#dock [data-tool="${home ? CARTDOCK : LOADING}"]` } : { card: at, button: null },
    };
  },
};

/** Coal burns in a boiler (13-12, the lead): what a member running short of deadfall asks, and where an outpost's coal goes. */
const coal: Ask = {
  id: "coal",
  ask: "keep my boilers going without belts of deadfall?",
  has: () => locked(S.world.open, { build: BOILER }) === null && (outpostsOffered() || groundOutposts(S.home) > 0),
  about: (o) => kindOpen(o) === BOILER,
  opens: () => OUTPOST_TIERS[0] ?? 0,
  answer: () => {
    const held = groundOutposts(S.home) > 0;
    return {
      lines: [
        "Burn coal. A boiler takes it from any side, as it takes deadfall.",
        `A coal lasts ${whole((COAL_BURN * TICK_MS) / 1000)} seconds, as long as ${whole(COAL_BURN / TICKS.burn)} pieces of deadfall, so one slow belt keeps a row of boilers going.`,
        held
          ? "Bring your outpost's loads home and belt the coal from the unpacker into your boilers."
          : "Coal comes from an outpost by a town with coal. Its gate's card says so.",
      ],
      show: held ? pieceOr(UNPACKER, tileOf(UNPACKER)) : { outposts: true },
    };
  },
};

/** The outpost an answer about clearing there is about: the one you build in, else one clearing a plot, else the first. */
function outpostOf(): Yard | null {
  if (S.world.site !== null && !S.world.inside && !deckAt(S.world.site)) return S.world;
  return S.home.outposts.find((o) => o.clearing !== null) ?? S.home.outposts.find((o) => !deckAt(o.site)) ?? null;
}

/** A piece's card in a yard, else its slot in the toolbar. */
const pieceOr = (k: Kind, i: number): Show =>
  i < 0 ? { part: `#dock [data-tool="${k}"]` } : { card: i, button: null };

const feed: Ask = {
  id: "feed",
  ask: "clear a plot at my outpost?",
  has: () => groundOutposts(S.home) > 0,
  about: (o) => kindOpen(o) === HOUSE || (S.world.site !== null && forSale(S.world).includes(plotAsked(S.world))),
  opens: () => OUTPOST_TIERS[0] ?? 0,
  answer: () => {
    const o = outpostOf();
    if (o === null) return { lines: [], show: null };
    const asks = stillAsked(o);
    const road = onRoadTo(S.home, o.site);
    // The plot being cleared, else the nearest for sale that is cleared before it is bought: its card has Clear it.
    const being = o.land.plots.find((p) => p.plot === o.clearing?.plot)?.name;
    const toClear = (name: string): boolean => {
      const p = o.land.plots.find((q) => q.name === name);
      return p !== undefined && clearingState(o, p.plot) === "to clear";
    };
    const plot = landForSale(o).find((p) => (being === undefined ? toClear(p.name) : p.name === being));
    const dock = loadingDock(S.home);
    const free = dock >= 0 && routeAt(S.home, dock, true) === null;
    return {
      lines: [
        "Its house takes what a clearing there asks for, by cart from home, and nothing else.",
        asks === null ? "No plot there is being cleared." : `It still asks for ${goodsWords(asks)}.`,
        road.length === 0 ? "Nothing is on the road to it." : `On the road: ${goodsWords(road)}.`,
      ],
      show: null,
      steps: [
        { text: WAY[0], site: o.site, show: plot ? { card: plot.tile, button: being ? null : "Clear it" } : null },
        { text: WAY[1], site: o.site, show: pieceOr(CARTDOCK, tileOf(CARTDOCK, o)) },
        { text: WAY[2], site: null, show: pieceOr(LOADING, dock) },
        { text: WAY[3], site: null, show: free ? { send: dock } : pieceOr(LOADING, dock) },
        { text: WAY[4], site: o.site, show: { panel: "orders" } },
      ],
    };
  },
};

const coins: Ask = {
  id: "coins",
  ask: "earn Coins?",
  has: () => true,
  about: (o) => o.panel === "orders",
  opens: () => 0,
  answer: () => {
    const best = Math.max(0, ...S.world.board.map((s) => s.pay));
    return {
      lines: [
        "Belt items into the depot to fill orders, then press Hand over in Orders.",
        best > 0
          ? `The best side order on your board pays ${coinsText(best)}.`
          : "Lessons and commissions pay as you finish them.",
      ],
      show: { panel: "orders" },
    };
  },
};

const tierUp: Ask = {
  id: "tier",
  ask: "unlock more machines?",
  has: () => leftInTier() !== null,
  about: (o) => o.panel === "tier" || o.panel === "research",
  opens: () => 0,
  answer: () => ({
    lines: [
      "Finish this tier's lessons and its commission: the next tier opens new machines.",
      `${are(leftInTier() ?? 0, "goal", "goals")} left before tier ${whole(S.world.open.tier + 1)}.`,
    ],
    // The tier's screen opens with tier 1 (`tierOpen`); before it, Orders shows the lesson in hand.
    show: { panel: S.world.open.tier >= 1 ? "tier" : "orders" },
  }),
};

/** What a piece draws at half its pace, in per cent of its own (`drawAt`). */
const HALF_DRAWS = (100 * drawAt(POWER, { n: 1, d: 2 })) / POWER;

const joining: Ask = {
  id: "joining",
  ask: "join machines?",
  has: () => S.world.open.joining,
  about: (o) => !!JOINABLE[kindOpen(o) ?? -1],
  opens: () => GOALS.find((g) => g.unlocks.joining)?.tier ?? 0,
  answer: (o) => {
    const y = S.world;
    const kinds = ALL_KINDS.filter((k) => JOINABLE[k]);
    const names = kinds.map((k) => KIND_INFO[k]?.name + "s").join(" or ");
    const ready = (i: number) => !!JOINABLE[y.kind[i] ?? -1] && !y.joined.has(i) && joinTiles(y, i).length > 1;
    const tile = ready(o.picked) ? o.picked : y.kind.findIndex((_, i) => ready(i));
    const joined = y.joined.has(o.picked) ? o.picked : y.joined.keys().next().value;
    const target = tile >= 0 ? tile : joined;
    return {
      lines: [
        `Place two or more ${names} of the same kind in a full rectangle.`,
        "Press Join on any of them. They share a hold and a clock, and belts can connect on any side.",
        "Press Split to separate them again. They keep their grades, goods and work.",
      ],
      show:
        target === undefined
          ? { part: `#dock [data-tool="${kinds[0]}"]` }
          : { card: machineAt(y, target), button: tile >= 0 ? "Join" : "Split" },
    };
  },
};

const speed: Ask = {
  id: "speed",
  ask: "change a machine's speed?",
  has: () => S.world.open.underclock || S.world.open.overclock,
  about: (o) => hasClock(kindOpen(o) ?? -1),
  opens: () => GOALS[clockOpenedBy("underclock") ?? -1]?.tier ?? 0,
  answer: (o) => {
    const k = kindOpen(o);
    const { overclock, slots } = S.world.open;
    return {
      lines: [
        "Click a machine, gatherer or burner, press Clock on its card, and set it as a percent or as items a minute.",
        overclock
          ? `Past 100% it uses an overclock slot for each ${num(SLOT_POINTS)} points started. This yard uses ${num(slotsUsed(S.world))} of ${num(slots)}.`
          : `It runs from ${num(CLOCK_LEAST)}% to 100%. At half its pace it draws ${num(HALF_DRAWS)}% of the power.`,
      ],
      // The Clock's way in on the card, then its percent field once the Clock's card is up.
      show:
        k !== undefined && hasClock(k)
          ? { card: o.picked, button: null, lit: [`.${CLOCK_BUTTON}`, `#${PERCENT_ID}`] }
          : null,
    };
  },
};

const faster: Ask = {
  id: "faster",
  ask: "make a machine faster?",
  has: () => topGrade() >= 2,
  about: (o) => isGraded(kindOpen(o) ?? -1),
  opens: gradesTier,
  answer: (o) => {
    const two = GRADES[1];
    const k = kindOpen(o);
    return {
      lines: [
        "Pick its kind in the toolbar, choose a higher grade on the line above it, and build over the one standing.",
        two
          ? `Grade 2 works ${num(two.pace)} times as fast and costs ${num(two.price)} times as much; you pay only the difference.`
          : "A higher grade works faster.",
      ],
      show: k !== undefined && isGraded(k) ? { part: `#dock [data-tool="${k}"]` } : null,
    };
  },
};

const factories: Ask = {
  id: "factories",
  ask: "build inside a Modular Machine?",
  has: () => S.visiting === null && locked(S.world.open, { build: FACTORY1 }) === null,
  about: (o) => isFactory(kindOpen(o) ?? -1),
  opens: () => 6,
  answer: () => ({
    lines: [
      "Place a Modular Machine from the dock and press Step inside. Connect it to power in the yard.",
      "Finish the tier 7 commission for 2×2 machines and tier 8 for 3×3. Choose the size above the dock.",
      S.world.inside && !S.world.inside.walls
        ? "This older floor still has its power socket in the middle."
        : "The four walls carry power " + REACH.wall / 100 + " tiles in. Use pylons to reach further.",
      "Each opening connects to one spot outside. Run a belt away from the wall to bring goods in, or towards it to send them out.",
      "Your changes stay here. Save a layout to place another copy or choose which copies to update.",
    ],
    show: S.world.inside ? null : { part: '#dock [aria-label="Modular Machine"]' },
  }),
};

const clearings: Ask = {
  id: "clearings",
  ask: "clear several plots while I am away?",
  has: () => mayQueue(S.world),
  about: (o) => o.panel === "orders" && keepsQueue(S.world),
  opens: () => GOALS[clerkGoal() ?? -1]?.tier ?? 0,
  answer: () => ({
    lines: [
      "Start one plot's clearing, then open another plot's card and press Line it up.",
      `Each is handed over once it has all it wants and the next begins, while you are away. ${num(QUEUE_MOST)} can wait in line.`,
      "A cleared plot is bought when you are next here, at its price then. Orders shows the line and its total.",
    ],
    show: { panel: "orders" },
  }),
};

/** The splitter the question is about: the one whose card is open, else the first standing in the yard; -1 for none. */
function splitterFor(open: Open): number {
  const w = S.world;
  return hasShares(kindOpen(open) ?? -1) ? open.picked : w.kind.findIndex((k) => hasShares(k));
}

const arm: Ask = {
  id: "leapfrog",
  ask: "reach across a belt with an Arm?",
  has: () => usable(LEAPFROG),
  about: (o) => kindOpen(o) === LEAPFROG,
  opens: () => tierOfKind(LEAPFROG),
  answer: (o) => {
    const i = kindOpen(o) === LEAPFROG ? o.picked : tileOf(LEAPFROG);
    return {
      lines: [
        "Press Reach with an Arm in hand, or press an Arm in your yard.",
        "Set Pick up (green) and Drop (gold) from 1 to 4 tiles each way.",
        "For a mixed belt, choose Only this item.",
      ],
      show: i < 0 ? pieceOr(LEAPFROG, i) : { card: i, button: null, lit: [".arm-pickup", ".arm-reach"] },
    };
  },
};

const shares: Ask = {
  id: "shares",
  ask: "send a share of a line each way?",
  has: () => S.world.open.first,
  about: (o) => hasShares(kindOpen(o) ?? -1),
  opens: () => GOALS[sharesOpenedBy() ?? -1]?.tier ?? 0,
  answer: (o) => {
    const i = splitterFor(o);
    return {
      lines: [
        `Click a splitter and press Shares on its card. Each way that sends takes a whole number, 0 to ${num(SHARE_MOST)}.`,
        "For example, set East to 1 and North to 5 to send 1 in 6 east and the rest north.",
        "A way that cannot take its thing passes it on or holds the line: the switch under the shares sets which.",
      ],
      // The Shares button on a splitter's card, then the section once its own card is up.
      show: i < 0 ? null : { card: i, button: null, lit: [`.${SHARES_BUTTON}`, `#${SHARES_ID}`] },
    };
  },
};

/** The machine full of one part while it waits for another that the question is about: the one whose card is open, else the first the yard lists in trouble. */
function filledUp(open: Open): number {
  const full = (i: number): boolean => i >= 0 && status(S.world, i)?.spare !== undefined;
  if (full(open.picked)) return open.picked;
  const found = troubled(S.world);
  for (let c = 0; c < found.count; c++) if (full(found.tiles[c] ?? -1)) return found.tiles[c] ?? -1;
  return -1;
}

const filled: Ask = {
  id: "filled",
  ask: "stop a machine filling up with one part?",
  has: () => filledUp(NONE_OPEN) >= 0,
  about: (o) => o.picked >= 0 && filledUp(o) === o.picked,
  // Listed only while a machine is full: it is about the yard as it is now, so with the yard's newest.
  opens: () => S.world.open.tier,
  answer: (o) => {
    const i = filledUp(o);
    const st = i < 0 ? null : status(S.world, i);
    const name = (KIND_INFO[S.world.kind[i] ?? -1]?.name ?? "machine").toLowerCase();
    const many = (n: number): string => ITEM_INFO[n]?.many ?? "";
    const [spare, missing] = [st?.spare, st?.missing ?? []];
    return {
      lines: [
        `${/^[aeiou]/.test(name) ? "An" : "A"} ${name} takes things in at its back and both sides.`,
        spare === undefined
          ? "Bring each part in its own way, and it cannot fill up with the wrong one."
          : `Bring ${many(spare)} in one way and ${missing.map(many).join(" and ")} another, and it cannot fill up with the wrong one.`,
      ],
      // Its card, with Empty lit: that clears what it is full of now.
      show: i < 0 ? null : { card: i, button: "Empty" },
    };
  },
};

const showCause = (card: number): Show => ({
  card,
  button: null,
  lit: [`.k-info.pinned[data-kit-card="${tileRef(card)}"] .said`],
});

const stopped: Ask = {
  id: "stopped",
  ask: "see why a machine stopped?",
  has: () => true,
  about: (o) => o.panel === "depot" || (o.picked >= 0 && stoppedAt(o.picked)),
  opens: () => 0,
  answer: (o) => {
    if (o.picked >= 0 && stoppedAt(o.picked))
      return {
        lines: ["Read what this piece needs. Follow the underlined names along the line."],
        show: showCause(o.picked),
      };
    const found = troubled(S.world);
    const n = found.count;
    const tile = n > 0 ? found.tiles[0] : undefined;
    const now = n > 0 ? `${are(n, "piece", "pieces")} in trouble now.` : "There are no pieces in trouble now.";
    return {
      lines: [
        "Open the piece to see what it needs or what is in the way.",
        "Follow the underlined names along the line.",
        now,
      ],
      show: tile !== undefined ? showCause(tile) : o.lists ? { view: "trouble" } : null,
    };
  },
};

function stoppedAt(i: number): boolean {
  const st = status(S.world, i);
  return !!st && (st.trouble || st.state === "waiting");
}

const more: Ask = {
  id: "power",
  ask: "get more power?",
  has: () => true,
  about: (o) => o.panel === "power",
  opens: () => 0,
  answer: () => {
    const givers = ALL_KINDS.flatMap((k) => {
      const info = KIND_INFO[k];
      return info && info.gives > 0 && locked(S.world.open, { build: k }) === null ? [info.name.toLowerCase()] : [];
    });
    const p = power(S.world);
    return {
      lines: [
        givers.length === 0
          ? "Finish your lessons: the first thing that makes power opens soon."
          : `Build a ${givers.join(" or a ")}, and pylons so its power reaches your machines.`,
        `You make ${powerText(p.supply)} power and use ${powerText(p.demand)}.`,
      ],
      show: { panel: "power" },
    };
  },
};

const undo: Ask = {
  id: "undo",
  ask: "undo a mistake?",
  has: () => true,
  about: () => false,
  opens: () => 0,
  answer: () => ({
    lines: [
      `Use Undo and Redo at the top right for your last ${whole(UNDO_MOST)} changes.`,
      "Point or tap once to look, then tap once per change unless a price or warning calls for two taps.",
      "Pieces come back empty and docks lose their routes and carts.",
    ],
    show: { part: "#yard-history" },
  }),
};

const land: Ask = {
  id: "land",
  ask: "get more land?",
  has: () => landForSale(S.world).length > 0,
  about: (o) => o.panel === "depot",
  opens: () => 0,
  answer: () => ({
    lines: [
      "Open the yard's sheet at Land, press Show me on a plot, then Buy on its card.",
      `The cheapest plot for sale costs ${coinsText(Math.min(...landForSale(S.world).map((p) => p.price)))}.`,
    ],
    show: { view: "land" },
  }),
};

const ground: Ask = {
  id: "ground",
  ask: "see what ground a plot covers?",
  has: () => landForSale(S.world).length > 0,
  about: () => forSale(S.world).includes(plotAsked(S.world)),
  opens: () => 0,
  answer: () => {
    const first = landForSale(S.world)[0];
    return {
      lines: [
        "Point at a plot's price sign, or tap it. A dashed line goes round the ground you would get.",
        "Plot borders (B) outline every plot for sale at once, dimmer than your own.",
      ],
      show: first === undefined ? null : { card: first.tile, button: null },
    };
  },
};

/** The cheapest plot for sale that rises in price (`RISE`); null for none. */
function risingForSale(): { readonly name: string; readonly price: number } | null {
  const w = S.world;
  const sale = w.land.plots.filter((p) => rises(p) && plotState(w, p.plot).state === "for sale");
  const cheapest = sale.reduce<(typeof sale)[number] | null>(
    (a, p) => (a === null || plotPrice(w, p.plot) < plotPrice(w, a.plot) ? p : a),
    null,
  );
  return cheapest && { name: cheapest.name, price: plotPrice(w, cheapest.plot) };
}

const dearer: Ask = {
  id: "dearer",
  ask: "know why land gets dearer?",
  has: () => risingForSale() !== null,
  about: (o) => {
    const p = o.picked < 0 ? undefined : S.world.land.plots[S.world.land.plot[o.picked] ?? -1];
    return p !== undefined && rises(p) && !S.world.plots.includes(p.plot);
  },
  opens: () => {
    const step = Math.min(...S.world.land.plots.filter(rises).map((p) => p.step));
    return GOALS.find((g) => (g.unlocks.land ?? 0) >= step)?.tier ?? 0;
  },
  answer: () => {
    const plot = risingForSale();
    const tile = plot && landForSale(S.world).find((p) => p.name === plot.name)?.tile;
    return {
      lines: [
        `Every ${coinsText(RISE.worth)} of land you own past the first ring makes the rest ${RISE.percent}% dearer.`,
        "A dear plot raises prices more than a cheap one.",
        "So the order you buy in does not change what you pay in total.",
        `It stops at ${RISE_TOP / 1000} times a plot's starting price.`,
      ],
      show: tile === undefined || tile === null ? { view: "land" } : { card: tile, button: null },
    };
  },
};

/** The cheapest bare plot for sale (`isBare`), with the tile Show me brings into view; null for none. */
function bareForSale(): { readonly name: string; readonly tile: number } | null {
  const w = S.world;
  const bare = new Set(w.land.plots.filter((p) => isBare(w.land, p.plot)).map((p) => p.name));
  const sale = landForSale(w).filter((p) => bare.has(p.name));
  return sale.reduce<(typeof sale)[number] | null>((a, p) => (a === null || p.price < a.price ? p : a), null);
}

const bare: Ask = {
  id: "bare",
  ask: "know why some land is cheaper?",
  has: () => bareForSale() !== null,
  about: (o) => {
    const p = o.picked < 0 ? undefined : S.world.land.plots[S.world.land.plot[o.picked] ?? -1];
    return p !== undefined && isBare(S.world.land, p.plot) && !S.world.plots.includes(p.plot);
  },
  opens: () => 0,
  answer: () => {
    const tile = bareForSale()?.tile;
    return {
      lines: [
        "Bare land has nothing in the ground and no stream. It is only room to build.",
        "So it costs half, and makes the rest of your land dearer by half as much.",
        "Redwoods do not count: a plot with only redwoods is still bare.",
      ],
      show: tile === undefined ? { view: "land" } : { card: tile, button: null },
    };
  },
};

const town: Ask = {
  id: "town",
  ask: "get back to town?",
  has: () => true,
  about: () => false,
  opens: () => 0,
  answer: () => ({
    lines: [
      "Press Back to town at the top right.",
      `Your yard keeps working for ${whole((S.world.open.away * TICK_MS) / 3_600_000)} hours while you are away.`,
    ],
    show: { part: "#corner .way-out" },
  }),
};

const tell: Ask = {
  id: "tell",
  ask: "tell you what broke?",
  has: () => true,
  about: () => false,
  opens: () => 0,
  answer: () => ({
    lines: ["Open Settings and pick Tell us, or press Show me.", "We read every one."],
    show: { tell: true },
  }),
};

/** Every question, in the order they are listed when nothing else orders them. */
export const ASKS: readonly Ask[] = [
  carts,
  send,
  wants,
  fillTown,
  full,
  builds,
  outpost,
  loads,
  coal,
  feed,
  land,
  ground,
  dearer,
  bare,
  joining,
  speed,
  faster,
  arm,
  shares,
  factories,
  clearings,
  tierUp,
  more,
  filled,
  stopped,
  coins,
  getHome,
  moveHome,
  undo,
  town,
  tell,
];

/** How many questions show at once; "More" shows the rest. */
export const SHOWN = 6;

/** The questions the yard has: those about what is open first, then by how recently the yard got what they are about, then in their order. */
export function asked(open: Open): Ask[] {
  return ASKS.map((a, n) => ({ a, n }))
    .filter(({ a }) => a.has())
    .map(({ a, n }) => ({ a, n, about: a.about(open) ? 1 : 0, opens: a.opens() }))
    .toSorted((p, q) => q.about - p.about || q.opens - p.opens || p.n - q.n)
    .map(({ a }) => a);
}
