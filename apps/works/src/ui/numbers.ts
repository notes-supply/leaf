/**
 * What a piece's card says in numbers, from the rules' planner: for a machine, its recipe with what it
 * makes and needs of each part a minute and how many of the piece before it that is (`flowOf`); and
 * in a sentence, what a Study studies while power is short.
 *
 * A card says these only from the moment the yard may make a recipe that takes more than 1 of a
 * part (`saysNumbers`): until then every recipe is one of each, and no card changes. They are part
 * of what a card prints (`prints.ts`), worked out from the yard it is handed.
 */
import {
  countedFor,
  DOES,
  feeders,
  GATHERING,
  held,
  highest,
  holderOf,
  isKind,
  type Item,
  ITEM_INFO,
  type Kind,
  locked,
  machineRate,
  machineRow,
  needs,
  NONE,
  RECIPE,
  RECIPES_N,
  type Status,
  type Yard,
} from "@sequoia-leaf/factory";
import { perMinute } from "@sequoia-leaf/kit/say.ts";

let known: { open: Yard["open"]; yes: boolean } | null = null;
/** Show flow rates once an automatic line can take multiple parts. One-off orders have no continuous rate. */
export function saysNumbers(w: Yard): boolean {
  if (known?.open !== w.open)
    known = {
      open: w.open,
      yes: RECIPES_N.some(
        (r) => !ITEM_INFO[r.out]?.equipment && r.need.some((n) => n > 1) && locked(w.open, { make: r.out }) === null,
      ),
    };
  return known.yes;
}

/** Why a piece with power works at less than its pace. */
const SHORT = "power is short";

/**
 * What the piece standing on a tile does a minute, in a sentence, where its card's pace (`paceOf` in
 * `cards.ts`, flat out) does not say it already: what a Study studies while
 * power reaches it and is short (where power does not reach, the piece's line says so). A machine's recipe is drawn instead (`flowOf`).
 */
export function numbersOf(w: Yard, i: number): string[] {
  const k = w.kind[i] ?? NONE;
  // A gatherer's own pace already counts the share of power reaching this tile.
  if (k === GATHERING) return [];
  const { share, effective } = machineRate(w, i);
  if (share >= 1 || share <= 0) return [];
  if (w.holders.goods[holderOf(w, i)] === 1) return ["Power is short. Goods count at once."];
  const does = DOES[k];
  return does ? [`${does[0]} ${perMinute(effective, does[1])}: ${SHORT}.`] : [];
}

/** The machines that make so many of a part a minute: of the first grade, and of the highest the yard may build. */
export interface Feeders {
  readonly kind: Kind;
  readonly count: number;
  readonly top: { readonly grade: number; readonly count: number } | null;
}

/** One part of a machine's recipe: how many one takes and how many it holds; and once the yard counts, how many a minute and what makes them. */
export interface FlowPart {
  readonly item: Item;
  readonly need: number;
  readonly have: number;
  readonly perMinute: number | null;
  readonly by: Feeders | null;
}

/**
 * A machine's recipe as its card draws it: each part going in, the thing coming out and how many a
 * minute, as the rules' `machineRate` says it now. Short of power (`slow`), it makes what it makes
 * now, and its parts are of the same moment; where power does not reach it (`dark`), that is nothing.
 * While it waits for its parts (`waiting`), those it holds too few of are short. Until the yard
 * counts (`counts`), its parts have no numbers a minute, as every recipe is one of each. Where the belt
 * it hands to carries less than it would make, `most` is what that belt carries (`machineRate`), and
 * what it makes, its parts and the machines before them are all of that; else null.
 */
export interface Flow {
  readonly orderSeconds?: number;
  readonly out: Item;
  readonly perMinute: number;
  readonly most: number | null;
  readonly slow: boolean;
  readonly dark: boolean;
  /** Why it makes less than flat out, in words, where it does (`slow`): no power, or power short. */
  readonly why: string;
  /** Whether power is why: none reaches it, or it is short. */
  readonly bolt: boolean;
  readonly waiting: boolean;
  readonly parts: readonly FlowPart[];
}

/** The recipe of the machine standing on a tile, or null for a piece with none in mind. */
export function flowOf(w: Yard, i: number, counts: boolean, st: Status | null, drawing?: Item): Flow | null {
  // Between batches it holds nothing to aim at: it is counted for what it last began (`countedFor`),
  // as the yard's Items are, so its card says the same between batches as during them.
  const recipe = drawing !== undefined ? RECIPE[drawing] : countedFor(w, i);
  if (!recipe) return null;
  const grade = w.grade[i] ?? 0;
  const here = w.kind[i] ?? recipe.by;
  const maker = isKind(here) ? here : recipe.by;
  const { nominal, share, effective, most } = machineRate(w, i, recipe);
  const h = w.holders;
  const r = machineRow(w, i);
  const state = st?.state;
  // What it makes now, the power's share first and then the belt it hands to (`machineRate`): its parts
  // a minute are of that, and the machines before them are counted for it at the same share of power,
  // as what they make flat out over the share (where no power reaches it, flat out, to its belt).
  const made = share > 0 ? effective / share : Math.min(nominal, most ?? Infinity);
  const order = !!ITEM_INFO[recipe.out]?.equipment;
  const continuous = counts && !order;
  const first = continuous ? feeders(grade, recipe, 1, maker, made) : [];
  const rates = continuous ? needs(grade, recipe, maker, effective) : [];
  return {
    out: recipe.out,
    ...(order ? { orderSeconds: nominal * share > 0 ? 60 / (nominal * share) : 0 } : {}),
    perMinute: effective,
    most,
    slow: share < 1,
    dark: state === "unpowered",
    why: state === "unpowered" ? "no power here" : share < 1 ? SHORT : "",
    bolt: state === "unpowered" || share < 1,
    // An outlet waiting for room has already made its item. Only inputs can be short.
    waiting: !!st?.missing?.length,
    parts: recipe.from.map((item, part) => {
      const by = first[part];
      const top = by ? highest(w.open, by.kind) : 1;
      return {
        item,
        need: recipe.need[part] ?? 1,
        have: r < 0 ? 0 : held(h, r, item),
        perMinute: continuous ? (rates[part]?.perMinute ?? 0) : null,
        by:
          continuous && by
            ? {
                kind: by.kind,
                count: by.count,
                top: top > 1 ? { grade: top, count: feeders(grade, recipe, top, maker, made)[part]?.count ?? 0 } : null,
              }
            : null,
      };
    }),
  };
}
