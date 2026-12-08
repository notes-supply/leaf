/**
 * Stills through Leaf's routes (`src/country/stills.ts`, `docs/COUNTRY.md` 8 and 11): a site's still
 * is what a visit's read of the same yard gives at the same revision, and asking for it neither
 * catches the yard up nor writes it; asked again with its tag in hand, it is `304`, until the
 * yard is changed; several at once; a site with no claim; and shut, none of it.
 */
import { describe, expect, it } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";

import { STILL_FRESH_MS, TAG } from "../src/country/stills.ts";
import { alice, bob, countryLeaves, jsonOf, keep, onNow } from "./country-leaf.ts";
import { A, B, C, SMALL } from "./country-sites.ts";

const { leafWith } = countryLeaves();
type Leaf = ReturnType<typeof leafWith>;

/** The works state stored for a player: its revision, text, when it is due and when it was written. */
const stored = async ({ leaf }: Leaf, player: string) =>
  (
    await leaf.query<{ rev: number; state: string; due_at: number | null; updated_at: number }>(
      (sql) =>
        sql`SELECT rev, state, due_at, updated_at FROM play_state WHERE player_id = ${player} AND game = 'works'`,
    )
  )[0];

/** A tile of Alice's yard plot on her home's land with nothing on it or under it, away from the depot. */
async function freeTile({ leaf }: Leaf): Promise<{ x: number; y: number }> {
  const [row] = await leaf.query<{ body: string; id: string }>(
    (sql) =>
      sql`SELECT l.body, l.id FROM works_lands l JOIN world_claims c ON c.land_id = l.id WHERE c.player_id = ${alice} AND c.kind = 'home'`,
  );
  const land = row ? F.landFromRecord(row.body, row.id) : null;
  if (!land) throw new Error("no land");
  const yard = F.plotNamed(land, "yard");
  const [dx, dz] = land.depot;
  const i = Array.from(land.plot.keys()).find(
    (t) =>
      land.plot[t] === yard &&
      land.deposit[t] === F.NONE &&
      land.water[t] === 0 &&
      (land.tree[t] ?? -1) < 0 &&
      Math.max(Math.abs((t % land.w) - dx), Math.abs(Math.floor(t / land.w) - dz)) > 4,
  );
  if (i === undefined) throw new Error("no free tile");
  return { x: i % land.w, y: Math.floor(i / land.w) };
}

/** Alice and Bob each with a home: Alice on A, Bob on B. */
async function homes(l: Leaf): Promise<void> {
  await keep(l.leaf, alice, staged("mid"));
  await keep(l.leaf, bob, staged("small"));
  expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
  expect((await l.settled("bob", "POST", "/v1/game/country/homes", { site: B.n })).status).toBe(200);
}

