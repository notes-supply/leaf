import { exact, whole } from "@sequoia-leaf/core";
import type { Spend } from "@sequoia-leaf/kit/dom.ts";
import {
  type Counters,
  forSeeds,
  isOpen,
  type Prizes,
  prizesOf,
  type Pulled,
  type PullsNote,
  type PullsView,
  RARITIES,
  type Rarity,
  rarityOf,
  RATES,
  type Tier,
  topChance,
} from "@sequoia-leaf/pulls";
import { EVERGREEN, pityLine, poolName, prizeName, refusedLine, setHeadliner } from "@sequoia-leaf/pulls/names.ts";
import type { BannerPerson } from "@sequoia-leaf/pulls/wire.ts";
import { type Banner, BANNERS, GROVE } from "@sequoia-leaf/raid/content/banners.ts";
import { type Catalog, catalogOf, rarityIn } from "@sequoia-leaf/raid/content/catalog.ts";
import { type FigureId, figureIn } from "@sequoia-leaf/raid/content/figures.ts";
import { eraAt } from "@sequoia-leaf/raid/content/releases.ts";

import type { Count } from "./guild.ts";

export { GROVE };
export { EVERGREEN, pityLine, poolName, prizeName, refusedLine, setHeadliner };

export const FIGURES_PLAY =
  "The figures you pull here play in The Little Raid. The Little Raid is on the great stump in the east.";

export const RARITY_NAMES = Object.keys(RARITIES).filter((r): r is Rarity => Object.hasOwn(RARITIES, r));
export const tierOf = (rarity: Rarity): Tier => RARITIES[rarity].tier;

const seeds = (n: number): string => `${whole(n)} ${n === 1 ? "Seed" : "Seeds"}`;

export interface Showing {
  readonly id: string;
  readonly until: number;
  readonly name: string;
  readonly title: string;
  readonly person: { readonly id: string; readonly name: string } | null;
  readonly headliner: FigureId;
}

export function showings(
  view: Pick<PullsView, "open" | "era">,
  people: readonly BannerPerson[],
  rows: readonly Banner[],
): Showing[] {
  return view.open.flatMap(({ id, until }) => {
    const row = rows.find((b) => b.id === id);
    const person = row?.look === "skin" ? (people.find((b) => b.id === id)?.headliner ?? null) : null;
    const ruled = row && figureIn(catalogOf(view), row.headliner).name;
    const name = row?.look === "set" ? ruled : person && (row?.shows === "title" ? ruled : person.name);
    return row && name ? [{ id, until, name, title: row.name ?? name, person, headliner: row.headliner }] : [];
  });
}
export const showing = (
  view: Pick<PullsView, "open" | "era">,
  people: readonly BannerPerson[],
  rows: readonly Banner[],
): Showing | null => showings(view, people, rows)[0] ?? null;
export const firstPool = (shown: readonly Showing[]): string => shown[0]?.id ?? GROVE;
export const poolStill = (pool: string, shown: readonly Showing[]): string =>
  pool === GROVE || shown.some((b) => b.id === pool) ? pool : GROVE;

export interface Reveal {
  readonly name: string;
  readonly rarity: Rarity;
  readonly have: string;
  readonly owned: boolean;
  readonly seeds: string | null;
}

export function revealOf(cat: Catalog, note: PullsNote, banners: readonly BannerPerson[]): Reveal {
  return {
    name: prizeName(cat, note.prize, banners),
    rarity: note.rarity,
    have: note.have > 1 ? `You have ${whole(note.have)}` : "New",
    owned: note.have > 1,
    seeds: note.t === "pull" ? `+${seeds(RATES.seeds[tierOf(note.rarity)])}` : null,
  };
}

export const seedsOf = (notes: readonly PullsNote[]): string =>
  `+${seeds(notes.reduce((sum, n) => sum + (n.t === "pull" ? RATES.seeds[tierOf(n.rarity)] : 0), 0))}`;

export const owedLine = (c: Pick<Counters, "owed">, name: string, several = false): string | null =>
  !c.owed
    ? null
    : several
      ? `The next top prize here is ${name}. On another banner, it is that banner's top prize.`
      : `The next top prize here is ${name}`;

export const pc = (share: number): string => exact(share * 100);
export const percent = (share: number): string => `${pc(share)}%`;

