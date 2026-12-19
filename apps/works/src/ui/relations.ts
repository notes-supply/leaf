/**
 * Follow the tables in either direction. A study names its recipe, the recipe names the study,
 * and an ingredient names every recipe it goes into. The names and pictures are always the
 * entries' own. A tier the player has not reached has a number, never a list of its contents.
 */

import {
  ALL_GOALS,
  ALL_ITEMS,
  ALL_KINDS,
  at,
  behind,
  BELT,
  BURNS,
  carries,
  CHARGED,
  deckAt,
  DEPOT,
  direction,
  DOES,
  feedingPieces,
  FOLIOS,
  forAt,
  gatheredAt,
  GATHERING,
  type Goal,
  GOALS,
  GROW_OF,
  hasRoomForOrder,
  holderOf,
  hopPickup,
  hopReach,
  HOUSE,
  isFolio,
  isItem,
  isKind,
  isNode,
  isRaw,
  type Item,
  ITEM_INFO,
  itemTier,
  JOINER,
  type Kind,
  kind,
  KIND_INFO,
  kindsMaking,
  KIT,
  type Land,
  litAt,
  loadHolds,
  LOADING,
  locked,
  MINUTE,
  MIX_OF,
  nextOf,
  NODES,
  NONE,
  type Open,
  otherMouth,
  pickupOf,
  pieceOf,
  REACTOR,
  RECIPE,
  type Recipe,
  RECIPES_N,
  ROCKET_OF,
  ROCKETS_N,
  ROD,
  sortedWay,
  SORTER,
  sortWay,
  STUDY,
  takes as takesFrom,
  TIERS,
  toward,
  type Unlock,
  unlockedBy,
  UNPACKER,
  wants as wantsItem,
  wayOut,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Mention, Row } from "@sequoia-leaf/kit/card.ts";
import { coinsText, tilesText, timeText } from "@sequoia-leaf/kit/say.ts";

import { researchListed } from "../figure/reach.ts";
import { feeds } from "../kinds/carrier.ts";
import { sortSide } from "../kinds/sorter.ts";
import { dirAt } from "../tiles.ts";
import { plural } from "./parts.ts";
import {
  itemNames,
  itemRef,
  machineMention,
  machineRef,
  nodeRef,
  plotMention,
  plotRef,
  recipeRef,
  tierRef,
  tileRef,
  unlockRef,
} from "./refs.ts";
import { neighbours } from "./stoppage.ts";

/** Reverse the very unlocks on the goal cards, including every plot in a group. */
const byLand = new WeakMap<Land, Map<string, Goal[]>>();
function sources(land: Land): Map<string, Goal[]> {
  const had = byLand.get(land);
  if (had) return had;
  const by = new Map<string, Goal[]>();
  const grades = new Map<Kind, Map<number, Goal>>();
  const add = (ref: string, g: Goal): void => {
    const grants = by.get(ref) ?? [];
    if (!grants.includes(g)) grants.push(g);
    by.set(ref, grants);
  };
  for (const g of ALL_GOALS) {
    const info = GOALS[g];
    if (info?.kind === "lesson" || info?.kind === "commission") add(tierRef(info.tier + 1), g);
    for (const u of unlockedBy(g, land)) {
      if (u.is === "land") for (const plot of u.plots) add(plotRef(plot), g);
      else if (u.is === "grade") {
        const of = grades.get(u.kind) ?? new Map<number, Goal>();
        of.set(u.grade, g);
        grades.set(u.kind, of);
      } else add(unlockRef(u), g);
    }
  }
  // A grant can skip a grade. Assembler III also opens Assembler II.
  for (const [k, of] of grades) {
    let next: Goal | undefined;
    for (let grade = Math.max(...of.keys()); grade >= 2; grade--) {
      next = of.get(grade) ?? next;
      if (next !== undefined) add(machineRef(k, grade), next);
    }
  }
  byLand.set(land, by);
  return by;
}

export const listedGoal = (open: Open, g: Goal): boolean =>
  (GOALS[g]?.tier ?? Infinity) <= open.tier && (isNode(g) || researchListed(g));