describe("a site's still", () => {
  it("is what a visit reads of the yard at the same revision, and asking for it neither catches the yard up nor writes it", async () => {
    // Everything asked of the play service: an open or a read, a batch, a visit or Leaf's own tend, each of which catches a yard up.
    const asked: string[] = [];
    const l = leafWith(true, ":memory:", undefined, {
      playing: (real) => ({
        open: (...a) => (asked.push("open"), real.open(...a)),
        read: (...a) => (asked.push("read"), real.read(...a)),
        send: (...a) => (asked.push("send"), real.send(...a)),
        visit: (...a) => (asked.push("visit"), real.visit(...a)),
        tend: (...a) => (asked.push("tend"), real.tend(...a)),
        change: (playing, played, change) => (asked.push("change"), real.change(playing, played, change)),
      }),
    });
    await homes(l);
    // Alice opens her yard now: it is caught up to now and kept.
    expect((await l.call("alice", "GET", "/v1/game/play/works")).status).toBe(200);
    const kept = await stored(l, alice);
    const before = asked.length;
    const res = await l.app.request(`/v1/game/country/stills/${A.n}`);
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "public, max-age=10"]);
    const still = await jsonOf(res);
    expect(still).toMatchObject({
      site: A.n,
      kind: "home",
      rev: kept?.rev,
      land: expect.any(String),
      rules: expect.any(String),
    });
    // Its tag is its yard in its owner's hand (`yardHandOf`) and whose yard on which land, each hashed.
    expect(still["tag"]).toMatch(TAG);
    expect(res.headers.get("etag")).toBe(`"${String(still["tag"])}"`);
    // Nothing was asked of the play service, and nothing stored moved: not its revision, its text, when it is due, nor when it was written.
    expect([asked.length, await stored(l, alice)]).toEqual([before, kept]);
    // Bob visits it at the same moment, with nothing to catch up: what he is shown is the still's yard.
    const visit = await jsonOf(await l.call("bob", "GET", `/v1/game/play/works/of/${alice}`));
    expect([visit["rev"], visit["state"]]).toEqual([still["rev"], still["state"]]);
    // An hour on, the still is the same, not caught up; a visit then is.
    l.clock.now += 3_600_000;
    const later = await jsonOf(await l.app.request(`/v1/game/country/stills/${A.n}`));
    expect(later).toEqual(still);
    expect(await stored(l, alice)).toEqual(kept);
    const visitLater = await jsonOf(await l.call("bob", "GET", `/v1/game/play/works/of/${alice}`));
    expect(visitLater["state"]).not.toEqual(still["state"]);
  });

  it("is not changed for the tag a page holds, and changes once the yard is changed and the still kept has had its seconds", async () => {
    const l = leafWith();
    await homes(l);
    const first = await l.app.request(`/v1/game/country/stills/${A.n}`);
    const etag = first.headers.get("etag") ?? "";
    const same = await l.app.request(`/v1/game/country/stills/${A.n}`, { headers: { "If-None-Match": etag } });
    expect([same.status, await same.text(), same.headers.get("etag")]).toEqual([304, "", etag]);
    // A belt laid on a free tile of the yard plot: the yard is brought to now as its home is taken, so
    // nothing but the belt writes it.
    const sent = await l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on: await onNow(l.leaf, alice),
      commands: [{ id: "c-1", do: "build", kind: "belt", ...(await freeTile(l)), dir: 0, tick: 0 }],
    });
    expect(sent.status).toBe(200);
    expect(JSON.stringify((await jsonOf(sent))["results"])).not.toContain("refused");
    // Within the seconds a browser keeps it, Leaf gives the still it made, however often the yard is written.
    const kept = await l.app.request(`/v1/game/country/stills/${A.n}`, { headers: { "If-None-Match": etag } });
    expect(kept.status).toBe(304);
    l.clock.now += STILL_FRESH_MS;
    const after = await l.app.request(`/v1/game/country/stills/${A.n}`, { headers: { "If-None-Match": etag } });
    expect(after.status).toBe(200);
    // The belt changed the yard's own place, so its tag.
    expect(after.headers.get("etag")).not.toBe(etag);
  });

  it("comes several at once: a still, the same as the tag held, or none", async () => {
    const l = leafWith();
    await homes(l);
    const tag = String((await jsonOf(await l.app.request(`/v1/game/country/stills/${A.n}`)))["tag"]);
    const res = await l.app.request(`/v1/game/country/stills?sites=${A.n},${B.n},${SMALL.n}&held=${tag},,`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      rules: expect.any(String),
      stills: [
        { site: A.n, tag, same: true },
        {
          site: B.n,
          kind: "home",
          land: expect.any(String),
          rev: (await stored(l, bob))?.rev,
          tag: expect.any(String),
          state: expect.anything(),
        },
        { site: SMALL.n, none: true },
      ],
    });
    const many = await l.app.request(
      `/v1/game/country/stills?sites=${Array.from({ length: 17 }, () => A.n).join(",")}`,
    );
    expect([many.status, (await jsonOf(many))["code"]]).toEqual([400, "invalid_sites"]);
  });

  it("is none for a site with no claim, and no route while the country is shut", async () => {
    const l = leafWith();
    await homes(l);
    const none = await l.app.request(`/v1/game/country/stills/${SMALL.n}`);
    expect([none.status, (await jsonOf(none))["code"]]).toEqual([404, "no_such_claim"]);
    const shut = leafWith(false);
    const answers = await Promise.all([
      shut.app.request(`/v1/game/country/stills/${A.n}`),
      shut.app.request(`/v1/game/country/stills?sites=${A.n}`),
    ]);
    expect(await Promise.all(answers.map(async (r) => [r.status, (await jsonOf(r))["code"]]))).toEqual([
      [404, "country_shut"],
      [404, "country_shut"],
    ]);
  });

  it("is another yard's once another player holds the site, though their yard stands at the same revision", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, staged("small"));
    await keep(l.leaf, bob, staged("small"));
    // Each opened first, so each is kept with its postcard, and a take's wait for a site's land writes nothing.
    expect((await l.call("alice", "GET", "/v1/game/play/works")).status).toBe(200);
    expect((await l.call("bob", "GET", "/v1/game/play/works")).status).toBe(200);
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    const alices = await l.app.request(`/v1/game/country/stills/${A.n}`);
    const held = alices.headers.get("etag") ?? "";
    const hers = await jsonOf(alices);
    // Alice moves away, and Bob takes the site: his yard is at the revision hers was.
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: C.n })).status).toBe(200);
    expect((await l.settled("bob", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    const bobs = await l.app.request(`/v1/game/country/stills/${A.n}`, { headers: { "If-None-Match": held } });
    expect(bobs.status).toBe(200);
    const his = await jsonOf(bobs);
    // The same revision, and (their yards holding the same plots) the same land record: only whose yard differs.
    expect([his["rev"], his["land"]]).toEqual([hers["rev"], hers["land"]]);
    expect(bobs.headers.get("etag")).not.toBe(held);
    const many = await jsonOf(await l.app.request(`/v1/game/country/stills?sites=${A.n}&held=${String(hers["tag"])}`));
    expect(many["stills"]).toEqual([expect.objectContaining({ site: A.n, tag: his["tag"], state: expect.anything() })]);
  });

  it("names a site only as a number is written, and writes it so", async () => {
    const l = leafWith();
    await homes(l);
    const padded = `0${A.n}`;
    const one = await l.app.request(`/v1/game/country/stills/${padded}`);
    expect([one.status, (await jsonOf(one))["code"]]).toEqual([404, "no_such_site"]);
    const many = await l.app.request(`/v1/game/country/stills?sites=${padded}`);
    expect([many.status, (await jsonOf(many))["code"]]).toEqual([400, "invalid_sites"]);
  });
});
