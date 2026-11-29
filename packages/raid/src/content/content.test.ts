import { describe, expect, test } from "bun:test";

import { CASTS } from "../fight/abilities.ts";
import { COLS, HOME_ROWS } from "../hex.ts";
import type { Carrier } from "../party.ts";
import { BOON_IDS, boonIn, boonText, giftOf, isBoonId } from "./boons.ts";
import { available, catalogAt } from "./catalog.ts";
import {
  abilityText,
  BOSS_IDS,
  FIGURE_IDS,
  type FigureId,
  figureIn,
  GROOTER_IDS,
  specOf,
  SUMMON_IDS,
  type Tier,
  TIERS,
  traitsOf,
  TROUBLE_IDS,
  type UnitKind,
} from "./figures.ts";
import {
  COMPONENT_IDS,
  drawnComponents,
  EMBLEM_IDS,
  emblemTrait,
  FINISHED_IDS,
  halvesOf,
  HOLDS,
  isEmblemId,
  type ItemId,
  itemIn,
  itemName,
  itemQuip,
  itemStats,
  itemText,
} from "./items.ts";
import { MEMBER_IDS } from "./members.ts";
import { combine, holdItem } from "./recipes.ts";
import { eraOf, LAST_ERA, LEGACY_ERA, RELEASES } from "./releases.ts";

/** Everyone's figures of a tier, as the carousel would ring them, in an era (the tests' own, `LEGACY_ERA`, unless said). */
const figuresOfTier = (tier: Tier, cat = catalogAt(LEGACY_ERA)): readonly FigureId[] =>
  available(cat, { for: "carousel", tier });
import { CAT } from "../testkit.ts";
import { BOSS_ROOMS, ECONOMY, MAX_LEVEL, ROOMS, sellPrice, STALL_ODDS, TRAILS, VERSUS, worth } from "./rooms.ts";
import { CALLINGS, KINS, stepFor, TRAIT_IDS, traitIn, traitText } from "./traits.ts";

const EVERYONE: readonly UnitKind[] = [...FIGURE_IDS, ...MEMBER_IDS, ...SUMMON_IDS, ...TROUBLE_IDS];
/** The catalogue with every release open: every figure, trait, item and boon there is. */
const EVERY = catalogAt(LAST_ERA);
/** A Worm (a Burrow and a Sneak) holding these. */
const worm = (items: ItemId[]): Carrier => ({ kind: "worm", items });
/** The mean health of a tier's figures. */
const mean = (tier: 1 | 2 | 3 | 4 | 5, cat = CAT): number => {
  const list = figuresOfTier(tier, cat);
  return list.reduce((sum, id) => sum + figureIn(cat, id).hp, 0) / list.length;
};