function goals(label: string, open: Open, all: readonly Goal[]): Row[] {
  const things = all
    .filter((g) => listedGoal(open, g))
    .map((g) =>
      open.done[g] === 1 ? { ref: nodeRef(g), lit: true, note: isNode(g) ? "Done" : "Known" } : { ref: nodeRef(g) },
    );
  return things.length ? [{ label, things }] : [];
}

/** A recipe can come with its machine or have a study of its own. */
export function openedBy(land: Land, open: Open, ref: string, maker?: Kind): Row[] {
  const by = sources(land);
  const own = by.get(ref) ?? [];
  const machines = maker === undefined ? [] : (by.get(machineRef(maker)) ?? []);
  const all = [...new Set([...own, ...machines])].filter((g) => isNode(g) || researchListed(g));
  const later = all.find((g) => !listedGoal(open, g));
  if (later !== undefined) return [{ label: "Opens in", things: [{ ref: tierRef(GOALS[later]?.tier ?? 0) }] }];
  const missing = all.filter((g) => open.done[g] !== 1);
  if (!missing.length) return goals("Unlocked by", open, all);
  return goals(missing.some(isNode) ? "Needs" : "Research needed", open, missing);
}

export function tierRows(land: Land, open: Open, tier: number): Row[] {
  if (tier > open.tier + 1) return [];
  const from = openedBy(land, open, tierRef(tier));
  if (tier > open.tier) return from;
  const here = ALL_GOALS.filter((g) => GOALS[g]?.tier === tier);
  return [
    ...from,
    ...goals(
      "Commission",
      open,
      here.filter((g) => GOALS[g]?.kind === "commission"),
    ),
    ...goals(
      "Research",
      open,
      here.filter((g) => !isNode(g)),
    ),
    ...goals(
      tier === 0 ? "Lessons" : "Projects",
      open,
      here.filter((g) => isNode(g) && GOALS[g]?.kind !== "commission"),
    ),
  ];
}

export function goalRows(open: Open, goal: Goal): Row[] {
  const needs = GOALS[goal]?.needs ?? [];
  return [
    // The goal's live list already shows unmet needs and their progress.
    ...(needs.every((g) => open.done[g] === 1) ? goals("Needs", open, needs) : []),
    ...goals(
      "Leads to",
      open,
      ALL_GOALS.filter((g) => GOALS[g]?.needs.includes(goal)),
    ),
  ];
}

/** Machines that take a thing without a recipe, such as a boiler burning coal. */
function takes(k: Kind, n: Item): boolean {
  return (
    BURNS[k]?.fuels.some((f) => f.fuel === n) === true ||
    MIX_OF[k]?.from === n ||
    GROW_OF[k]?.takes.includes(n) === true ||
    (k === REACTOR && n === ROD) ||
    (k === STUDY && isFolio(n)) ||
    (k === CHARGED.by && CHARGED.takes.includes(n))
  );
}

function usesOf(land: Land, open: Open, n: Item) {
  const by = sources(land);
  const uses = RECIPES_N.filter((r) => r.from.includes(n) && itemTier(r.out) <= open.tier);
  const pieces = ALL_KINDS.filter(
    (k) => takes(k, n) && (by.get(machineRef(k)) ?? []).every((g) => listedGoal(open, g)),
  );
  const launches = ROCKETS_N.filter(
    (r) =>
      (CHARGED.bars.includes(n) || r.parts.some((p) => p.item === n)) &&
      (r.withPad ? itemTier(r.counts) <= open.tier : by.get(`perk:rocket.${r.n}`)?.some((g) => listedGoal(open, g))),
  );
  return { uses, pieces, launches };
}

export interface Purpose {
  readonly what: string;
  readonly next: string;
  readonly mentions: readonly Mention[];
}

function makeAt(r: Recipe, mentions: Mention[]): string {
  const piece = machineMention(r.by);
  const product = { ref: itemRef(r.out), name: ITEM_INFO[r.out]?.many ?? "" };
  mentions.push(product, piece);
  return `Make ${product.name} at the ${piece.name}.`;
}

