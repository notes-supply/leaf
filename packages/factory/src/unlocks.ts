/**
 * What an unlock is, for a screen to show: the one place an `Unlocks` (what a node or a piece of
 * research gives, `content/nodes.ts`) is read into the list of things it unlocks, each of one of a
 * few kinds, with its name and the one plain sentence that says what it is, made from its own
 * numbers and the tables'. A screen gives each a picture and a card, and reads no field of an
 * `Unlocks` itself. Nothing in the rules reads this: what a yard may do is `openOf` and `locked`.
 */
import { coinsText, num, perMinute, powerText } from "@sequoia-leaf/core";

import { BURNS } from "./burns.ts";
import { CLOCK_LEAST, CLOCK_MOST, drawAt, SLOT_POINTS } from "./clocks.ts";
import { REACH } from "./content/machines.ts";
import { ANYWHERE, START, type Tool, type Unlocks } from "./content/nodes.ts";
import { FELL_FLAT, FELLING, RISE } from "./content/plots.ts";
import { LAUNCH_KINDS, ROCKETS } from "./content/rockets.ts";
import { TIERS } from "./content/tiers.ts";
import { TRACKS } from "./content/tracks.ts";
import {
  basePrice,
  fullPlotPrice,
  HOME_ROOM,
  type Land,
  type Plotted,
  raisesBy,
  RISE_TOP,
  risen,
  rises,
  roomLeft,
  roomPlot,
  roomPrice,
} from "./land.ts";
import { type Rocket, ROCKETS_N } from "./launch.ts";
import { carried, makes } from "./planner.ts";
import {
  ALL_KINDS,
  DOES,
  drawnAt,
  type Goal,
  goal,
  GOALS,
  type Item,
  item,
  ITEM_INFO,
  itemName,
  itemNamed,
  type Kind,
  kind,
  KIND_INFO,
  kindName,
  kindNamed,
  MIXES_N,
  NONE,
  OWNS,
  PACE,
  PER_TILE,
  type Plot,
  POWER,
  price,
  RECIPE,
  RECIPES_N,
} from "./tables.ts";
import { carries } from "./wire.ts";

/** A grade as it is written: I to IX. */
export const numeral = (grade: number): string =>
  ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"][grade] ?? String(grade);

/** The numbers an unlock may raise, by what each is of. */
export type Numbered = "stops" | "crate" | "reach" | "depot" | "span" | "away" | "hooks" | "range";

/** What every unlock has: what it is called, and the sentence that says what it is. */
interface Said {
  readonly name: string;
  readonly says: string;
}

/**
 * One thing unlocked. `amount` is the number as it is shown beside its picture ("128", "6 tiles"),
 * for an unlock that is a number, and for a kind that comes with a number of its own (the first cart
 * stop: "1"); `was` is what the number was before it, 0 where there was none.
 */
export type Unlock = Said &
  (
    | { readonly is: "kind"; readonly kind: Kind; readonly amount?: string }
    | { readonly is: "grade"; readonly kind: Kind; readonly grade: number }
    | { readonly is: "recipe"; readonly item: Item }
    | { readonly is: "plot"; readonly plot: Plot; readonly price: number }
    | {
        /**
         * Plots that rise in price (`RISE`), put up for sale together: `first` is the cheapest, and
         * `price` what it costs a yard that owns none of them (`atBase`), or null where the plots a
         * yard owns by then have raised it, and only each plot's sign says what it costs.
         */
        readonly is: "land";
        readonly plots: readonly Plot[];
        readonly first: Plot;
        readonly price: number | null;
      }
    | { readonly is: "tool"; readonly tool: Tool }
    | {
        readonly is: "blueprints";
        readonly count: number;
        readonly pieces: number;
        readonly was: { readonly count: number; readonly pieces: number };
        readonly amount: string;
      }
    | {
        readonly is: "number";
        readonly of: Numbered;
        readonly to: number;
        readonly was: number;
        readonly amount: string;
      }
    | { readonly is: "board"; readonly hooks: number }
    | { readonly is: "first" }
    | { readonly is: "ins" }
    | { readonly is: "joining" }
    | { readonly is: "felling" }
    | { readonly is: "mouths" }
    | { readonly is: "autohand" }
    /** A piece's clock below 100%, and above it (`clocks.ts`): the range as shown. */
    | { readonly is: "underclock"; readonly amount: string }
    | { readonly is: "overclock"; readonly amount: string }
    /** Overclock slots added to each of the player's yards: they add up, unlike a number (`Open.slots`). */
    | { readonly is: "slots"; readonly slots: number; readonly amount: string }
    /** A rocket a launch pad may be set to, by its place in `ROCKETS_N`. */
    | { readonly is: "rocket"; readonly rocket: number }
    | { readonly is: "tracks" }
  );

