import { describe, expect, test } from "bun:test";

import { partPath, STARTER } from "@sequoia-leaf/country";
import { openRegion, type PlanBase, stretchBytes, type TileBox, townBytes } from "@sequoia-leaf/land";

import { AGAIN_MS, askAhead, CountryRegion, fetchPart, openCountry, type PartsNet } from "../src/country.ts";

/**
 * Leaf as the page sees it: an answer for each path, taken in turn (the last again once the others
 * are used up), and each path asked written down; waits are written down and pass at once.
 */
function standIn(answers: Readonly<Record<string, readonly (() => Response)[]>>) {
  const asked: string[] = [];
  const waits: number[] = [];
  const net: PartsNet = {
    get: (path) => {
      const turn = asked.filter((p) => p === path).length;
      asked.push(path);
      const said = answers[path] ?? [() => new Response(null, { status: 404 })];
      const answer = said[Math.min(turn, said.length - 1)];
      // As fetch does, a failure is a promise that rejects.
      return answer === undefined ? Promise.reject(new Error("no answer")) : Promise.resolve().then(answer);
    },
    after: (ms, fn) => {
      waits.push(ms);
      queueMicrotask(fn);
    },
  };
  return { net, asked, waits };
}

const bytes =
  (...b: number[]) =>
  () =>
    new Response(new Uint8Array(b), { status: 200 });
const coming = (seconds: number) => () =>
  new Response(JSON.stringify({ code: "plan_part_coming" }), { status: 202, headers: { "retry-after": `${seconds}` } });
const none = () => new Response(null, { status: 404 });
const down = () => {
  throw new Error("no answer");
};
/** An answer whose head comes and whose body breaks off. */
const cutOff = () =>
  new Response(
    new ReadableStream({
      start(c) {
        c.error(new Error("cut off"));
      },
    }),
    { status: 200 },
  );

describe("a part of the country's plan, fetched from Leaf", () => {
  test("comes at once when Leaf has it kept", async () => {
    const leaf = standIn({ [partPath("town-2")]: [bytes(1, 2, 3)] });
    expect(await fetchPart(leaf.net, "town-2")).toEqual(new Uint8Array([1, 2, 3]));
    expect(leaf.asked).toEqual([partPath("town-2")]);
    expect(leaf.waits).toEqual([]);
  });

  test("not ready yet, is asked again after the seconds Leaf says, until it comes", async () => {
    const leaf = standIn({ [partPath("base")]: [coming(12), coming(3), bytes(9)] });
    expect(await fetchPart(leaf.net, "base")).toEqual(new Uint8Array([9]));
    expect(leaf.asked).toEqual([partPath("base"), partPath("base"), partPath("base")]);
    expect(leaf.waits).toEqual([12_000, 3_000]);
  });

  test("with no answer, is asked again at once, then after a while; one Leaf has none of, never", async () => {
    const leaf = standIn({ [partPath("waters")]: [down, down, bytes(7)], [partPath("stretch-1-2")]: [none] });
    expect(await fetchPart(leaf.net, "waters")).toEqual(new Uint8Array([7]));
    expect(leaf.waits).toEqual([AGAIN_MS]);
    expect(await fetchPart(leaf.net, "stretch-1-2")).toBeNull();
    expect(leaf.asked.filter((p) => p === partPath("stretch-1-2"))).toEqual([partPath("stretch-1-2")]);
  });

  test("the page's country is opened once, whoever wants it (the yard's countryside, the home chooser while it comes); one that did not open is asked again", async () => {
    // Leaf has neither the waters nor the base: the country does not open.
    const leaf = standIn({ [partPath("waters")]: [none, none], [partPath("base")]: [none, none] });
    const [a, b] = await Promise.all([openCountry(leaf.net), openCountry(leaf.net)]);
    expect([a, b, leaf.asked.filter((p) => p === partPath("waters")).length]).toEqual([null, null, 1]);
    // Wanted again later: asked again, as one that did not open.
    expect(await openCountry(leaf.net)).toBeNull();
    expect(leaf.asked.filter((p) => p === partPath("waters")).length).toBe(2);
  });

  test("whose body breaks off, is asked again as one that never came: at once, then after a while", async () => {
    const leaf = standIn({ [partPath("town-1")]: [cutOff, cutOff, bytes(4, 5)] });
    expect(await fetchPart(leaf.net, "town-1")).toEqual(new Uint8Array([4, 5]));
    expect(leaf.waits).toEqual([AGAIN_MS]);
  });
});

/** A region of the starter land with a plan of one made-up town and no roads: no part of it worked out. */
const BASE: PlanBase = {
  towns: [{ id: 0, x: 32768, y: 32768, kind: "metropolis", ground: 500, home: 2500, square: [12, 8] }],
  roads: [],
};

