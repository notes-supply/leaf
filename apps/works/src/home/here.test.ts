/**
 * Taking a home where you stand (`here.ts`), on the test country's one home site beside the capital:
 * what the bar offers on it and off it, for a member with a yard and one with none; the take, by the
 * chooser's own steps; each refusal in the chooser's words; and a home Leaf says you have already.
 */
import { describe, expect, test } from "bun:test";

import { scope } from "@sequoia-leaf/kit/scope.ts";

import { testCountry } from "../../test/country.ts";
import { CountryRegion, type PartsNet } from "../country.ts";
import type { Took } from "./chooser.ts";
import { CHANGED, NO_ANSWER, SHUT } from "./choosing.ts";
import { Here, type HereCard, offerWords } from "./here.ts";
import { type Choice, type Choices, type Claimed, type Homes, refusalWords, type Taking } from "./routes.ts";

const region = testCountry();
const SITE = region.layout.homes(0)[0];
if (SITE === undefined) throw new Error("no home site beside the capital");
/** A tile on the site's land, by its outline: the middle of its box. */
const ON = { x: SITE.x + Math.floor(SITE.w / 2), y: SITE.y + Math.floor(SITE.h / 2) };
const OFF = { x: SITE.x - 40, y: SITE.y - 40 };
/** No far map from Leaf: the sites are named by number. */
const NET: PartsNet = { get: async () => new Response(null, { status: 404 }), after: (_ms, fn) => fn() };

const free: Choice = { site: SITE.n, kind: "home", free: true, holds: true, yours: false };
const chosen = (sites: Choice[], yard = true): Choices => ({ is: "chosen", home: null, yard, sites, move: null });

/** The offer where you stand with Leaf answering as `said` (choices, claims, takes, in turn), and what it did. */
async function here(said: { choices: Choices[]; claims?: Claimed[]; takes?: Taking[] }, yard = true) {
  const asked = { takes: [] as number[], choices: 0 };
  const homes: Homes = {
    choices: async () => {
      asked.choices++;
      return said.choices.shift() ?? chosen([free]);
    },
    claims: async () => said.claims ?? [],
    take: async (site) => {
      asked.takes.push(site);
      return said.takes?.shift() ?? { is: "failed" };
    },
  };
  const did = { settled: [] as (Took | null)[], card: null as HereCard | null };
  const h = new Here({
    homes,
    country: new CountryRegion(NET, region),
    yard,
    life: scope(),
    settled: (land) => void did.settled.push(land),
    card: (c) => {
      did.card = c;
    },
  });
  await h.open(NET);
  return { h, asked, did };
}

describe("taking a home where you stand", () => {
  test("on a free site that holds your yard the bar offers it by name; off it, nothing", async () => {
    const { h } = await here({ choices: [chosen([free])] });
    const offered = h.offerAt(ON.x, ON.y);
    expect(offered?.site.site).toBe(SITE.n);
    expect(offered?.words).toBe(`Make ${offered?.site.name ?? ""} your home`);
    expect(offered?.site.name).toMatch(/^Site \d+$/);
    expect(h.offerAt(OFF.x, OFF.y)).toBeNull();
  });

  test("with no yard at all the offer is to start one there", async () => {
    const { h } = await here({ choices: [chosen([free], false)] }, false);
    expect(h.offerAt(ON.x, ON.y)?.words).toBe("Start your yard here");
    expect(offerWords("Fox Meadow", true)).toBe("Make Fox Meadow your home");
  });

  test("a site somebody holds, one your yard does not fit, or one not offered you is not offered", async () => {
    const held = await here({ choices: [chosen([free])], claims: [{ site: SITE.n, name: "Quillon" }] });
    expect(held.h.offerAt(ON.x, ON.y)).toBeNull();
    const big = await here({ choices: [chosen([{ ...free, holds: false }])] });
    expect(big.h.offerAt(ON.x, ON.y)).toBeNull();
    const none = await here({ choices: [chosen([])] });
    expect(none.h.offerAt(ON.x, ON.y)).toBeNull();
  });

  test("the card is the chooser's for the site; its gold button takes it by the one Leaf call, and the page settles there", async () => {
    const { h, asked, did } = await here({
      choices: [chosen([free])],
      takes: [
        { is: "coming", seconds: 2 },
        { is: "taken", site: SITE.n, town: 0, land: "land-ab12", rev: 1 },
      ],
    });
    h.show(SITE.n);
    expect(did.card?.site.site).toBe(SITE.n);
    expect(did.card?.shown.c.picked).toBe(SITE.n);
    expect(did.card?.shown.marks.get(SITE.n)).toEqual({ is: "free" });
    await h.take();
    expect(asked.takes).toEqual([SITE.n, SITE.n]);
    expect(did.settled).toEqual([{ number: 1, name: "Site 1", shown: null, leaf: "land-ab12" }]);
    expect(did.card).toBeNull();
  });

  test("each refusal is said in the chooser's words on the card, and the site taken a moment ago is offered no more", async () => {
    const refusals: [Taking, string][] = [
      [{ is: "refused", code: "site_taken", message: "Site taken" }, refusalWords("site_taken", "")],
      [{ is: "refused", code: "site_taken", message: "Your yard changed" }, CHANGED],
      [
        { is: "refused", code: "does_not_hold", message: "Clay Bank does not fit on that site" },
        "Clay Bank does not fit on this site.",
      ],
      [{ is: "refused", code: "town_not_open", message: "" }, refusalWords("town_not_open", "")],
      [{ is: "refused", code: "not_offered", message: "" }, refusalWords("not_offered", "")],
      [{ is: "failed" }, NO_ANSWER],
      [{ is: "shut" }, SHUT],
    ];
    for (const [answer, words] of refusals) {
      const gone = answer.is === "refused" && answer.code === "site_taken" && answer.message === "Site taken";
      // Asked again after a refusal, Leaf says the site is somebody's where it was taken a moment ago.
      const again = chosen([{ ...free, free: !gone }]);
      // oxlint-disable-next-line no-await-in-loop -- one page at a time
      const { h, did } = await here({ choices: [chosen([free]), again], takes: [answer] });
      h.show(SITE.n);
      // oxlint-disable-next-line no-await-in-loop -- as above
      await h.take();
      expect(did.settled).toEqual([]);
      expect(did.card?.shown.c.said).toBe(words);
      if (gone) expect(h.offerAt(ON.x, ON.y)).toBeNull();
      // Still standing on the site, its card stays up with what it says.
      expect(did.card?.shown.c.said).toBe(words);
    }
  });

  test("Leaf says you have a home already: the page opens again, by the square", async () => {
    const { h, did } = await here({
      choices: [chosen([free])],
      takes: [{ is: "refused", code: "has_home", message: "" }],
    });
    h.show(SITE.n);
    await h.take();
    expect(did.settled).toEqual([null]);
  });
});
