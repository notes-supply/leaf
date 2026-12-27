// A run, a table, a sitting, a fight's setup and the views Leaf sends each carry their era, and `catalogOf` reads the catalogue from it: never from a clock.
// There is no table of them to read but a catalogue's, so what exists, and what its numbers are, cannot be asked without when.
import { type Banner, BANNERS, GROVE, type Look } from "./banners.ts";
import { BOON_IDS, type BoonId, type BoonSpec } from "./boons.ts";
import { FIGURE_IDS, type FigureId, type FigureSpec, type Tier } from "./figures.ts";
import {
  COMPONENT_IDS,
  type ComponentId,
  EMBLEM_IDS,
  type EmblemId,
  FINISHED_IDS,
  type FinishedId,
  ITEM_IDS,
  type ItemId,
  type ItemSpec,
  sortOf,
} from "./items.ts";
import { isMemberId, MEMBER_IDS } from "./members.ts";
import { type Arrival, fields, fold, type Patch, type Stands } from "./patch.ts";
import { type Era, eraOf, LAST_ERA, pullsEra, type ReleaseId, RELEASES } from "./releases.ts";
import { BASE } from "./releases/base.ts";
import { GAZ_STALL } from "./releases/gaz-stall.ts";
import { GROOT_NIGHT } from "./releases/groot-night.ts";
import { GROOT } from "./releases/groot.ts";
import { NEXUS } from "./releases/nexus.ts";
import { PENGUIN_MONTH } from "./releases/penguin-month.ts";
import { UP_THE_TREE } from "./releases/up-the-tree.ts";
import { type FightRules, ruled } from "./rules.ts";
import { TRAIT_IDS, type TraitId, type TraitSpec } from "./traits.ts";

export type { FigureId } from "./figures.ts";
export type { Era } from "./releases.ts";

export const RARITY_IDS = ["Leafkin", "Sapling", "Sprite", "Dryad", "Druid", "Treant", "Yggdrasil"] as const;
export type Rarity = (typeof RARITY_IDS)[number];

export type Access = "shared" | "people" | { readonly headliner: Banner["id"] };

export interface Figure extends FigureSpec {
  readonly since: ReleaseId;
  readonly access: Access;
  readonly everyones: boolean;
  readonly retired: boolean;
  readonly prize: Rarity;
  readonly look: Look;
  readonly chairs: 0 | 1;
  readonly stands?: Stands;
}

export const PATCHES: readonly Patch[] = [BASE, GROOT, GAZ_STALL, GROOT_NIGHT, PENGUIN_MONTH, UP_THE_TREE, NEXUS];

const ALL_FIGURES: readonly FigureId[] = [...FIGURE_IDS, ...MEMBER_IDS];
// Every figure after these comes in the order its release brings it, after all of them, so the order only grows at its end and a draw never changes because a list was reordered.
const DRAWN: readonly FigureId[] = [
  "emberkit",
  "mossmote",
  "moth",
  "worm",
  "finch",
  "crab7",
  "barrowgnome",
  "kettle",
  "slug",
  "glorp",
  "chickaree",
  "jay",
  "crab12",
  "lanterngnome",
  "leafling",
  "cindernewt",
  "drizzlefrog",
  "rock",
  "bushgnome",
  "crab23",
  "badger",
  "fogowl",
  "heron",
  "crab40",
  "apothecary",
  "greg",
  "whitefox",
  "hearthcat",
  "seqwawa",
  "banner-1",
] as const satisfies readonly FigureId[];

export interface Catalog {
  readonly era: Era;
  readonly figures: Readonly<Partial<Record<FigureId, Figure>>>;
  // The order draws are made in: only ever added to at its end (`DRAWN`).
  readonly order: readonly FigureId[];
  readonly traits: Readonly<Partial<Record<TraitId, TraitSpec>>>;
  readonly items: Readonly<Partial<Record<ItemId, ItemSpec>>>;
  readonly boons: Readonly<Partial<Record<BoonId, BoonSpec>>>;
  readonly ids: Open;
  readonly banners: readonly Banner[];
  readonly fight: FightRules;
  readonly earlier: (era: Era) => Catalog;
}
export interface Open {
  readonly traits: readonly TraitId[];
  readonly components: readonly ComponentId[];
  readonly finished: readonly FinishedId[];
  readonly emblems: readonly EmblemId[];
  readonly boons: readonly BoonId[];
}
type Kinds = Pick<Catalog, "traits" | "items" | "boons">;
const present = <K extends string>(ids: readonly K[], table: Readonly<Partial<Record<K, unknown>>>): K[] =>
  ids.filter((id) => table[id] !== undefined);