describe("the country's region on the page", () => {
  test("asks for each part over the land wanted once, takes each in, and says which land it changed", async () => {
    const leaf = standIn({
      [partPath("town-0")]: [bytes(...townBytes({ town: 0, lanes: [], cuts: [] }))],
      [partPath("stretch-8-8")]: [coming(2), bytes(...stretchBytes({ i: 8, j: 8, cuts: [] }))],
      [partPath("stretch-7-8")]: [bytes(...stretchBytes({ i: 7, j: 8, cuts: [] }))],
      // The box lies south of these two: a site of theirs may reach into it.
      [partPath("stretch-7-7")]: [bytes(...stretchBytes({ i: 7, j: 7, cuts: [] }))],
      [partPath("stretch-8-7")]: [bytes(...stretchBytes({ i: 8, j: 7, cuts: [] }))],
    });
    const country = new CountryRegion(leaf.net, openRegion(STARTER, 14, { base: BASE, works: false }));
    const changed: TileBox[] = [];
    country.came((box) => changed.push(box));
    // Past the town's home reach at its north-west corner (2,528 tiles from its square): a stretch's site may lie there.
    const box = { x0: 30980, y0: 30980, x1: 31200, y1: 31200 };
    expect(country.want(box)).toBe(false);
    expect(country.want(box)).toBe(false);
    for (let k = 0; k < 20 && (changed.length < 5 || country.taking); k++) {
      // oxlint-disable-next-line no-await-in-loop -- a frame at a time, as the page takes parts in.
      await Bun.sleep(1);
      country.work(50);
    }
    expect(leaf.asked.toSorted()).toEqual(
      [
        partPath("stretch-7-7"),
        partPath("stretch-8-7"),
        partPath("stretch-7-8"),
        partPath("stretch-8-8"),
        partPath("stretch-8-8"),
        partPath("town-0"),
      ].toSorted(),
    );
    expect(leaf.waits).toEqual([2_000]);
    expect(changed).toContainEqual({ x0: 28672, y0: 32768, x1: 32768, y1: 36864 });
    expect(changed).toContainEqual({ x0: 32768, y0: 32768, x1: 36864, y1: 36864 });
    expect(changed).toContainEqual({ x0: 32768 - 2700, y0: 32768 - 2700, x1: 32768 + 2700, y1: 32768 + 2700 });
    expect(country.want(box)).toBe(true);
    expect(leaf.asked.length).toBe(6);
  });

  test("a part Leaf had none of is not asked for again as it is wanted, till the region is told to ask again (a yard whose land outside has not come in)", async () => {
    const leaf = standIn({ [partPath("town-0")]: [none, bytes(...townBytes({ town: 0, lanes: [], cuts: [] }))] });
    const country = new CountryRegion(leaf.net, openRegion(STARTER, 14, { base: BASE, works: false }));
    const box = { x0: 32000, y0: 32800, x1: 33000, y1: 33000 };
    const asked = () => leaf.asked.filter((p) => p === partPath("town-0")).length;
    country.wantTowns(box);
    await Bun.sleep(1);
    country.wantTowns(box);
    await Bun.sleep(1);
    expect(asked()).toBe(1);
    country.askAgain();
    expect(country.wantTowns(box)).toBe(false);
    for (let k = 0; k < 20 && !country.wantTowns(box); k++) {
      // oxlint-disable-next-line no-await-in-loop -- a frame at a time, as the page takes parts in.
      await Bun.sleep(1);
      country.work(50);
    }
    expect([asked(), country.wantTowns(box)]).toEqual([2, true]);
  });

  test("asks for no stretch over a box among one town's home sites: no stretch's site lies within a town's home reach", async () => {
    const leaf = standIn({ [partPath("town-0")]: [bytes(...townBytes({ town: 0, lanes: [], cuts: [] }))] });
    const country = new CountryRegion(leaf.net, openRegion(STARTER, 14, { base: BASE, works: false }));
    // A phone's near view and the land round it, 600 tiles from the capital's square: well inside its 2,500.
    const box = { x0: 32000, y0: 33200, x1: 32300, y1: 33500 };
    expect(country.want(box)).toBe(false);
    for (let k = 0; k < 20 && !country.want(box); k++) {
      // oxlint-disable-next-line no-await-in-loop -- a frame at a time, as the page takes parts in.
      await Bun.sleep(1);
      country.work(50);
    }
    // Only the town's part, and then the land is in: the view is drawn whole without a stretch.
    expect([leaf.asked, country.want(box)]).toEqual([[partPath("town-0")], true]);
  });

  test("a town's part asked for ahead, before the region is open, is the region's own asking: asked once, taken in when the region wants it", async () => {
    const leaf = standIn({ [partPath("town-0")]: [bytes(...townBytes({ town: 0, lanes: [], cuts: [] }))] });
    // As a yard's site is known, while the waters are still coming: the town's part asked for at once.
    askAhead(leaf.net, "town-0");
    await Bun.sleep(1);
    expect(leaf.asked).toEqual([partPath("town-0")]);
    // The region opens and wants the land round the yard: no second asking, and the part is in.
    const country = new CountryRegion(leaf.net, openRegion(STARTER, 14, { base: BASE, works: false }));
    const box = { x0: 32000, y0: 33200, x1: 32300, y1: 33500 };
    for (let k = 0; k < 20 && !country.want(box); k++) {
      // oxlint-disable-next-line no-await-in-loop -- a frame at a time, as the page takes parts in.
      await Bun.sleep(1);
      country.work(50);
    }
    expect([leaf.asked, country.want(box)]).toEqual([[partPath("town-0")], true]);
  });

  test("asks for no stretch over a box wider than two stretches: that is the far map's", () => {
    const leaf = standIn({});
    const country = new CountryRegion(leaf.net, openRegion(STARTER, 14, { base: BASE, works: false }));
    expect(country.want({ x0: 0, y0: 0, x1: 20000, y1: 20000 })).toBe(true);
    expect(leaf.asked).toEqual([]);
  });
});