describe("the roster", () => {
  test("every era's set is twenty-nine figures, 7, 7, 6, 5, 4, besides an open banner's headliner; every class has one at 1 or 2 acorns and one at 3 to 5", () => {
    expect(FIGURE_IDS.length).toBe(46);
    // From the era live when eras came in: the base's own, before Seqwawa, is live at no moment.
    for (const r of RELEASES.filter((each) => eraOf(each.id) >= LEGACY_ERA)) {
      const cat = catalogAt(eraOf(r.id));
      const set = available(cat, { for: "regular" }).filter((id) => figureIn(cat, id).access === "shared");
      expect([r.id, TIERS.map((tier) => set.filter((id) => figureIn(cat, id).tier === tier).length)]).toEqual([
        r.id,
        [7, 7, 6, 5, 4],
      ]);
      const short = CALLINGS.filter((c) => cat.ids.traits.includes(c)).filter((calling) => {
        const tiers = set.filter((id) => traitsOf(cat, id).includes(calling)).map((id) => figureIn(cat, id).tier);
        return !tiers.some((t) => t <= 2) || !tiers.some((t) => t >= 3);
      });
      expect([r.id, short]).toEqual([r.id, []]);
    }
    // Every figure is still in the catalogue: the pulls, the exchange and own-figure raids have the retired.
    expect(TIERS.map((tier) => EVERY.order.filter((id) => figureIn(EVERY, id).tier === tier).length)).toEqual([
      10, 9, 10, 9, 10,
    ]);
  });
  test("everyone has a name of their own; the Commodore's four grooters are one figure", () => {
    const specs = new Set(EVERYONE.map((kind) => specOf(EVERY, kind)));
    const names = [...specs].map((spec) => spec.name);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(GROOTER_IDS.map((k) => specOf(EVERY, k))).size).toBe(1);
  });
  test("every kin has four members, on at least three tiers, starting cheap", () => {
    // Graid is the five named after the guild's raids, a kin as a third trait for four of them.
    // Crab has six from Groot Night; Grooter three and the Commodore, with no two-acorn figure, so
    // that its cracking is not on in the first rooms. Gnome six from Penguin Month, its steps still at 2 and 4.
    // Up The Tree: Canopy five, Leetanns among them; Feather five with Unc.
    const many: Readonly<Partial<Record<string, number>>> = { crab: 6, grooter: 3, gnome: 6, canopy: 5, feather: 5 };
    // LHZ is a kin only as a third trait, for those who wore its number.
    for (const kin of KINS.filter((k) => k !== "graid" && k !== "lhz")) {
      const members = FIGURE_IDS.filter((id) => figureIn(EVERY, id).kin === kin);
      expect([kin, members.length]).toEqual([kin, many[kin] ?? 4]);
      expect(new Set(members.map((id) => figureIn(EVERY, id).tier)).size).toBeGreaterThanOrEqual(3);
      // The two cheapest tiers each have one, so any kin can be started from the first rooms.
      expect(members.some((id) => figureIn(EVERY, id).tier === 1)).toBe(true);
      if (kin !== "grooter") expect(members.some((id) => figureIn(EVERY, id).tier === 2)).toBe(true);
    }
    // In the tests' own era, before Groot Night, every kin had four.
    for (const kin of CAT.ids.traits.filter((k) => KINS.some((x) => x === k) && k !== "graid"))
      expect(available(CAT, { for: "regular" }).filter((id) => figureIn(CAT, id).kin === kin).length).toBe(4);
  });
  test("every calling has four to seven members across the tiers, enough for its top step", () => {
    for (const calling of CALLINGS) {
      const members = FIGURE_IDS.filter((id) => traitsOf(EVERY, id).includes(calling));
      expect(members.length).toBeGreaterThanOrEqual(4);
      // Bulwark has nine with Clutch, Dibs and Flop; Slinger nine with Larp, Ace and Unc (its third step is six); Fang seven with Leetanns.
      const most: Readonly<Partial<Record<string, number>>> = { bulwark: 9, slinger: 9, fang: 7 };
      expect(members.length).toBeLessThanOrEqual(most[calling] ?? 7);
      expect(new Set(members.map((id) => figureIn(EVERY, id).tier)).size).toBeGreaterThanOrEqual(3);
      // Fang's top step is reachable again: Munch is the sixth, since Orphion left it for Sage.
      expect(members.length).toBeGreaterThanOrEqual(traitIn(EVERY, calling).steps.at(-1) ?? 0);
    }
    expect(FIGURE_IDS.filter((id) => traitsOf(EVERY, id).includes("chorus"))).toEqual([
      "finch",
      "kettle",
      "drizzlefrog",
      "crab31",
      "pomp",
      "vi",
    ]);
  });
  test("only the dearest carry a third trait, and the Graid figures, three Chorus, Larp's Huddle and Vi's LHZ; nobody more than three", () => {
    for (const id of FIGURE_IDS) {
      const { extra, tier } = figureIn(EVERY, id);
      if (extra.length > 0 && tier < 5) expect([["graid"], ["chorus"], ["huddle"], ["lhz"]]).toContainEqual([...extra]);
      expect(traitsOf(EVERY, id).length).toBeLessThanOrEqual(3);
    }
  });
  test("Graid is the five named after the guild's raids: Worm, Moth, Rock, Greg and Orphion", () => {
    expect(FIGURE_IDS.filter((id) => traitsOf(EVERY, id).includes("graid"))).toEqual([
      "moth",
      "worm",
      "rock",
      "greg",
      "whitefox",
    ]);
    expect(traitsOf(CAT, "greg")).toEqual(["graid", "bulwark", "greg"]);
    expect(traitsOf(CAT, "whitefox")).toEqual(["mist", "sage", "graid"]);
    expect(traitsOf(CAT, "seqwawa")).toEqual(["moss", "mender", "rooted"]);
    expect(FIGURE_IDS.filter((id) => traitsOf(EVERY, id).includes("moss"))).toEqual([
      "mossmote",
      "slug",
      "leafling",
      "seqwawa",
    ]);
  });
  test("dearer figures are sturdier, tier by tier", () => {
    for (const cat of [CAT, EVERY])
      for (const tier of [2, 3, 4, 5] as const) {
        const below = tier === 2 ? 1 : tier === 3 ? 2 : tier === 4 ? 3 : 4;
        expect(mean(tier, cat)).toBeGreaterThan(mean(below, cat));
      }
  });
  test("everyone with a mana bar has an ability to spend it on, and a sentence for it with no gaps", () => {
    for (const kind of EVERYONE) {
      const spec = specOf(EVERY, kind);
      if (spec.mana[1] > 0) {
        expect(CASTS[kind]).toBeDefined();
        expect(spec.ability).not.toBeNull();
        expect(spec.mana[0]).toBeLessThan(spec.mana[1]);
      }
      for (const stars of [1, 2, 3] as const) {
        const text = abilityText(EVERY, kind, stars);
        expect(text).not.toContain("{");
        if (spec.ability) expect(text.length).toBeGreaterThan(10);
      }
      expect(spec.quip.length).toBeGreaterThan(3);
    }
  });
  test("an ability's numbers never get worse with stars", () => {
    for (const kind of EVERYONE) {
      for (const [a, b, c] of Object.values(specOf(EVERY, kind).ability?.n ?? {})) {
        expect(b).toBeGreaterThanOrEqual(a);
        expect(c).toBeGreaterThanOrEqual(b);
      }
    }
  });
  test("bosses and trouble are not for sale", () => {
    const forSale: readonly string[] = FIGURE_IDS;
    for (const id of TROUBLE_IDS) expect(forSale).not.toContain(id);
    expect(BOSS_IDS).toContain("bigcrab");
    expect(specOf(CAT, "bigcrab").name).toBe("The Crab Nobody Counted");
  });
});