export function chances(banner: boolean): Record<Rarity, number> {
  const { top, mid, filler } = RATES;
  const midShare = (1 - top.chance) * mid.chance;
  const fillerShare = 1 - top.chance - midShare;
  const mids = mid.Dryad + mid.Druid;
  const fillers = filler.Leafkin + filler.Sapling + filler.Sprite;
  return {
    Leafkin: (fillerShare * filler.Leafkin) / fillers,
    Sapling: (fillerShare * filler.Sapling) / fillers,
    Sprite: (fillerShare * filler.Sprite) / fillers,
    Dryad: (midShare * mid.Dryad) / mids,
    Druid: (midShare * mid.Druid) / mids,
    Treant: banner ? top.chance * (1 - top.headliner) : top.chance,
    Yggdrasil: banner ? top.chance * top.headliner : 0,
  };
}

const either = (names: readonly string[]): string =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : (names[0] ?? "");
const named = (tier: Tier): string => either(RARITY_NAMES.filter((r) => tierOf(r) === tier));

/** A part of the Grove's odds: its heading, a row for each number, and a line where a rule is not a number. */
export interface Odds {
  readonly head: string;
  readonly rows: readonly Count[];
  readonly note?: string;
}

export function rules(headliner: string | null, featured: readonly Rarity[] = []): Odds[] {
  const { top, mid, seeds: s, free } = RATES;
  const ramp = top.rampAfter + 1;
  return [
    {
      head: `Top prize (${headliner === null ? "Treant" : named("top")})`,
      rows: [
        ["A pull", percent(top.chance)],
        ["Rises from pull, since the last top prize", `${ramp}`],
        ["Each pull after", `+${pc(topChance(ramp + 1) - topChance(ramp))} percentage points`],
        [`Pull ${ramp}`, percent(topChance(ramp))],
        ["Always a top prize", `pull ${top.certainAt}`],
      ],
    },
    ...(headliner === null
      ? []
      : [
          {
            head: "Here a top prize is",
            rows: [
              [headliner, percent(top.headliner)],
              ["Treant", percent(1 - top.headliner)],
              ["After a Treant, the next top prize here is", headliner],
            ] satisfies Count[],
          },
        ]),
    ...(featured.length === 0
      ? []
      : [
          {
            head: `Of the ${either(featured)} drawn here`,
            rows: [
              ["Featured figures", percent(RATES.featured)],
              ["The others of that rarity", percent(1 - RATES.featured)],
            ] satisfies Count[],
            note: "Each as likely as the others in its half.",
          },
        ]),
    {
      head: named("mid"),
      rows: [
        ["Of pulls that are not a top prize", percent(mid.chance)],
        [`A pull, while a top prize is ${percent(top.chance)}`, percent((1 - top.chance) * mid.chance)],
        [`${RARITY_NAMES.find((r) => tierOf(r) === "mid")} or better`, `at least 1 in every ${mid.certainAt}`],
      ],
    },
    {
      head: "Seeds",
      rows: [
        [named("filler"), `${s.filler}`],
        [named("mid"), `${s.mid}`],
        ["Top prize", `${s.top}`],
      ],
    },
    {
      head: "Free pull",
      rows: [
        ["One every", `${free.every / 3_600_000} hours`],
        ["Most that wait", `${free.most}`],
      ],
    },
  ];
}

const REVEAL: Record<Tier, number> = { filler: 1.3, mid: 1.9, top: 3.4 };
const FRAME = 1 / 60;

export interface Timeline {
  readonly tell: number;
  readonly starts: readonly number[];
  readonly end: number;
  readonly waits: readonly number[];
}

export function timeline(tiers: readonly Tier[], tell: number): Timeline {
  const starts: number[] = [];
  const waits: number[] = [];
  let at = tell;
  for (const tier of tiers) {
    starts.push(at);
    at += REVEAL[tier];
    if (tier !== "filler" && tiers.length > 1) waits.push(at - FRAME);
  }
  return { tell, starts, end: at, waits };
}

export const ticked = (line: Timeline, t: number, dt: number): number =>
  line.waits.find((w) => t <= w && w < t + dt) ?? t + dt;

export const onward = (line: Timeline, t: number): number => line.starts.find((start) => start > t) ?? line.end;

export type GroveState = "arriving" | "banner" | "sent" | "ceremony" | "end" | "leaving";

export function groveState(at: {
  readonly leaving: boolean;
  readonly sent: boolean;
  readonly dark: number;
  readonly end: number | null;
  readonly t: number;
}): GroveState {
  if (at.leaving) return "leaving";
  if (at.sent) return "sent";
  if (at.dark > 0) return "arriving";
  if (at.end === null) return "banner";
  return at.t < at.end ? "ceremony" : "end";
}