/** Choose the same use for a plot as for a gatherer standing on its deposit. */
function nextUse(land: Land, open: Open, n: Item): Recipe | Kind {
  const { uses, pieces } = usesOf(land, open, n);
  return (
    uses.find((r) => locked(open, { make: r.out }) === null) ??
    pieces.find((k) => locked(open, { build: k }) === null) ??
    DEPOT
  );
}

/** One way to use this deposit now. The good's own card lists the other ways. */
function takeTo(land: Land, open: Open, n: Item, mentions: Mention[]): string {
  const use = nextUse(land, open, n);
  if (typeof use !== "number") return makeAt(use, mentions);
  const piece = machineMention(use);
  mentions.push(piece);
  return `Send to the ${piece.name}.`;
}

/** Connect each deposit to one use. Name the receiver once even when
 * several deposits can feed it. The ground row keeps the tile counts. */
export function plotPurpose({ land, open, site }: Yard, ground: readonly (readonly [Item, number])[]): Purpose | null {
  if (site !== null || !ground.length) return null;
  const by = new Map<Kind, string[]>();
  for (const [n] of ground) {
    const use = nextUse(land, open, n);
    const k = typeof use === "number" ? use : use.by;
    const goods = by.get(k) ?? [];
    goods.push(ITEM_INFO[n]?.many ?? "");
    by.set(k, goods);
  }
  const many = plural(machineMention(GATHERING).name);
  const source = { ref: machineRef(GATHERING), name: many.charAt(0).toUpperCase() + many.slice(1) };
  const mentions: Mention[] = [source, ...ground.flatMap(([n]) => itemNames(n))];
  const routes = [...by].map(([k, goods]) => {
    const place = machineMention(k);
    mentions.push(place);
    return `${list.format(goods)} to the ${place.name}`;
  });
  return { what: `${source.name} feed ${list.format(routes)}.`, next: "", mentions };
}

/** A placed gatherer is about this tile. The catalogue still shows every deposit. */
export function gatheringAt({ land, open, site }: Yard, i: number): (Purpose & { readonly item: Item }) | null {
  const item = gatheredAt(land, i);
  if (!isItem(item)) return null;
  const good = { ref: itemRef(item), name: ITEM_INFO[item]?.many ?? "" };
  const mentions: Mention[] = [good];
  const plot = land.plots[land.plot[i] ?? NONE];
  const deck = deckAt(site);
  const source = plot && (deck ? { ref: plotRef(plot.plot), name: deck.source.toLowerCase() } : plotMention(plot));
  if (source) mentions.push(source);
  const what = `${DOES[GATHERING]?.[0]} ${good.name}${source ? " from " + source.name : ""}.`;
  if (deck || loadHolds(item)) {
    const piece = machineMention(deck ? LOADING : UNPACKER);
    mentions.push(piece);
    const next = deck ? `Send home by ${piece.name}.` : `Open the loads with an ${piece.name}.`;
    return { item, what, next, mentions };
  }
  return { item, what, next: takeTo(land, open, item, mentions), mentions };
}

/** Name the actual receiving piece only when it takes this outlet and this good.
 * A full line still connects. A turned belt or a machine set to another recipe may not. */
export function outletTile(w: Yard, i: number, out?: Item): number | null {
  const ahead = nextOf(w, i);
  // A wide machine hands off from the edge of its footprint, not its middle.
  const port = KIT.outsOf(w, i).find((_, p) => KIT.portTo(w, i, p) === ahead);
  const from = port ? i + port.dx + port.dy * w.land.w : i;
  const to = out === undefined ? ahead : KIT.receiver(w, from, ahead, out);
  if ((to === ahead && !takesFrom(w, to, from)) || (out !== undefined && !wantsItem(w, to, out))) return null;
  return pieceOf(w, to);
}

export function outletOf(w: Yard, i: number, out?: Item): Mention | null {
  const tile = outletTile(w, i, out);
  return tile === null ? null : placed(w, tile);
}

/** A piece on the named square opens at its own tile, even at a multi-tile edge. */
export function placed(w: Yard, i: number): Mention | null {
  const base = pieceOf(w, i);
  const kind = w.kind[base] ?? NONE;
  return isKind(kind) ? { name: machineMention(kind).name, ref: tileRef(base) } : null;
}