// An era the next opens with is live at no moment, so no banner is open in it, and its stored runs keep a headliner to whoever pulled it.
function openIn(banner: Banner, era: Era): boolean {
  const [from, until] = [RELEASES[era - 1]?.at ?? Infinity, RELEASES[era]?.at ?? Infinity];
  return from < until && banner.from < until && banner.until > from;
}

function whoseOf(
  id: FigureId,
  since: ReleaseId,
  era: Era,
  retired: boolean,
): { readonly access: Access; readonly look: Look; readonly everyones: boolean; readonly retired: boolean } {
  const banner = BANNERS.find((b) => b.headliner === id);
  if (!banner && isMemberId(id)) return { access: "people", look: "skin", everyones: false, retired: false };
  if (!banner) return { access: "shared", look: "set", everyones: !retired, retired };
  if (banner.opens !== since) throw new Error(`${banner.id}'s headliner comes with ${since}, not with its banner`);
  return {
    access: { headliner: banner.id },
    look: banner.look,
    everyones: BANNERS.some((b) => b.headliner === id && openIn(b, era)),
    retired: false,
  };
}

function retiredAfter(
  was: ReadonlySet<FigureId>,
  before: Readonly<Partial<Record<FigureId, Arrival>>>,
  release: ReleaseId,
  part: Patch["figures"],
): Set<FigureId> {
  const [retire, back] = [part?.retire ?? [], part?.return ?? []];
  const out = new Set(was);
  for (const id of back) {
    if (!out.has(id)) throw new Error(`${release} brings back ${id}, which is not retired`);
    if (back.indexOf(id) !== back.lastIndexOf(id)) throw new Error(`${release} brings back ${id} twice`);
    out.delete(id);
  }
  for (const id of retire) {
    if (!before[id]) throw new Error(`${release} retires ${id}, which is not out before it`);
    if (BANNERS.some((b) => b.headliner === id)) throw new Error(`${release} retires ${id}, a headliner`);
    if (was.has(id) || out.has(id)) throw new Error(`${release} retires ${id}, which is retired already`);
    if (back.includes(id)) throw new Error(`${release} both retires and brings back ${id}`);
    out.add(id);
  }
  return out;
}

function sorted(items: Kinds["items"]): void {
  for (const id of ITEM_IDS) {
    const sort = items[id]?.sort;
    if (sort !== undefined && sort !== sortOf(id)) throw new Error(`${id} is a ${sortOf(id)}, not a ${sort}`);
  }
}

export function catalogsOf(patches: readonly Patch[]): readonly Catalog[] {
  const out: Catalog[] = [];
  let arrived: Partial<Record<FigureId, Arrival>> = {};
  const since: Partial<Record<FigureId, ReleaseId>> = {};
  const came: FigureId[] = [];
  const banners: Banner[] = [];
  let was: Kinds = { traits: {}, items: {}, boons: {} };
  let retired: ReadonlySet<FigureId> = new Set();
  const fight: Partial<FightRules> = {};
  for (const { id: release } of RELEASES) {
    const found = patches.filter((p) => p.release === release);
    if (found.length > 1) throw new Error(`${release} has ${found.length} patches`);
    const patch = found[0];
    const before = arrived;
    arrived = fold(ALL_FIGURES, before, patch?.figures, fields);
    retired = retiredAfter(retired, before, release, patch?.figures);
    Object.assign(fight, patch?.fight);
    for (const id of ALL_FIGURES.filter((f) => arrived[f] && !before[f])) {
      since[id] = release;
      came.push(id);
    }
    was = {
      traits: fold(TRAIT_IDS, was.traits, patch?.traits, fields),
      items: fold(ITEM_IDS, was.items, patch?.items, fields),
      boons: fold(BOON_IDS, was.boons, patch?.boons, fields),
    };
    sorted(was.items);
    const era = eraOf(release);
    const figures: Partial<Record<FigureId, Figure>> = {};
    for (const id of came) {
      const [f, from] = [arrived[id], since[id]];
      if (f && from) {
        figures[id] = { ...f, since: from, ...whoseOf(id, from, era, retired.has(id)), chairs: f.chairs ?? 1 };
      }
    }
    const order = [...DRAWN.filter((id) => figures[id]), ...came.filter((id) => !DRAWN.includes(id))];
    banners.push(...BANNERS.filter((b) => b.opens === release));
    const ids: Open = {
      traits: present(TRAIT_IDS, was.traits),
      components: present(COMPONENT_IDS, was.items),
      finished: present(FINISHED_IDS, was.items),
      emblems: present(EMBLEM_IDS, was.items),
      boons: present(BOON_IDS, was.boons),
    };
    const earlier = (at: Era): Catalog => {
      const cat = out[at - 1];
      if (!cat || at > era) throw new RangeError(`Era ${era} has no catalogue of era ${at}`);
      return cat;
    };
    out.push({ era, figures, order, ...was, ids, banners: [...banners], fight: ruled(fight), earlier });
  }
  return out;
}
const CATALOGS: readonly Catalog[] = catalogsOf(PATCHES);