export const takesCommand = (state: GroveState): boolean => state === "banner" || state === "end";

export const pullSpend = (pool: string, n: number): Spend => ({ on: `pull:${pool}:${n}`, price: n * RATES.leaf });

const called = (b: Showing): string => (b.title === b.name ? `${b.name}'s banner` : b.title);
export function bannerLine(shown: readonly Showing[], zone?: string): string | null {
  const [first, ...more] = shown;
  if (!first) return null;
  const line = `${called(first)} is open until ${dayAndTime(first.until, zone)}.`;
  if (more.length === 0) return line;
  return `${line} ${more.length === 1 ? "1 more banner is" : `${whole(more.length)} more banners are`} open too.`;
}
export const closesOn = (until: number, zone?: string): string =>
  `Until ${new Date(until).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: zone })}`;

// What is open and what each pool gives is only ever what Leaf then says.
export const askAgain = (v: PullsView, now: number): boolean =>
  (v.free.waiting < RATES.free.most && now >= v.free.next) ||
  eraAt(now) !== v.era ||
  BANNERS.some(({ id }) => isOpen(id, now) !== v.open.some((b) => b.id === id));
export const asksNow = (v: PullsView | null, now: number, asked: number): boolean =>
  now - asked >= 60_000 && (v === null || askAgain(v, now));

export function dayAndTime(at: number, zone?: string): string {
  const date = new Date(at);
  const day = date.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: zone });
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: zone });
  return `${day}, ${time}`;
}

export const nextFree = (free: PullsView["free"], zone?: string): string | null =>
  free.waiting >= RATES.free.most ? null : `Next free pull: ${dayAndTime(free.next, zone)}`;

export function cannotPull(n: number, leaf: number, open: boolean, shut: string): string | null {
  if (!open) return shut;
  return leaf < n * RATES.leaf ? refusedLine("not_enough_leaf") : null;
}

export interface Offer {
  readonly prize: string;
  readonly rarity: "Dryad" | "Druid";
  readonly price: number;
  readonly owned: boolean;
  readonly enough: boolean;
}

// What a pool gives, by rarity, in the era Leaf's view is of (`prizesOf`): never by the page's own clock.
const poolPrizes = (view: Pick<PullsView, "era">, pool: string): Prizes => prizesOf(catalogOf(view), pool);
export const viewKey = (v: PullsView): string =>
  JSON.stringify([v.era, v.counters, v.seeds, v.free, v.pulls, Object.keys(v.have).length]);

export function bookCount(
  view: Pick<PullsView, "have">,
  book: readonly (readonly [Rarity, readonly string[]])[],
): string {
  const all = book.flatMap(([, list]) => list);
  return `Yours: ${all.filter((prize) => view.have[prize] !== undefined).length} of ${all.length}`;
}

export const clearing = (view: Pick<PullsView, "era">, banner: Showing | null): readonly string[] =>
  banner && banner.person === null ? poolPrizes(view, banner.id).Yggdrasil : poolPrizes(view, GROVE).Treant.slice(0, 3);

export function prizeBook(view: Pick<PullsView, "era">, pool: string): [Rarity, readonly string[]][] {
  const shown = chances(pool !== GROVE);
  const given = poolPrizes(view, pool);
  return RARITY_NAMES.flatMap((rarity): [Rarity, readonly string[]][] =>
    shown[rarity] === 0 ? [] : [[rarity, given[rarity]]],
  );
}

export function offers(view: Pick<PullsView, "have" | "seeds" | "era">): Offer[] {
  const cat = catalogOf(view);
  return forSeeds(cat).flatMap((prize): Offer[] => {
    const rarity = rarityIn(cat, prize);
    if (rarity !== "Dryad" && rarity !== "Druid") return [];
    const price = RATES.exchange[rarity];
    return [{ prize, rarity, price, owned: view.have[prize] !== undefined, enough: view.seeds >= price }];
  });
}

export interface Past {
  readonly prize: string;
  readonly rarity: Rarity;
  readonly pool: string;
  readonly when: string;
  readonly top: string | null;
}

export function past(history: readonly Pulled[], banners: readonly BannerPerson[], zone?: string): Past[] {
  return history.toReversed().flatMap((p) => {
    const rarity = rarityOf(p.prize);
    if (rarity === undefined) return [];
    return [
      {
        prize: p.prize,
        rarity,
        pool: poolName(p.pool, banners),
        when: dayAndTime(p.at, zone),
        top: tierOf(rarity) === "top" ? pityLine(p) : null,
      },
    ];
  });
}