/** How land that rises in price rises, where it is put up for sale. */
export const RISE_LINE = `Every ${num(RISE.worth)} Coins of land you buy, at its starting price, makes the rest ${RISE.percent}% dearer, up to ${RISE_TOP / 1000} times its starting price.`;

/** What buying a plot that rises does to the land the yard has yet to buy (`raisesBy`), on its card. */
export function riseLine(y: { readonly land: Land; readonly plots: readonly Plot[] }, id: Plot): string {
  const by = raisesBy(y, id);
  if (by === 0) return `Your land is at ${RISE_TOP / 1000} times its starting price, the most it rises.`;
  return `Buying it makes the rest of your land ${by < 1 ? "less than 1" : num(Math.round(by))}% dearer.`;
}

/** A plot's sign already shows the net price. Explain both the saving and a partial last discount. */
export function landPriceLine(
  y: { readonly land: Land; readonly plots: readonly Plot[]; readonly site: number | null },
  p: Plotted,
): string | null {
  const left = roomPlot(p) ? roomLeft(y) : 0;
  if (left > 0) {
    const full = fullPlotPrice(y, p.plot);
    const rest = left - full;
    const saved = full - roomPrice(full, HOME_ROOM - left);
    return `You save ${coinsText(saved)} here. ${rest > 0 ? `After this, 90% off the next ${coinsText(rest)} of home plots from tier 3.` : "This plot uses the last of your discount."}`;
  }
  return rises(p) ? riseLine(y, p.plot) : null;
}

/** What a piece draws at half its pace, in per cent of its own, and at twice it, in times its own (`drawAt`). */
const HALF_DRAWS = (100 * drawAt(POWER, { n: 1, d: 2 })) / POWER;
const TWICE_DRAWS = drawAt(POWER, { n: 2, d: 1 }) / POWER;

const studyName = (id: string): string => GOALS[goal(id)]?.title ?? "";

/** What each unlock that is one thing or none lets the yard do. */
const FLAGS = [
  {
    is: "joining",
    name: "Join machines",
    says: "Place matching machines in a full rectangle. Press Join on any of them to share their storage and clock. Split puts them back.",
  },
  {
    is: "first",
    name: "First way",
    says: "A splitter can put one of its ways first: items go that way while it can take them, and only the rest go to its other ways.",
  },
  {
    is: "ins",
    name: studyName("waysin"),
    says: "Set any outlet on a splitter’s card to In. The splitter takes items from each input in turn and sends them through the other outlets.",
  },
  {
    is: "felling",
    name: "Felling",
    says: `Redwoods on your land can be felled. The first costs ${coinsText(FELLING.first)}, and each of the first ${num(FELLING.risesFor)} costs 50% more than the last, rounded down to a whole ${num(FELLING.round)}. Every one after costs ${coinsText(FELL_FLAT)}.`,
  },
  {
    is: "mouths",
    name: studyName("widemouths"),
    says: "A tunnel entrance takes items on three sides. Its card can open the fourth. At the exit, choose one of three sides for Out. The other two take items in turn with the tunnel. Open or shut any input on either card.",
  },
  {
    is: "autohand",
    name: "Automatic hand-over",
    says: "The switch in Orders can hand each filled side order over for you, while the Works is open.",
  },
  {
    is: "underclock",
    name: "Clock",
    amount: `${num(CLOCK_LEAST)}% to 100%`,
    says: `A machine, gatherer or burner can run slower, set on its card. At half its pace it draws ${num(HALF_DRAWS)}% of the power.`,
  },
  {
    is: "overclock",
    name: "Clock",
    amount: `up to ${num(CLOCK_MOST)}%`,
    says: `A machine, gatherer or burner can run faster, set on its card. At twice its pace it draws ${num(TWICE_DRAWS)} times the power.`,
  },
  {
    is: "tracks",
    name: "Endless research",
    says: `Each launch is counted. In Research, spend launches to raise ${TRACKS.length} tracks, a little each level, for good: each level costs one launch more than the last.`,
  },
] as const;