/** Trace just the receiving edges and Arms that can deliver a good this piece accepts. */
export function inletsAt(w: Yard, i: number): Mention[] {
  const goods = ALL_ITEMS.filter((n) => wantsItem(w, i, n));
  return neighbours(w, i, feedingPieces(w, i, goods));
}

/** The folios still wanted come from the research at the head of the line.
 * Keep the same suppliers in place when the last folio runs out. */
export function studyAt(w: Yard, i: number, g: Goal | null, goods: boolean, suppliers?: readonly number[]): Purpose {
  const research = g === null ? null : GOALS[g];
  const folios =
    !goods && research && g !== null ? FOLIOS.filter((n) => (research.want[n] ?? 0) > (w.got[g]?.[n] ?? 0)) : [];
  const input = goods
    ? "goods"
    : folios.length
      ? list.format(folios.map((n) => ITEM_INFO[n]?.many ?? ""))
      : DOES[STUDY]?.[1];
  const feeds = folios.length ? neighbours(w, i, suppliers ?? feedingPieces(w, i, folios)) : inletsAt(w, i);
  const from = feeds.length ? " from " + list.format(feeds.map(({ name }) => "the " + name)) : "";
  const subject = research?.title ?? "new machines and upgrades";
  const mentions = [...folios.flatMap(itemNames), ...feeds];
  if (g !== null) mentions.push({ ref: nodeRef(g), name: subject });
  return { what: `${DOES[STUDY]?.[0]} ${subject} with ${input}${from}.`, next: "", mentions };
}

/** The house accepts only what the current clearing still wants. The goods and
 * the power figure already have their own rows. An orbital deck has an airlock. */
export function houseAt(w: Yard, i: number, status: string) {
  const purpose = piecePurpose(HOUSE);
  const c = w.clearing;
  const plot = c && w.land.plots[c.plot];
  const still = c?.want.some((n, k) => n > (c.filled[k] ?? 0));
  // Even between clearings a line can already be pointing into the house.
  const feeds = still ? inletsAt(w, i) : neighbours(w, i, feedingPieces(w, i, ALL_ITEMS));
  const names = list.format(feeds.map(({ name }) => "the " + name));
  const connection = names ? ` Connected to ${names}.` : "";
  const line = !plot
    ? sentence(status) + connection
    : still
      ? `Takes deliveries for ${plot.name}${names ? " from " + names : ""}.`
      : `Has everything for ${plot.name}.${connection}`;
  return { purpose, inlets: plot ? [plotMention(plot), ...feeds] : feeds, line };
}

export function cartStopAt(w: Yard, i: number, what: string) {
  const depot = w.inside ? machineMention(DEPOT) : (placed(w, at(w, ...w.land.depot)) ?? machineMention(DEPOT));
  const inlets = inletsAt(w, i);
  return {
    purpose: { what, next: "", mentions: [depot] },
    inlets,
    line: inlets.length ? `Fed by ${list.format(inlets.map((m) => "the " + m.name))}.` : "No line feeds it.",
  };
}

/** A Crate or Joiner takes any good. An Arm can drop over a crossing.
 * The blocked load already names the outlet, even when it refuses the item. */
export function throughAt(w: Yard, i: number, k: Kind, blocked: boolean): Purpose {
  const crop = GROW_OF[k];
  const feeds = feedingPieces(w, i, crop?.takes ?? ALL_ITEMS);
  // A Tunnel joins its two mouths underground, independently of any crossing.
  const span = w.span[i] ?? 0;
  if (span < 0) feeds.unshift(otherMouth(w, i));
  let target: number | null = null;
  if (!blocked) {
    if (crop) target = outletTile(w, i, crop.gives);
    else if (span > 0) target = otherMouth(w, i);
    else {
      const out = KIT.receiver(w, i, nextOf(w, i), NONE);
      if (takesFrom(w, out, i)) target = pieceOf(w, out);
    }
  }
  const mentions = neighbours(w, i, target === null ? feeds : [...feeds, target]);
  const from = list.format(mentions.slice(0, feeds.length).map((m) => `the ${m.name}`));
  const to = mentions[feeds.length];
  const next = from
    ? `From ${from}${to ? ` to the ${to.name}` : ""}.`
    : to
      ? `Outlet to the ${to.name}.`
      : blocked
        ? ""
        : `Faces ${direction(dirAt(w, i))}.`;
  const purpose = piecePurpose(k);
  // A placed span can exceed the initial range after research.
  const what = span ? purpose.what.replace(/\d+ to \d+ tiles/, tilesText(Math.abs(span))) : purpose.what;
  return { what, next, mentions: [...mentions, ...purpose.mentions] };
}