export function catalogAt(era: Era): Catalog {
  const cat = CATALOGS[era - 1];
  if (!cat) throw new RangeError(`There is no era ${era}`);
  return cat;
}
export const catalogOf = (held: { readonly era: Era }): Catalog => catalogAt(held.era);

// Every figure any release has: what stored data may name, never what anything offers.
export const everyFigure = (): readonly FigureId[] => catalogAt(LAST_ERA).order;
export const everySetDrawn = (): readonly FigureId[] =>
  catalogAt(LAST_ERA).order.filter((id) => catalogAt(LAST_ERA).figures[id]?.look === "set");
export const everyShared = (): readonly FigureId[] =>
  catalogAt(LAST_ERA).order.filter((id) => catalogAt(LAST_ERA).figures[id]?.access === "shared");

export const everyPerson = (): readonly FigureId[] =>
  catalogAt(LAST_ERA).order.filter((id) => catalogAt(LAST_ERA).figures[id]?.access === "people");

export type Roster = Readonly<Partial<Record<FigureId, number>>>;
export type Figures = { readonly pool: "fair" } | { readonly pool: "own"; readonly roster: Roster };

export type Purpose =
  | { readonly for: "stall"; readonly figures: Figures; readonly tier: Tier; readonly holds: readonly FigureId[] }
  | { readonly for: "starter" }
  | { readonly for: "regular" }
  | { readonly for: "carousel"; readonly tier: Tier }
  | { readonly for: "pull"; readonly pool: string; readonly rarity: Rarity }
  | { readonly for: "exchange" }
  | { readonly for: "almanac" }
  | { readonly for: "collection"; readonly roster: Roster };

function stall(cat: Catalog, figures: Figures, tier: Tier, holds: readonly FigureId[]): FigureId[] {
  return cat.order.filter((id) => {
    const f = cat.figures[id];
    if (f?.tier !== tier) return false;
    const sold = f.everyones || (f.retired && holds.includes(id));
    if (figures.pool === "fair") return sold;
    return figures.roster[id] !== undefined || (tier === 1 && sold);
  });
}

function prizes(cat: Catalog, pool: string, rarity: Rarity): FigureId[] {
  const banner = cat.banners.find((b) => b.id === pool);
  if (!banner && pool !== GROVE) return [];
  if (rarity === "Yggdrasil") return banner ? [banner.headliner] : [];
  const pooled = cat.earlier(pullsEra(banner ? eraOf(banner.opens) : cat.era));
  return pooled.order.filter((id) => {
    const f = pooled.figures[id];
    const given = f?.access === "shared" || (f?.access === "people" && banner?.featured.includes(id));
    return given && f?.prize === rarity;
  });
}

export function available(cat: Catalog, p: Purpose): readonly FigureId[] {
  const everyones = (id: FigureId): boolean => cat.figures[id]?.everyones === true;
  const costs = (tier: Tier) => (id: FigureId) => everyones(id) && cat.figures[id]?.tier === tier;
  switch (p.for) {
    case "stall":
      return stall(cat, p.figures, p.tier, p.holds);
    case "starter":
      return cat.order.filter(costs(1));
    case "regular":
      return cat.order.filter(everyones);
    case "carousel":
      return cat.order.filter(costs(p.tier));
    case "pull":
      return prizes(cat, p.pool, p.rarity);
    case "exchange":
      return [...prizes(cat, GROVE, "Dryad"), ...prizes(cat, GROVE, "Druid")];
    case "almanac":
      return cat.order.filter(everyones);
    case "collection":
      return cat.order.filter((id) => !everyones(id) && p.roster[id] !== undefined);
  }
}

const EVER = catalogAt(LAST_ERA);
export function prizeOf(id: FigureId): string {
  const access = EVER.figures[id]?.access ?? "shared";
  return typeof access === "string" ? `figure:${id}` : `headliner:${access.headliner}`;
}
export function figureOf(prize: string): FigureId | null {
  return EVER.order.find((id) => prizeOf(id) === prize) ?? null;
}
export const prizeRarities = (cat: Catalog): readonly (readonly [string, Rarity])[] =>
  cat.order.flatMap((id) => {
    const f = cat.figures[id];
    return f ? [[prizeOf(id), f.prize] as const] : [];
  });
export function rarityIn(cat: Catalog, prize: string): Rarity | undefined {
  const id = figureOf(prize);
  return id === null ? undefined : cat.figures[id]?.prize;
}
