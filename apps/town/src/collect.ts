import { whole } from "@sequoia-leaf/core";
import {
  featuredOf,
  type First,
  forSeeds,
  prizesOf,
  type PullsView,
  type Rarity,
  RATES,
  SHOWCASE_MOST,
  type Tier,
} from "@sequoia-leaf/pulls";
import type { BannerPerson } from "@sequoia-leaf/pulls/wire.ts";
import { BANNERS, GROVE } from "@sequoia-leaf/raid/content/banners.ts";
import { type Catalog, catalogOf, prizeOf } from "@sequoia-leaf/raid/content/catalog.ts";
import { abilityShort, type FigureId, figureIn, traitsOf as figureTraits } from "@sequoia-leaf/raid/content/figures.ts";
import { levelBoost, LEVELS } from "@sequoia-leaf/raid/content/rooms.ts";
import { type TraitId, traitIn, traitShort } from "@sequoia-leaf/raid/content/traits.ts";

import { chances, dayAndTime, EVERGREEN, percent, prizeName, RARITY_NAMES, tierOf } from "./pulls.ts";

type Shown = Pick<PullsView, "have" | "first" | "showcase" | "era">;

// No figure is named here: the shelf is the catalogue's, in the era Leaf's view is of.
export interface Entry {
  readonly prize: string;
  readonly figure: FigureId;
  readonly rarity: Rarity;
  readonly tier: Tier;
  readonly owned: boolean;
  readonly copies: number;
  readonly level: number;
  readonly name: string;
  readonly traits: readonly TraitId[];
  readonly first: First | null;
  readonly fresh: boolean;
  readonly shown: number;
}

// One not had yet is named "?": nothing says what it is but its rarity and its traits.
export const UNKNOWN = "?";
export const levelOf = (copies: number): number => Math.max(0, Math.min(LEVELS.most, copies - 1));

// `looked` is Leaf's clock at the look before this one: 0 for a first look, when nothing is new.
export function shelfOf(view: Shown, people: readonly BannerPerson[], looked: number): Entry[] {
  const cat = catalogOf(view);
  return cat.order.flatMap((figure): Entry[] => {
    const spec = cat.figures[figure];
    if (!spec) return [];
    const prize = prizeOf(figure);
    const copies = view.have[prize] ?? 0;
    const first = view.first[prize] ?? null;
    return [
      {
        prize,
        figure,
        rarity: spec.prize,
        tier: tierOf(spec.prize),
        owned: copies > 0,
        copies,
        level: levelOf(copies),
        name: copies > 0 ? prizeName(cat, prize, people) : UNKNOWN,
        traits: figureTraits(cat, figure),
        first,
        fresh: copies > 0 && looked > 0 && first !== null && first.at > looked,
        shown: view.showcase.indexOf(prize),
      },
    ];
  });
}

export interface Count {
  readonly owned: number;
  readonly of: number;
}
export interface Tally extends Count {
  readonly by: readonly (Count & { readonly rarity: Rarity })[];
}
export const TOP_FIRST: readonly Rarity[] = RARITY_NAMES.toReversed();

export function tallyOf(shelf: readonly Entry[]): Tally {
  const count = (list: readonly Entry[]): Count => ({ owned: list.filter((e) => e.owned).length, of: list.length });
  const by = TOP_FIRST.map((rarity) => ({ rarity, ...count(shelf.filter((e) => e.rarity === rarity)) }));
  return { ...count(shelf), by: by.filter((r) => r.of > 0) };
}

export type Sort = "rarity" | "newest" | "name";
export type Show = "all" | "owned" | "missing";
export interface Asked {
  readonly sort: Sort;
  readonly show: Show;
  readonly trait: TraitId | null;
}
export const ASKED: Asked = { sort: "rarity", show: "all", trait: null };

export interface Group extends Count {
  readonly rarity: Rarity | null;
  readonly entries: readonly Entry[];
}

const rank = (e: Entry): number => TOP_FIRST.indexOf(e.rarity);
const hadFirst =
  (by: (a: Entry, b: Entry) => number) =>
  (a: Entry, b: Entry): number =>
    Number(b.owned) - Number(a.owned) || (a.owned ? by(a, b) : rank(a) - rank(b));

// A rarity's count is over the whole shelf, whatever the filter leaves of it.
export function arranged(shelf: readonly Entry[], asked: Asked): Group[] {
  const kept = shelf.filter(
    (e) =>
      (asked.show === "all" || (asked.show === "owned") === e.owned) &&
      (asked.trait === null || e.traits.includes(asked.trait)),
  );
  if (asked.sort === "rarity") {
    return tallyOf(shelf).by.flatMap(({ rarity, owned, of }): Group[] => {
      const entries = kept.filter((e) => e.rarity === rarity);
      return entries.length === 0 ? [] : [{ rarity, entries, owned, of }];
    });
  }
  const newest = (a: Entry, b: Entry): number => (b.first?.at ?? 0) - (a.first?.at ?? 0);
  const named = (a: Entry, b: Entry): number => a.name.localeCompare(b.name, "en");
  const entries = kept.toSorted(hadFirst(asked.sort === "newest" ? newest : named));
  const { owned, of } = tallyOf(shelf);
  return entries.length === 0 ? [] : [{ rarity: null, entries, owned, of }];
}