/** The pickup and drop are the two squares the member chose. Name those
 * places even if a piece on one of them cannot pass the current load. */
export function armAt(w: Yard, i: number): Purpose {
  const pickup = placed(w, pickupOf(w, i));
  const drop = placed(w, nextOf(w, i));
  const dir = w.dir[i] ?? 0;
  const mentions: Mention[] = [];
  const end = (piece: Mention | null, side: number, tiles: number) => {
    const way = direction(side);
    if (!piece) return `${tilesText(tiles)} ${way}`;
    const name = pickup?.name === drop?.name ? `${way} ${piece.name}` : piece.name;
    mentions.push({ name, ref: piece.ref });
    return `at the ${name}`;
  };
  return {
    what: `Picks up ${end(pickup, dir + 2, hopPickup(w, i))}.`,
    next: `Drops ${end(drop, dir, hopReach(w, i) + 1)}.`,
    mentions,
  };
}

/** The same exit as a load takes. The other goods use the other exit.
 * Qualify the names by direction since all three pieces can be belts. */
export function sorterAt(w: Yard, i: number, set: Item | null): Purpose {
  const straight = dirAt(w, i);
  const branch = sortSide(w, i);
  const mentions: Mention[] = [];
  const nameAt = (tile: number, side: number) => {
    const piece = placed(w, tile);
    if (!piece) return null;
    const name = `${direction(side)} ${piece.name}`;
    mentions.push({ name, ref: piece.ref });
    return `the ${name}`;
  };
  const out = (way: number, item?: Item) => {
    const side = way === 0 ? straight : branch;
    const tile = wayOut(w, i, way);
    const name =
      tile >= 0 && takesFrom(w, tile, i) && (item === undefined || wantsItem(w, tile, item))
        ? nameAt(tile, side)
        : null;
    return name ? `to ${name}` : direction(side);
  };
  const from = behind(w, i);
  const source = nameAt(from, straight + 2);
  const feed = source ? ` ${feeds(w, from, i) ? "Fed by" : "No feed from"} ${source}.` : "";
  if (set === null) return { what: piecePurpose(SORTER).what, next: `Everything goes ${out(0)}.${feed}`, mentions };
  const way = sortedWay(w, i, set);
  mentions.push(...itemNames(set));
  return {
    what: `Sends ${ITEM_INFO[set]?.many} ${out(way, set)}.`,
    next: `Others go ${out(way === 0 ? sortWay(w, i) : 0)}.${feed}`,
    mentions,
  };
}

// Clear this line already finds the connected carriers once per yard revision.
// On an ordinary run of belts there is only one way out. After a join there
// may be several ways in, so don't credit a single piece with feeding them all.
interface BeltRoute {
  readonly from: Mention | null;
  readonly to: Mention | null;
}
const routes = new WeakMap<readonly number[], BeltRoute | null>();

function beltRoute(w: Yard, line: readonly number[]): BeltRoute | null {
  if (line.some((t) => w.kind[t] !== BELT)) return null;
  let from: Mention | null = null;
  let to: Mention | null = null;
  let joined = false;
  for (const t of line) {
    if (w.kind[nextOf(w, t)] !== BELT) to = outletOf(w, t);
    if (joined) continue;
    let inputs = 0;
    for (let side = 0; side < 4; side++) {
      const source = toward(w.land, t, side);
      if (!feeds(w, source, t) || KIT.receiver(w, source, t, NONE) !== t) continue;
      if (++inputs > 1) {
        joined = true;
        from = null;
        break;
      }
      if (w.kind[source] !== BELT) from = placed(w, source);
    }
  }
  return { from, to };
}