/** What each tool is called, and what it does. */
export const TOOL_INFO: Readonly<Record<Tool, Said>> = {
  paint: { name: "Paint", says: "Gives a belt's whole line a colour, to tell lines apart." },
  select: { name: "Select", says: "Marks out an area to move, copy, remove or save as a blueprint." },
  upgrade: {
    name: studyName("upgrading"),
    says: "Select raises every piece in a marked area to the highest grade the yard may build.",
  },
  whole: {
    name: studyName("wholeyard"),
    says: "Select can save the whole yard as a blueprint, of every piece in it, and put it back where it was.",
  },
};

/** Every `Unlocks` there is: what a new yard has, and what each goal gives. */
const ALL: readonly Unlocks[] = [START, ...GOALS.map((g) => g.unlocks)];
/** The largest number below `to` that anything in the tables gives of a kind: what it was before; 0 if nothing does. */
const before = (to: number, read: (u: Unlocks) => number | undefined): number =>
  Math.max(0, ...ALL.map((u) => read(u) ?? 0).filter((n) => n < to));

const s = (n: number): string => (n === 1 ? "" : "s");
const upFrom = (was: number, unit = ""): string => (was > 0 ? `, up from ${num(was)}${unit}` : "");
/** The same of power, said as every read-out of power says it (`powerText`). */
const upFromPower = (was: number): string => (was > 0 ? `, up from ${powerText(was)}` : "");
/** A list in words: "a, b and c". */
const listed = (parts: readonly string[]): string =>
  parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) ?? ""}` : (parts[0] ?? "");
const lower = (k: Kind): string => (KIND_INFO[k]?.name ?? "").toLowerCase();

/** How far a pylon's power reaches, in whole tiles, with its reach at so many hundredths of plain. */
const pylonTiles = (reach: number): number => Math.floor((REACH.pylon * reach) / 10_000);

/**
 * A recipe in a sentence: "A bench makes hampers from 2 planks and 1 pot." One part of which it takes
 * one is named without its count; a recipe of no parts is made "from power alone" (an air works'
 * oxygen); and a by-product is said after it (`Recipe.also`): "Each comes with 1 slag."
 */
export function recipeSays(out: Item): string {
  const r = RECIPE[out];
  if (!r) return "";
  const plain = r.from.length === 1 && r.need[0] === 1;
  const parts = r.from.map((p, k) => {
    const c = r.need[k] ?? 1;
    if (plain) return ITEM_INFO[p]?.many ?? "";
    return `${c} ${c === 1 ? (ITEM_INFO[p]?.name ?? "").toLowerCase() : (ITEM_INFO[p]?.many ?? "")}`;
  });
  const by = lower(r.by);
  const from = parts.length > 0 ? `from ${listed(parts)}` : "from power alone";
  const said = `${/^[aeiou]/.test(by) ? "An" : "A"} ${by} makes ${ITEM_INFO[out]?.many ?? ""} ${from}.`;
  const beside = ITEM_INFO[r.also]?.name.toLowerCase();
  return beside === undefined ? said : `${said} Each comes with 1 ${beside}.`;
}

/** The tier a kind of piece opens at: the start's 0, else the first goal's that unlocks it; none for one nothing opens. */
function kindTier(k: Kind): number | null {
  const name = kindName(k);
  if (START.kinds?.includes(name) === true) return 0;
  const tiers = GOALS.filter((g) => g.unlocks.kinds?.includes(name) === true).map((g) => g.tier);
  return tiers.length === 0 ? null : Math.min(...tiers);
}

/** What takes a thing, each from a tier: the burners that burn it, and the seconds a piece lasts; the things it goes into or breaks into. */
interface Uses {
  readonly burns: readonly { readonly tier: number; readonly by: Kind; readonly seconds: number }[];
  readonly into: readonly { readonly tier: number; readonly out: Item }[];
}
const USES = new Map<Item, Uses>();
function usesOf(n: Item): Uses {
  const had = USES.get(n);
  if (had !== undefined) return had;
  const burns = ALL_KINDS.flatMap((by) => {
    const fuel = BURNS[by]?.fuels.find((f) => f.fuel === n);
    if (!fuel) return [];
    const tier = kindTier(by);
    return tier === null ? [] : [{ tier, by, seconds: fuel.ticks / 10 }];
  });
  const into = RECIPES_N.flatMap((r) => {
    if (!r.from.includes(n)) return [];
    const by = kindTier(r.by);
    if (by === null) return [];
    const own = GOALS.filter((g) => g.unlocks.recipes?.includes(itemName(r.out)) === true).map((g) => g.tier);
    return [{ tier: Math.max(by, own.length === 0 ? 0 : Math.min(...own)), out: r.out }];
  });
  // What breaks it into several (a breaker's salvage, a still's tar): each thing it gives, from its piece's tier.
  for (const m of MIXES_N) {
    if (m.from !== n) continue;
    const tier = kindTier(m.by);
    if (tier !== null) for (const out of new Set(m.gives)) into.push({ tier, out });
  }
  const uses = { burns, into };
  USES.set(n, uses);
  return uses;
}

/** Things named in a list, the first few and how many more: "steel and annealed copper", "bricks, glass, pots and 3 more". */
function intoList(things: readonly Item[]): string {
  const names = [...new Set(things)].map((n) => ITEM_INFO[n]?.many ?? "");
  const shown = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
  return listed(shown);
}

/**
 * What a thing is for at a tier, in a sentence or two, from the rules alone: the burners that burn it there and how long
 * a piece lasts, what it goes into there, and the first tier past it where it goes into more; or that nothing takes it but
 * the depot. A gate's, a seam's and a load's card say it, so nobody carts a thing home to find out (13-12, the lead).
 */
export function forAt(n: Item, tier: number): string {
  const { burns, into } = usesOf(n);
  const name = (ITEM_INFO[n]?.name ?? "").toLowerCase();
  const said = burns
    .filter((b) => b.tier <= tier)
    .map((b) => {
      const by = lower(b.by);
      return `${cap(name)} burns in ${/^[aeiou]/.test(by) ? "an" : "a"} ${by}: a piece lasts ${num(b.seconds)} second${s(b.seconds)}.`;
    });
  const now = into.filter((u) => u.tier <= tier).map((u) => u.out);
  if (now.length > 0) said.push(`${said.length === 0 ? cap(name) : "It"} goes into ${intoList(now)}.`);
  // The first tier past it with something new for it to go into.
  const later = into.filter((u) => u.tier > tier && !now.includes(u.out));
  const next = later.length === 0 ? null : Math.min(...later.map((u) => u.tier));
  const soon = intoList(later.filter((u) => u.tier === next).map((u) => u.out));
  if (next !== null)
    said.push(
      said.length === 0
        ? `Nothing takes ${name} before tier ${next}, when it goes into ${soon}.`
        : `From tier ${next} it goes into ${soon} too.`,
    );
  return said.length === 0 ? `Nothing takes ${name} but the depot.` : said.join(" ");
}

/** A sentence's first letter made a capital. */
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** What a kind of piece at a grade above the first does more than the first, and what one costs (a tunnel under `span` tiles). */
export function gradeSays(k: Kind, grade: number, span = 0): string {
  const cost = `${PER_TILE[k] === 1 ? "A tile costs" : "Costs"} ${coinsText(price(k, grade, span))}.`;
  if (carries(k)) return `Carries up to ${perMinute(carried(grade), "items")}${upFrom(carried(grade - 1))}. ${cost}`;
  const draw = (g: number): number => drawnAt(k, g) / POWER;
  const power = `draws ${powerText(draw(grade))} power${upFromPower(draw(grade - 1))}`;
  const does = DOES[k];
  if (does)
    return `${does[0]} ${perMinute(makes(k, grade, null), does[1])}${upFrom(makes(k, grade - 1, null))}, and ${power}. ${cost}`;
  return `Works ${num((PACE[grade] ?? 0) / (PACE[1] ?? 1))} times as fast as grade ${numeral(1)}, and ${power}. ${cost}`;
}

/** A number unlocked: what it is called, as the start of a sentence the number ends; the number as shown; the whole sentence. */
function number(of: Numbered, to: number): Unlock {
  const was = before(to, (u) => u[of]);
  const made = ((): { name: string; amount: string; says: string } => {
    switch (of) {
      case "stops":
        return {
          name: "Cart stops",
          amount: num(to),
          says: `The yard may have ${num(to)} cart stop${s(to)}${upFrom(was)}.`,
        };
      case "crate":
        return { name: "A crate holds", amount: num(to), says: `A crate holds ${num(to)} items${upFrom(was)}.` };
      case "reach": {
        const tiles = pylonTiles(to);
        return {
          name: "A pylon reaches",
          amount: `${num(tiles)} tile${s(tiles)}`,
          says: `A pylon powers the tiles up to ${num(tiles)} tile${s(tiles)} from it${upFrom(was > 0 ? pylonTiles(was) : 0)}.`,
        };
      }
      case "depot":
        return {
          name: "The depot makes",
          amount: `${powerText(to)} power`,
          says: `The depot makes ${powerText(to)} power${upFromPower(was)}.`,
        };
      case "span":
        return {
          name: "A tunnel runs under",
          amount: `${num(to)} tile${s(to)}`,
          says: `A tunnel runs under up to ${num(to)} tile${s(to)}${upFrom(was)}.`,
        };
      case "away":
        return {
          name: "The yard runs unwatched",
          amount: `${num(to)} hour${s(to)}`,
          says: `The yard runs for ${num(to)} hour${s(to)} after you leave${upFrom(was)}.`,
        };
      case "hooks":
        return {
          name: "The board holds",
          amount: `${num(to)} order${s(to)}`,
          says: `The board holds ${num(to)} order${s(to)}${upFrom(was)}.`,
        };
      case "range":
        return to >= ANYWHERE
          ? { name: "You can build", amount: "anywhere", says: "You can build anywhere on your land." }
          : {
              name: "You can build",
              amount: `${num(to)} plot${s(to)} away`,
              says: `You can build up to ${num(to)} plot${s(to)} away from the plot you stand on${upFrom(was)}.`,
            };
    }
  })();
  return { is: "number", of, to, was, ...made };
}

/** The kind a number belongs to: unlocked with its kind, and with nothing before it, the number is part of the kind. */
const ofKind = (of: Numbered): Kind | undefined => ALL_KINDS.find((k) => OWNS[k]?.includes(of));
const NUMBERED: readonly Numbered[] = ["stops", "crate", "reach", "depot", "span", "away", "hooks", "range"];

/** The overclock slots an unlock adds to each yard: a clock past 100% uses one for each 50 points begun (`clocks.ts`). */
const slotsLine = (n: number): Unlock => ({
  is: "slots",
  slots: n,
  name: "Overclock slots",
  amount: `${num(n)} more`,
  says: `Each of your yards has ${num(n)} more overclock slot${s(n)}. A clock past 100% uses one for each ${num(SLOT_POINTS)} points begun.`,
});

/** The line of blueprints an unlock gives: how many, of how many pieces each, in a box of so many tiles where it says. */
function blueprintsLine(b: NonNullable<Unlocks["blueprints"]>): Unlock {
  const { count, pieces, w, h } = b;
  const box = w === undefined || h === undefined ? "" : `, in a box of up to ${num(w)} tiles by ${num(h)}`;
  return {
    is: "blueprints",
    count,
    pieces,
    was: { count: before(count, (o) => o.blueprints?.count), pieces: before(pieces, (o) => o.blueprints?.pieces) },
    name: "Blueprints",
    amount: `${num(count)} of ${num(pieces)} pieces`,
    says: `Keep ${num(count)} blueprint${s(count)} of up to ${num(pieces)} pieces${count === 1 ? "" : " each"}${box}.`,
  };
}

/**
 * What an `Unlocks` unlocks, each thing once, in the order a screen lists them: kinds of piece,
 * grades, recipes, tools, blueprints, numbers, the board, a way put first, and plots put up for sale. A number that
 * comes with the kind it belongs to, with nothing before it (a tunnel's first length, the first cart
 * stop), is the kind's: the kind is shown with that number beside it and says its sentence after its
 * own, and the number is not listed again. Plots are those of `land`, the yard's.
 */
export function unlocked(u: Unlocks, land: Land): Unlock[] {
  const out: Unlock[] = [];
  const kinds = (u.kinds ?? []).map(kind);
  /** The number that comes with a kind, if one does. */
  const own = (k: Kind): Unlock | undefined => {
    const of = NUMBERED.find((f) => ofKind(f) === k && u[f] !== undefined);
    const made = of === undefined ? undefined : number(of, u[of] ?? 0);
    return made?.is === "number" && made.was === 0 ? made : undefined;
  };
  for (const k of kinds) {
    const comes = own(k);
    const what = KIND_INFO[k]?.what ?? "";
    out.push({
      is: "kind",
      kind: k,
      name: KIND_INFO[k]?.name ?? "",
      says: comes ? `${what} ${comes.says}` : what,
      ...(comes?.is === "number" ? { amount: comes.amount } : {}),
    });
  }
  out.push(...gradesOf(u));
  for (const name of u.recipes ?? []) {
    const made = item(name);
    out.push({ is: "recipe", item: made, name: ITEM_INFO[made]?.name ?? "", says: recipeSays(made) });
  }
  for (const tool of u.tools ?? []) out.push({ is: "tool", tool, ...TOOL_INFO[tool] });
  if (u.blueprints) out.push(blueprintsLine(u.blueprints));
  for (const of of NUMBERED) {
    const to = u[of];
    if (to === undefined) continue;
    const made = number(of, to);
    const kindOf = ofKind(of);
    if (made.is === "number" && made.was === 0 && kindOf !== undefined && kinds.includes(kindOf)) continue;
    out.push(made);
  }
  if (u.board) {
    const hooks = Math.max(0, ...ALL.map((o) => o.hooks ?? 0));
    out.push({
      is: "board",
      hooks,
      name: "Side orders",
      says: `The guild hangs side orders on a board at the depot, ${num(hooks)} at a time.`,
    });
  }
  out.push(...rocketsOf(u));
  out.push(...FLAGS.filter((flag) => u[flag.is] === true));
  if (u.slots) out.push(slotsLine(u.slots));
  out.push(...plotsFor(land, u.land));
  return out;
}

/** The grades an `Unlocks` gives, each of a kind there is. */
const gradesOf = (u: Unlocks): Unlock[] =>
  Object.entries(u.grades ?? {}).flatMap(([name, grade]): Unlock[] => {
    const k = kindNamed(name);
    if (k === null || grade === undefined) return [];
    const called = `${KIND_INFO[k]?.name ?? ""} ${numeral(grade)}`;
    return [{ is: "grade", kind: k, grade, name: called, says: gradeSays(k, grade) }];
  });

/**
 * A rocket in a sentence: what a pad set to it takes at once, and the track of endless research its
 * launches feed. Prefer the track for its own kind over Crate size, which any launch feeds.
 */
export function rocketSays(r: Rocket): string {
  // Its parts as its table names them: the hulls first.
  const parts = Object.entries(ROCKETS[r.n]?.parts ?? {}).map(
    ([name, need]) => `${num(need ?? 0)} ${ITEM_INFO[itemNamed(name) ?? NONE]?.many ?? ""}`,
  );
  const fed = (t: (typeof TRACKS)[number]): boolean => r.kinds.includes(LAUNCH_KINDS.indexOf(t.fed));
  const own = TRACKS.find((t) => t.fed !== "any" && fed(t)) ?? TRACKS.find((t) => t.fed === "any" && fed(t));
  const feeds = own ? ` Its launches feed ${own.name}.` : "";
  return `A launch pad can be set to the ${r.name.toLowerCase()}. It takes ${listed([...parts, `${num(r.cells)} charged cells`])} at once.${feeds}`;
}

/** The rockets an `Unlocks` lets a launch pad be set to. */
const rocketsOf = (u: Unlocks): Unlock[] =>
  ROCKETS_N.filter((r) => u.rockets?.includes(r.id)).map((r) => ({
    is: "rocket",
    rocket: r.n,
    name: r.name,
    says: rocketSays(r),
  }));

/**
 * The plots a step of the land puts up for sale (`Unlocks.land`), as the guild land has them, one by
 * one; but plots that rise in price, two or more put up together, are one thing (`land`).
 */
function plotsFor(land: Land, step: number | undefined): Unlock[] {
  const named = step === undefined ? [] : land.plots.filter((p) => p.step === step);
  const rising = named.filter(rises);
  const alone = rising.length > 1 ? named.filter((p) => !rises(p)) : named;
  const out = alone.map((p): Unlock => {
    const rest = rises(p) ? ` ${RISE_LINE}` : "";
    const full = basePrice(land, p);
    const price = roomPlot(p) ? roomPrice(full) : full;
    return {
      is: "plot",
      plot: p.plot,
      price,
      name: p.name,
      says: price > 0 ? `${p.name} is for sale, for ${coinsText(price)}.${rest}` : `${p.name} is the yard's.`,
    };
  });
  return rising.length > 1 ? [...out, together(land, rising)] : out;
}