describe("traits", () => {
  test("there are twelve kins and seven callings: Grooter and Chorus from Groot Night, Huddle and LHZ from Penguin Month, Canopy from Up The Tree", () => {
    expect(KINS.length).toBe(12);
    expect(CALLINGS.length).toBe(7);
    expect(CAT.ids.traits).not.toContain("grooter");
    expect(CAT.ids.traits).not.toContain("chorus");
  });
  test("each has a sentence for every step, with no gaps, and numbers for every step", () => {
    for (const cat of [CAT, EVERY])
      for (const id of cat.ids.traits) {
        const spec = traitIn(cat, id);
        expect(spec.text.length).toBe(spec.steps.length);
        for (const list of Object.values(spec.n)) expect(list.length).toBe(spec.steps.length);
        for (let step = 1; step <= spec.steps.length; step++) expect(traitText(cat, id, step)).not.toContain("{");
      }
    expect(TRAIT_IDS.every((id) => EVERY.traits[id] !== undefined)).toBe(true);
  });
  test("a step switches on at its count", () => {
    expect(stepFor(CAT, "ember", 1)).toBe(0);
    expect(stepFor(CAT, "ember", 2)).toBe(1);
    expect(stepFor(CAT, "ember", 3)).toBe(1);
    expect(stepFor(CAT, "ember", 4)).toBe(2);
    expect(stepFor(CAT, "bulwark", 6)).toBe(3);
    expect(stepFor(CAT, "greg", 1)).toBe(1);
    expect([1, 2, 3, 4, 5].map((n) => stepFor(CAT, "graid", n))).toEqual([0, 1, 2, 2, 3]);
    expect([1, 2, 3, 4].map((n) => stepFor(CAT, "moss", n))).toEqual([0, 1, 2, 3]);
    expect([1, 2, 3, 4].map((n) => stepFor(CAT, "mender", n))).toEqual([0, 1, 2, 3]);
  });
});