/** Splitters and Arms can send different goods different ways. Show the belt's own direction when there is no single route. */
export function beltAt(w: Yard, i: number, line: readonly number[], held = false): Purpose {
  if (!routes.has(line)) routes.set(line, beltRoute(w, line));
  const { from, to } = routes.get(line) ?? {};
  const what = sentence(KIND_INFO[BELT]?.what ?? "");
  // The held load's own line names the receiver. Don't say it feeds a depot refusing slag.
  if (!held && to) {
    if (from && from.name !== to.name)
      return { what, next: `From the ${from.name} to the ${to.name}.`, mentions: [from, to] };
    return { what, next: `Feeds the ${to.name}.`, mentions: [to] };
  }
  if (from) return { what, next: `From the ${from.name}.`, mentions: [from] };
  return { what, next: held ? "" : `Faces ${direction(w.dir[i] ?? 0)}.`, mentions: [] };
}

const namesOf = (goods: readonly Item[]) => list.format(goods.map((n) => ITEM_INFO[n]?.many ?? ""));

/** The recipe describes this machine even when its finished work cannot leave. */
export function makingAt(k: Kind, out?: Item): Purpose {
  const recipe = out === undefined ? null : RECIPE[out];
  if (!recipe?.from.length) return piecePurpose(k);
  const made = isItem(recipe.also) ? [recipe.out, recipe.also] : [recipe.out];
  return {
    what: `Turns ${namesOf(recipe.from)} into ${namesOf(made)}.`,
    next: "",
    mentions: [...recipe.from, ...made].flatMap(itemNames),
  };
}

/** A machine with one outlet names the piece it feeds, even between batches. */
export function recipeAt(w: Yard, i: number, k: Kind, out?: Item, waiting = false): Purpose {
  const made = makingAt(k, out);
  const to = outletOf(w, i, out);
  if (!to && waiting) return made;
  const next = to ? `Feeds ${/^[aeiou]/.test(to.name) ? "an" : "a"} ${to.name}.` : `Faces ${direction(w.dir[i] ?? 0)}.`;
  return { ...made, next, mentions: to ? [to, ...made.mentions] : made.mentions };
}

const list = new Intl.ListFormat("en-GB");
const sentence = (s: string) => s.split(/(?<=\.)\s/)[0] ?? s;

/** The words in forAt come from these three tables, including the first tier to use a deposit. */
const goodNames = ALL_ITEMS.flatMap(itemNames);
const names = [
  ...goodNames,
  ...ALL_KINDS.map(machineMention),
  ...TIERS.map((_, tier) => ({ name: `tier ${tier}`, ref: tierRef(tier) })),
];

/** What this kind does, independently of what a particular piece is doing now.
 * The names never change with a load, so find their links just once per kind. */
const purposes = new Map<Kind, Purpose>();
export function piecePurpose(k: Kind): Purpose {
  const known = purposes.get(k);
  if (known) return known;
  // The Joiner's second sentence explains when to use one in place of a belt.
  const description = KIND_INFO[k]?.what ?? "";
  let what = k === JOINER ? description : sentence(description);
  const crop = GROW_OF[k];
  if (crop) {
    // The seed is also the product. Give the return share once, even while the bed is full.
    const seed = ITEM_INFO[crop.gives]?.many;
    what = what.replace(`from ${seed} and `, "with ");
    what += ` Send ${crop.extraEvery} of every ${crop.extraEvery + 1} back.`;
  }
  const self = machineRef(k);
  const purpose = { what, next: "", mentions: names.filter((m) => m.ref !== self && what.includes(m.name)) };
  purposes.set(k, purpose);
  return purpose;
}

function useWords(n: Item, text: string): Purpose {
  const what = sentence(text);
  const mentions = names.filter((m) => m.ref !== itemRef(n) && text.includes(m.name));
  return { what, next: text.slice(what.length).trim(), mentions };
}

/** A good with no other use yet can lead with the actual buyer where there is one. */
export interface ItemPurpose extends Purpose {
  readonly sale?: true;
}