export function traitsOn(view: Pick<PullsView, "era">, shelf: readonly Entry[]): { id: TraitId; name: string }[] {
  const cat = catalogOf(view);
  const had = new Set(shelf.flatMap((e) => e.traits));
  return cat.ids.traits.filter((id) => had.has(id)).map((id) => ({ id, name: traitIn(cat, id).name }));
}

// ---------- the words on an opened card ----------

const bannerCalled = (id: string, people: readonly BannerPerson[]): string => {
  const row = BANNERS.find((b) => b.id === id);
  const who = people.find((b) => b.id === id)?.headliner?.name;
  return row?.name ?? (who === undefined ? "a banner" : `${who}'s banner`);
};
const poolCalled = (pool: string, people: readonly BannerPerson[]): string =>
  pool === GROVE ? EVERGREEN : bannerCalled(pool, people);

export function gotLine(first: First | null, people: readonly BannerPerson[], zone?: string): string {
  if (first === null) return "First got before the Grove kept dates.";
  const when = dayAndTime(first.at, zone);
  if (first.how === "exchange") return `First got ${when}, for Seeds.`;
  if (first.how === "grant") return `First got ${when}, given by the guild.`;
  return `First got ${when}, pulled from ${poolCalled(first.pool ?? GROVE, people)}.`;
}

const boost = (level: number): string => `${whole(levelBoost(level))}% more health and attack`;
export function copiesLines(copies: number): string[] {
  const level = levelOf(copies);
  const where = "in a raid with your figures";
  if (level >= LEVELS.most)
    return [`You have ${whole(copies)}: level ${level}, the highest. ${boost(level)} ${where}.`];
  const now =
    level === 0 ? `You have 1. Level 0.` : `You have ${whole(copies)}: level ${level}, ${boost(level)} ${where}.`;
  return [now, `The next copy makes it level ${level + 1}: ${boost(level + 1)} ${where}.`];
}

export function waysToGet(
  view: Pick<PullsView, "era" | "open">,
  entry: Pick<Entry, "figure" | "prize" | "rarity">,
  people: readonly BannerPerson[],
  zone?: string,
): string[] {
  const cat = catalogOf(view);
  const access = cat.figures[entry.figure]?.access ?? "shared";
  if (typeof access === "object") {
    const open = view.open.find(({ id }) => BANNERS.some((b) => b.id === id && b.headliner === entry.figure));
    const called = bannerCalled(open?.id ?? access.headliner, people);
    return open
      ? [`The top prize of ${called}, at the Grove. Open until ${dayAndTime(open.until, zone)}.`]
      : [`Was the top prize of ${called}. That banner has ended.`];
  }
  const gives = (pool: string): boolean => prizesOf(cat, pool)[entry.rarity].includes(entry.prize);
  const lines: string[] = [];
  if (gives(GROVE)) {
    const among = prizesOf(cat, GROVE)[entry.rarity].length;
    lines.push(
      `Pull it at the Grove. ${entry.rarity} is ${percent(chances(false)[entry.rarity])} of pulls, and this is 1 of ${whole(among)}.`,
    );
  }
  for (const b of view.open) {
    if (featuredOf(cat, b.id).some((f) => f.prize === entry.prize))
      lines.push(`Featured in ${bannerCalled(b.id, people)} until ${dayAndTime(b.until, zone)}: likelier there.`);
    else if (!gives(GROVE) && gives(b.id))
      lines.push(`In ${bannerCalled(b.id, people)} until ${dayAndTime(b.until, zone)}.`);
  }
  if ((entry.rarity === "Dryad" || entry.rarity === "Druid") && forSeeds(cat).includes(entry.prize))
    lines.push(`Or ${whole(RATES.exchange[entry.rarity])} Seeds at the Grove, under Seeds.`);
  if (lines.length > 0) return lines;
  const was = access === "people" ? BANNERS.find((b) => b.featured.includes(entry.figure)) : undefined;
  return [was ? `Was in ${bannerCalled(was.id, people)}. That banner has ended.` : "Not in a pool yet."];
}

export interface TraitSaid {
  readonly id: TraitId;
  readonly name: string;
  readonly sort: "kin" | "calling" | "own";
  readonly gist: string;
  readonly steps: readonly string[];
}
export function traitsSaid(cat: Catalog, entry: Pick<Entry, "traits">): TraitSaid[] {
  return entry.traits.map((id) => {
    const spec = traitIn(cat, id);
    return {
      id,
      name: spec.name,
      sort: spec.sort,
      gist: spec.gist,
      steps: spec.steps.map((need, i) => `${whole(need)}: ${traitShort(cat, id, i + 1)}`),
    };
  });
}

export function abilitySaid(cat: Catalog, figure: FigureId): { name: string; does: string; quip: string } | null {
  const spec = figureIn(cat, figure);
  return spec.ability ? { name: spec.ability.name, does: abilityShort(cat, figure, 1), quip: spec.quip } : null;
}

// ---------- the showcase ----------

export const showcaseFull = (showcase: readonly string[]): boolean => showcase.length >= SHOWCASE_MOST;
export const toggled = (showcase: readonly string[], prize: string): string[] =>
  showcase.includes(prize) ? showcase.filter((p) => p !== prize) : [...showcase, prize].slice(0, SHOWCASE_MOST);
export function moved(showcase: readonly string[], from: number, to: number): string[] {
  const out = [...showcase];
  const [taken] = out.splice(from, 1);
  if (taken === undefined) return out;
  out.splice(Math.max(0, Math.min(out.length, to)), 0, taken);
  return out;
}