describe("items", () => {
  test("five components make fifteen things, one for every pair; the Knife makes a class emblem with each, and with itself An Extra Chair", () => {
    expect(COMPONENT_IDS.length).toBe(6);
    expect(drawnComponents(EVERY)).toEqual(CAT.ids.components);
    expect(FINISHED_IDS.length).toBe(15);
    const made = new Set<string>();
    for (const a of CAT.ids.components) {
      for (const b of CAT.ids.components) {
        expect(combine(CAT, a, b)).toEqual(combine(CAT, b, a));
        made.add(combine(CAT, a, b)?.id ?? "nothing");
      }
    }
    expect(made.size).toBe(15);
    const knife = CAT.ids.components.map((c) => combine(EVERY, "knife", c));
    expect(
      knife.map((m) => [m?.id, m?.gives === "item" && isEmblemId(m.id) ? emblemTrait(EVERY, m.id) : null]),
    ).toEqual([
      ["woodentooth", "fang"],
      ["woodensling", "slinger"],
      ["woodenspectacles", "sage"],
      ["woodenbuckler", "bulwark"],
      ["woodenspoon", "mender"],
    ]);
    // Each keeps its component's stat, and has none of its own.
    for (const c of CAT.ids.components) {
      const m = combine(EVERY, "knife", c);
      if (m?.gives === "item") expect(itemStats(EVERY, m.id)).toEqual(itemIn(EVERY, c).stats);
    }
    expect(combine(EVERY, "knife", "knife")).toEqual({ gives: "boon", id: "extrachair" });
    expect(combine(catalogAt(eraOf("groot-night")), "thorn", "knife")).toBeNull();
  });
  test("each component is a single stat, but the Knife, which has none", () => {
    expect(itemStats(EVERY, "knife")).toEqual({ attack: 0, speed: 0, power: 0, armour: 0, ward: 0, health: 0 });
    for (const id of CAT.ids.components) {
      const s = itemIn(CAT, id).stats;
      const kinds = [s.attack, s.speed, s.power, s.armour + s.ward, s.health].filter((n) => n > 0);
      expect(kinds.length).toBe(1);
    }
  });
  test("a finished item has both halves' stats and a sentence with no gaps", () => {
    for (const id of FINISHED_IDS) {
      const [a, b] = halvesOf(CAT, id);
      const whole = itemStats(CAT, id);
      expect(whole.attack).toBe(itemIn(CAT, a).stats.attack + itemIn(CAT, b).stats.attack);
      expect(whole.health).toBe(itemIn(CAT, a).stats.health + itemIn(CAT, b).stats.health);
      expect(whole.armour).toBe(itemIn(CAT, a).stats.armour + itemIn(CAT, b).stats.armour);
      expect(itemText(CAT, id)).not.toContain("{");
    }
    const names = FINISHED_IDS.map((id) => itemName(CAT, id));
    expect(new Set(names).size).toBe(15);
  });
  test("a second component forges with the first; a third thing takes a free place; a fourth is refused", () => {
    expect(holdItem(CAT, worm([]), "thorn")).toEqual({ held: ["thorn"], made: null, forged: null, with: null });
    expect(holdItem(CAT, worm(["thorn"]), "plume")).toEqual({
      held: ["wasptail"],
      made: { gives: "item", id: "wasptail" },
      forged: "wasptail",
      with: "thorn",
    });
    expect(holdItem(CAT, worm(["wasptail", "stump"]), "bark")).toMatchObject({ held: ["wasptail", "stump", "bark"] });
    // Full of finished things: nothing more fits.
    expect(holdItem(CAT, worm(["wasptail", "stump", "hoard"]), "bark")).toEqual({ refused: "hands_full" });
    // Full, but one is a loose component: another component still forges with it.
    expect(holdItem(CAT, worm(["wasptail", "stump", "bark"]), "bark")).toMatchObject({
      held: ["wasptail", "stump", "stump"],
    });
    expect(holdItem(CAT, worm(["wasptail", "stump", "bark"]), "hoard")).toEqual({ refused: "hands_full" });
    expect(HOLDS).toBe(3);
  });
  test("an emblem takes a place of its own and never forges: components still pair up around it", () => {
    expect(holdItem(CAT, worm([]), "crabcharm")).toEqual({ held: ["crabcharm"], made: null, forged: null, with: null });
    expect(holdItem(CAT, worm(["crabcharm"]), "thorn")).toEqual({
      held: ["crabcharm", "thorn"],
      made: null,
      forged: null,
      with: null,
    });
    expect(holdItem(CAT, worm(["crabcharm", "thorn"]), "plume")).toEqual({
      held: ["crabcharm", "wasptail"],
      made: { gives: "item", id: "wasptail" },
      forged: "wasptail",
      with: "thorn",
    });
    expect(holdItem(CAT, worm(["thorn"]), "crabcharm")).toEqual({
      held: ["thorn", "crabcharm"],
      made: null,
      forged: null,
      with: null,
    });
    expect(holdItem(CAT, worm(["crabcharm", "wasptail", "stump"]), "mistcharm")).toEqual({ refused: "hands_full" });
    expect(holdItem(CAT, worm(["crabcharm", "wasptail", "thorn"]), "plume")).toMatchObject({
      held: ["crabcharm", "wasptail", "wasptail"],
    });
  });
  test("an emblem is refused by a figure that carries its kin already, by its own kin or the same emblem", () => {
    expect(holdItem(CAT, worm([]), "burrowcharm")).toEqual({ refused: "already_kin" });
    expect(holdItem(CAT, worm(["crabcharm"]), "crabcharm")).toEqual({ refused: "already_kin" });
    // A Worm's calling is not a kin: any other emblem is held.
    expect(holdItem(CAT, worm(["crabcharm"]), "feathercharm")).toMatchObject({ held: ["crabcharm", "feathercharm"] });
    // Refused for the kin even with no place left.
    expect(holdItem(CAT, worm(["wasptail", "stump", "hoard"]), "burrowcharm")).toEqual({ refused: "already_kin" });
  });
  test("an emblem adds no stats until Groot Night, and 10% health from it; it is named and quipped as the charm that gives it", () => {
    for (const cat of [CAT, EVERY])
      for (const id of cat.ids.emblems.flatMap((e) => (isBoonId(e) ? [e] : []))) {
        const health = cat === CAT ? 0 : 10;
        expect(itemStats(cat, id)).toEqual({ attack: 0, speed: 0, power: 0, armour: 0, ward: 0, health });
        expect(itemName(cat, id)).toBe(boonIn(cat, id).name);
        expect(itemQuip(cat, id)).toBe(boonIn(cat, id).quip);
        expect(itemText(cat, id)).toContain(traitIn(cat, emblemTrait(cat, id)).name);
        expect(boonIn(cat, id).text.includes("+10% health")).toBe(health > 0);
      }
  });
});