/** The same next use leads the goods card and the closest study view.
 * A launch and a machine that takes a good without a recipe do not appear in forAt. */
function productUse(land: Land, open: Open, n: Item): ItemPurpose {
  const { uses, pieces, launches } = usesOf(land, open, n);
  const many = ITEM_INFO[n]?.many ?? "";
  const by = launches.length ? kind("launchpad") : pieces[0];
  if (by !== undefined) {
    const piece = machineMention(by);
    const fuel = BURNS[by]?.fuels.find((f) => f.fuel === n);
    const what = fuel
      ? `Burns for ${timeText((60 * fuel.ticks) / MINUTE)} in the ${piece.name}.`
      : launches.length
        ? `Use at the ${piece.name}.`
        : `The ${piece.name} takes ${many}.`;
    return { what, next: "", mentions: [piece] };
  }
  if (uses.length) return useWords(n, sentence(forAt(n, open.tier)));
  const depot = machineMention(DEPOT);
  if (ROCKET_OF[n])
    return { what: `Launching it counts as a delivery to the ${depot.name}.`, next: "", mentions: [depot] };
  const wants = ALL_GOALS.find(
    (g) => GOALS[g]?.kind === "commission" && listedGoal(open, g) && open.done[g] !== 1 && (GOALS[g]?.want[n] ?? 0) > 0,
  );
  if (wants !== undefined) {
    const name = GOALS[wants]?.title ?? "";
    return { what: `Used in “${name}”.`, next: "", mentions: [{ name, ref: nodeRef(wants) }] };
  }
  const tier = itemTier(n);
  if (ITEM_INFO[n]?.unsold && tier > open.tier && tier < TIERS.length) return useWords(n, `Save it for tier ${tier}.`);
  return { what: `Sell ${many} at the ${depot.name}.`, next: "", mentions: [depot], sale: true };
}

export function itemPurpose(land: Land, open: Open, n: Item): ItemPurpose {
  const product = ITEM_INFO[n]?.equipment;
  if (product) {
    const machine = RECIPE[n]?.by;
    const bench = machine === undefined ? undefined : machineMention(machine);
    const depot = machineMention(DEPOT);
    return {
      what: "Choose one on a " + (bench?.name ?? "machine") + " and send it to the " + depot.name + ".",
      next: product.detail + ("vehicle" in product ? "" : " Wear it from Equipment."),
      mentions: bench ? [bench, depot] : [depot],
    };
  }
  const load = loadHolds(n);
  if (load) {
    const piece = machineMention(UNPACKER);
    const good = ITEM_INFO[load.thing]?.many ?? "";
    return useWords(n, `Use an ${piece.name} to get ${good}. ${forAt(load.thing, open.tier)}`);
  }
  if (!isRaw(n)) return productUse(land, open, n);
  const text = forAt(n, open.tier);
  const { uses, pieces } = usesOf(land, open, n);
  // Give the machine as well when the whole use fits in one recipe the member can make now.
  const only = uses.length === 1 ? uses[0] : null;
  if (text === sentence(text) && !pieces.length && only && locked(open, { make: only.out }) === null) {
    const mentions: Mention[] = [];
    return { what: makeAt(only, mentions), next: "", mentions };
  }
  return useWords(n, text);
}

const opensTier = (tier: number) => `Opens tier ${tier + 1}.`;

/** The depot gives first claim to the commission in hand. A rocket counts at launch.
 * The speaker can name other goods too. Only name the piece that actually delivers:
 * "still on a shelf" has nothing to do with a Still. */
export function commissionPurpose(g: Goal, inHand: boolean) {
  const info = GOALS[g];
  const node = NODES[g];
  if (info?.kind !== "commission" || !node) return null;
  const tier = `Tier ${info.tier}`;
  const from = `${tier} commission · ${node.from}`;
  const what = opensTier(info.tier);
  const flight = ROCKETS_N.find((r) => (info.want[r.counts] ?? 0) > 0);
  const place = machineMention(flight ? kind("launchpad") : DEPOT);
  const next = flight
    ? `Launch a ${flight.name.toLowerCase()} from the ${place.name}.`
    : inHand
      ? `The ${place.name} fills this first.`
      : `Take it in hand, then deliver to the ${place.name}.`;
  const words = `${next} ${node.say} ${node.gift?.line ?? ""}`;
  const mentions = [
    { name: tier, ref: tierRef(info.tier) },
    { name: tier.toLowerCase(), ref: tierRef(info.tier) },
    { name: `tier ${info.tier + 1}`, ref: tierRef(info.tier + 1) },
    place,
    ...goodNames.filter((m) => words.includes(m.name)),
  ];
  return { from, what, next, mentions };
}