/**
 * Whether plots that rise, put up for sale together, are sold as to a yard that owns none of them: when every plot
 * that rises as near the yard as the furthest of them is among them, so none could be owned before
 * they were put up. Land is put up ring by ring outward, so that is the second and third rings, put
 * up together; the fourth, put up after them, is raised by the plots of theirs a yard owns by then.
 */
function atBase(land: Land, plots: readonly Plotted[]): boolean {
  const ring = Math.max(...plots.map((p) => p.ring));
  return land.plots.every((p) => !rises(p) || p.ring > ring || plots.includes(p));
}

/** Plots that rise in price, put up for sale together: how many, and the cheapest of them. */
function together(land: Land, plots: readonly Plotted[]): Unlock {
  const first = plots.reduce((a, b) => (basePrice(land, b) < basePrice(land, a) ? b : a));
  const n = num(plots.length);
  const base = atBase(land, plots);
  const price = roomPrice(risen(basePrice(land, first), 0));
  return {
    is: "land",
    plots: plots.map((p) => p.plot),
    first: first.plot,
    price: base ? price : null,
    name: `${n} plots`,
    says: base
      ? `${n} plots are for sale, from ${coinsText(price)} with your home discount. ${RISE_LINE}`
      : `${n} plots are for sale. Each one's sign shows what it costs you. ${RISE_LINE}`,
  };
}

/** What each goal unlocks on each land, worked out once for a land: neither the tables nor a land change. */
const BY = new WeakMap<Land, readonly (readonly Unlock[])[]>();
/** What a goal unlocks on a yard's land, as `unlocked` lists it: what a screen asks, so that it never holds an `Unlocks`. */
export function unlockedBy(g: Goal, land: Land): readonly Unlock[] {
  let by = BY.get(land);
  if (!by) {
    by = GOALS.map((info) => unlocked(info.unlocks, land));
    BY.set(land, by);
  }
  return by[g] ?? [];
}

/** What a tier is called: "Tier 2: The stream", or "Tier 4" for one with no name yet. */
export const tierName = (tier: number): string => {
  const name = TIERS[tier]?.name;
  return name === undefined ? `Tier ${tier}` : `Tier ${tier}: ${name}`;
};