describe("boons", () => {
  test("there are about twenty, with a charm for every kin, each giving the emblem of its own id", () => {
    expect(BOON_IDS.length).toBeGreaterThanOrEqual(16);
    expect(BOON_IDS.length).toBeLessThanOrEqual(28);
    // Every emblem but those the Knife makes, which no charm gives.
    const charmed = EMBLEM_IDS.flatMap((id) => (isBoonId(id) && itemIn(EVERY, id).made === undefined ? [id] : []));
    expect(charmed.length).toBe(EMBLEM_IDS.filter((id) => itemIn(EVERY, id).made === undefined).length);
    expect(BOON_IDS.filter((id) => boonIn(EVERY, id).sort === "charm")).toEqual([...charmed]);
    expect(BOON_IDS.flatMap((id) => giftOf(EVERY, id))).toEqual([...charmed]);
    // Every kin but Graid in the tests' own era; Graid's comes with Groot Night, with Grooter's and two classes'.
    for (const kin of KINS) {
      const emblems = (cat: typeof CAT) => cat.ids.emblems.filter((id) => emblemTrait(cat, id) === kin);
      expect([kin, emblems(EVERY).length]).toEqual([kin, 1]);
      if (CAT.traits[kin]) expect([kin, emblems(CAT).length]).toEqual([kin, kin === "graid" ? 0 : 1]);
    }
    expect(
      EVERY.ids.emblems
        .filter(isBoonId)
        .map((id) => emblemTrait(EVERY, id))
        .filter((t) => CALLINGS.some((c) => c === t)),
    ).toEqual(["chorus", "sneak"]);
    for (const id of BOON_IDS) expect(boonText(EVERY, id)).not.toContain("{");
  });
});