/** The same uses as the goods card, without naming anything in a later tier. */
export function studyPurpose(land: Land, open: Open, g: Goal, rewards: readonly Unlock[]): string {
  const info = GOALS[g];
  if (!info) return "";
  if (info.kind === "commission") return opensTier(info.tier);
  const [first, more] = rewards;
  if (first?.is === "recipe")
    return ITEM_INFO[first.item]?.equipment?.detail ?? productUse(land, open, first.item).what;
  if (first?.is === "grade" && more && !carries(first.kind))
    return (
      "Speeds up " +
      list.format(rewards.map((r) => (r.is === "grade" ? plural(KIND_INFO[r.kind]?.name ?? r.name) : r.name))) +
      "."
    );
  if (first) return sentence(first.says);
  const next = ALL_GOALS.find((other) => listedGoal(open, other) && GOALS[other]?.needs.includes(g));
  if (next !== undefined) return `Leads to ${GOALS[next]?.title}.`;
  return info.pay ? `Pays ${coinsText(info.pay)}.` : "";
}

export function itemRows(land: Land, open: Open, n: Item, shown: readonly Mention[] = []): Row[] {
  const { uses, pieces, launches } = usesOf(land, open, n);
  const other = pieces.filter((k) => !shown.some((m) => m.ref === machineRef(k)));
  const recipe = RECIPE[n];
  const beside = RECIPES_N.filter((r) => r.also === n && itemTier(r.out) <= open.tier);
  return [
    ...(recipe ? openedBy(land, open, recipeRef(n), recipe.by) : []),
    ...(beside.length ? [{ label: "Made alongside", things: beside.map((r) => ({ ref: recipeRef(r.out) })) }] : []),
    ...(uses.length
      ? [
          {
            label: "Used in recipes",
            things: uses.map((r) => ({ ref: recipeRef(r.out), note: `Takes ${r.need[r.from.indexOf(n)] ?? 1}` })),
          },
        ]
      : []),
    ...(other.length ? [{ label: "Used by", things: other.map((k) => ({ ref: machineRef(k) })) }] : []),
    ...(launches.length
      ? [
          {
            label: "For launches",
            things: launches.map((r) => ({ ref: r.withPad ? itemRef(r.counts) : `perk:rocket.${r.n}` })),
          },
        ]
      : []),
  ];
}

export function makerTile(y: Yard, product: Item): number {
  const recipe = RECIPE[product];
  if (!recipe) return -1;
  let first = -1,
    best = -1,
    connections = -1,
    parts = -1;
  for (const k of kindsMaking(product)) {
    for (let i = y.kind.indexOf(k); i >= 0; i = y.kind.indexOf(k, i + 1)) {
      if (pieceOf(y, i) !== i) continue;
      if (first < 0) first = i;
      const row = holderOf(y, i);
      if (y.set[i] === product || (row >= 0 && (y.holders.out[row] === product || y.holders.making[row] === product)))
        return i;
      if (row < 0 || y.set[i] !== NONE || y.holders.making[row] !== NONE || !hasRoomForOrder(y, i, product)) continue;
      const connected = Number(litAt(y, i)) + Number(outletTile(y, i, product) !== null);
      if (connected < connections) continue;
      let ready = 0;
      if (y.holders.count[row]) {
        for (const [index, n] of recipe.from.entries())
          ready += Math.min(KIT.held(y.holders, row, n), recipe.need[index] ?? 0);
      }
      if (connected > connections || ready > parts) {
        best = i;
        parts = ready;
        connections = connected;
      }
    }
  }
  return best >= 0 ? best : first;
}