describe("the run's tables", () => {
  test("fifteen rooms: three wings of five, each ending in a boss, in the order planned", () => {
    expect(ROOMS.map((r) => r.kind[0]).join("")).toBe("ttssbstssbsstsb");
    expect(ROOMS.map((r) => r.wing)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
    expect(BOSS_ROOMS).toEqual([4, 9, 14]);
    expect(ROOMS[14]?.plans[0]?.party.some(([kind]) => kind === "bigcrab")).toBe(true);
  });
  test("trouble stands on seats of its own half, nobody on the same one, on every trail", () => {
    for (const room of ROOMS) {
      if (room.kind === "spar") {
        expect(room.spar).not.toBeNull();
        continue;
      }
      expect(room.plans.length).toBeGreaterThan(0);
      for (const plan of room.plans) {
        for (let trail = 0; trail < TRAILS.length; trail++) {
          const there = plan.party.filter(([, , , , from]) => (from ?? 0) <= trail);
          expect(there.length).toBeGreaterThan(0);
          const seats = there.map(([, , col, row]) => row * COLS + col);
          expect(new Set(seats).size).toBe(seats.length);
          for (const [, , col, row] of there) {
            expect(col).toBeGreaterThanOrEqual(0);
            expect(col).toBeLessThan(COLS);
            expect(row).toBeGreaterThanOrEqual(0);
            expect(row).toBeLessThan(HOME_ROWS);
          }
        }
      }
    }
  });
  test("later trails never have less in a room", () => {
    for (const room of ROOMS) {
      for (const plan of room.plans) {
        const count = (trail: number): number => plan.party.filter(([, , , , from]) => (from ?? 0) <= trail).length;
        expect(count(1)).toBeGreaterThanOrEqual(count(0));
        expect(count(2)).toBeGreaterThanOrEqual(count(1));
      }
    }
    for (let i = 1; i < TRAILS.length; i++) {
      expect(TRAILS[i]?.spent ?? 0).toBeGreaterThan(TRAILS[i - 1]?.spent ?? 0);
      expect(TRAILS[i]?.boss ?? 0).toBeGreaterThan(TRAILS[i - 1]?.boss ?? 0);
      expect(TRAILS[i]?.pays ?? 0).toBeGreaterThan(TRAILS[i - 1]?.pays ?? 0);
    }
  });
  test("the stall's odds add up, start with only the cheapest, and keep the dearest rare", () => {
    expect(STALL_ODDS.length).toBe(MAX_LEVEL);
    expect(MAX_LEVEL).toBe(8);
    for (const odds of STALL_ODDS) expect(odds.reduce((a, b) => a + b, 0)).toBe(100);
    expect(STALL_ODDS[0]).toEqual([100, 0, 0, 0, 0]);
    STALL_ODDS.forEach((odds, i) => {
      if (i + 1 < 6) expect(odds[4]).toBe(0);
      expect(odds[4]).toBeLessThanOrEqual(10);
    });
  });
  test("selling gives back the price at one star and a little less for merged ones", () => {
    for (const tier of TIERS) {
      expect(sellPrice(tier, 1)).toBe(tier);
      expect(sellPrice(tier, 2)).toBe(worth(tier, 2) - 1);
      expect(sellPrice(tier, 3)).toBe(worth(tier, 3) - 2);
    }
  });
  test("a loss can never cost more than seven", () => {
    expect(ECONOMY.lossMost).toBe(7);
    expect(ECONOMY.lossBase).toBe(2);
    expect(ECONOMY.resolve).toBe(20);
  });
  test("versus's stages 1 to 3 are the wings a live table numbers its rounds by, and each after is five rooms", () => {
    const wings = [1, 2, 3].map((wing) => ROOMS.findIndex((r) => r.wing === wing));
    const starts: number[] = VERSUS.stages.map((s) => s.from);
    const stages: number[] = VERSUS.stages.map((s) => s.stage);
    expect(starts.slice(0, 3)).toEqual(wings);
    expect(starts).toEqual(stages.map((_, i) => i * 5));
    expect(stages).toEqual(stages.map((_, i) => i + 1));
  });
});
