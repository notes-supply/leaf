/**
 * A dress rehearsal of the country's opening day on a folder of real yards (read, never copied; each
 * named by its file's name, 8 characters of its owner's id; only counts are said):
 *
 * 1. a Leaf as production is the hour before: the country shut, each yard kept as Leaf keeps it, and
 *    a twin of each kept beside it (a second player holding the same yard, who never takes a home);
 * 2. the country opened on the plan in `--plans` (`COUNTRY_PLAN_BAKED` as production has it, the
 *    country made ahead from the start);
 * 3. the first minutes: each member opens the Works (their letter, if they were away), puts it away
 *    (as the page does, `collect`; the twin too), is offered a home and takes the first of the
 *    suggestions drawn for them (`--suggest`); every `--none`th takes none. Half come,
 *    Leaf restarts, the rest come;
 * 4. an hour on by Leaf's clock: each yard against its twin, as Leaf runs both (`memberLine`), and
 *    their Coins; any difference but by design is a finding;
 * 5. the country shut again (what the members with homes see and keep), and opened again; and each
 *    member's page from before their take pressing build and remove on the tiles it drew, naming what
 *    it read (`on`), and again naming nothing, as a page from before pages named it: none of it may
 *    be done, and each yard is held against its twin again. Of every moved yard, the tiles where a
 *    belt the old page could build would have been built on other ground, had Leaf done it.
 *
 *     bun apps/api/test/rehearse.ts <yards folder> --plans <folder> --db <file> [--none 7]
 *       [--suggest drawn|today] [--until arrival]
 *
 * A member takes the first of the suggestions drawn for them (`--suggest drawn`, the page's), or, as
 * before suggestions were drawn, the first free site (`today`); `--until arrival` stops after step 3.
 */
import * as F from "@sequoia-leaf/factory";

import { arrive, json, rehearsal } from "./rehearsal.ts";

const [folder = "", ...flags] = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const at = flags.indexOf(`--${name}`);
  return at >= 0 ? (flags[at + 1] ?? fallback) : fallback;
};
const [plans, db] = [flag("plans", ""), flag("db", "")];
if (folder === "" || plans === "" || db === "") {
  console.error(
    "bun apps/api/test/rehearse.ts <yards folder> --plans <folder> --db <file> [--none 7] [--suggest drawn|today] [--until arrival]",
  );
  process.exit(2);
}
const r = rehearsal({ folder, plans, db });
const { yards, N, findings, say } = r;

// ---- 1 to 3. the hour before, opened, the first minutes ----
// Which home a member presses: the first of the suggestions drawn for them (`drawn`, the page's), or the
// first free site, as every member was shown before suggestions were drawn (`today`).
const { took, readBefore } = await arrive(r, { none: Number(flag("none", "7")), suggest: flag("suggest", "drawn") });
// `--until arrival`: the first minutes only, for how members' takes meet (`--suggest`).
if (flag("until", "") === "arrival") {
  await r.stop();
  process.exit(0);
}

// ---- 4. an hour on: each yard against its twin ----
/** Why a member is as they are, for a finding. */
const why = (k: number): string => (took.has(k) ? "took a home" : "took none");
r.clock.now += 3_600_000;
say(`4. an hour on: ${await r.againstTwins("hour", why)} of ${N} yards apart from their twins beyond v and seen`);

// ---- 5. the country shut again, and opened again ----
await r.stop();
await r.start(false);
const shutAgain = await json(await r.call(0, "GET", "/v1/game/hello"));
let readable = 0;
for (const k of took.keys()) {
  // oxlint-disable-next-line no-await-in-loop -- each member with a home
  if ((await r.opened(k)) !== null) readable++;
}
say(
  `5. shut again: country ${shutAgain["country"] === true ? "OPEN" : "shut"}; ${readable} of ${took.size} members with homes open their yard`,
);
if (readable !== took.size) findings.push(`shut again: ${took.size - readable} homes did not open`);
say(`5. shut again, each against its twin: ${await r.againstTwins("shut", why)} apart`);
await r.stop();
await r.start(true);
const reopened = await r.leaf().query<{ n: number }>((sql) => sql`SELECT count(*) AS n FROM world_claims`);
const [k0] = [...took.keys()];
const home0 = k0 === undefined ? {} : await json(await r.settled(k0, "GET", "/v1/game/country/towns/0/homes"));
say(
  `5. opened again: claims ${reopened[0]?.n}; a member's home said ${home0["home"] === took.get(k0 ?? -1) ? "as taken" : "WRONG"}`,
);

// ---- 5. pages from before the take, pressing build and remove on the tiles they drew ----
/** Of a moved yard, the tiles where a belt a page drawn on the guild land (its twin's) could build is built on the moved yard too. */
function strayTiles(mine: F.Yard, twin: F.Yard): number {
  let n = 0;
  for (let z = 0; z < twin.land.h; z++)
    for (let x = 0; x < twin.land.w; x++) {
      const there = x < mine.land.w && z < mine.land.h;
      if (there && F.refusal(twin, F.BELT, x, z, 1e12) === null && F.refusal(mine, F.BELT, x, z, 1e12) === null) n++;
    }
  return n;
}
/** The first tile of `y`'s that `ok` says of, by its index. */
function firstTile(y: F.Yard, ok: (i: number, x: number, z: number) => boolean): { x: number; y: number } | null {
  for (let i = 0; i < y.kind.length; i++) {
    const [x, z] = [i % y.land.w, Math.floor(i / y.land.w)];
    if (ok(i, x, z)) return { x, y: z };
  }
  return null;
}
/** What an old page presses on a moved yard: a belt where Leaf would build one, and a piece taken up where one stands. */
function oldPresses(mine: F.Yard, tick: number): Record<string, unknown>[] {
  const build = firstTile(mine, (_, x, z) => F.refusal(mine, F.BELT, x, z, 1e12) === null);
  const piece = firstTile(mine, (i) => (mine.kind[i] ?? F.NONE) !== F.NONE && F.FIXED[mine.kind[i] ?? F.NONE] !== 1);
  return [
    ...(build === null ? [] : [{ do: "build", kind: "belt", ...build, dir: 0, tick }]),
    ...(piece === null ? [] : [{ do: "remove", ...piece, tick }]),
  ];
}
/** Commands as a page sends them, each with an id of its own: `prefix` and its place. */
const withIds = (presses: readonly Record<string, unknown>[], prefix: string): Record<string, unknown>[] =>
  presses.map((p, j) => Object.assign({}, p, { id: `${prefix}-${j}` }));
/**
 * Member `k`'s page from before their take presses: naming what it read then (`on`), and as a page
 * from before pages named it, naming nothing. Whether Leaf refused the first as moved, and answered
 * the second as a read: none of either done.
 */
async function pressOld(k: number, presses: readonly Record<string, unknown>[]) {
  const named = await r.batch(k, withIds(presses, `old-${k}`), readBefore.get(k));
  const namedBody = await json(named);
  const unnamed = await json(await r.batch(k, withIds(presses, `older-${k}`)));
  const results = unnamed["results"];
  return {
    moved: named.status === 409 && namedBody["code"] === "moved",
    asRead: Array.isArray(results) && results.length === 0,
  };
}
const pressed = { yards: 0, moved: 0, asRead: 0, done: 0 };
const strays: number[] = [];
for (const k of took.keys()) {
  // oxlint-disable-next-line no-await-in-loop -- one yard at a time
  const [mine, twin] = [await r.opened(k), await r.opened(N + k)];
  // A yard the check could not look at is a finding: "0 findings" says every moved yard was looked at.
  if (mine === null || twin === null) {
    findings.push(`old pages ${yards[k]?.yard}: not checked, the yard did not open`);
    continue;
  }
  strays.push(strayTiles(mine.yard, twin.yard));
  const presses = oldPresses(mine.yard, mine.clock);
  if (presses.length === 0) {
    findings.push(`old pages ${yards[k]?.yard}: not checked, nothing to press`);
    continue;
  }
  pressed.yards++;
  // oxlint-disable-next-line no-await-in-loop -- one yard at a time
  const got = await pressOld(k, presses);
  if (got.moved) pressed.moved++;
  else pressed.done++;
  if (got.asRead) pressed.asRead++;
  else pressed.done++;
}
say(
  `5. old pages press build and remove on ${pressed.yards} moved yards: ${pressed.moved} refused as moved, ${pressed.asRead} from before pages named it answered as a read, ${pressed.done} done`,
);
if (pressed.done > 0) findings.push(`${pressed.done} old pages' batches were done on a moved yard`);
say(`5. after them, each against its twin: ${await r.againstTwins("old pages", why)} apart`);
const astray = strays.filter((n) => n > 0);
say(
  `5. of ${strays.length} moved yards, ${astray.length} where an old page's belt would have been built on other ground had Leaf done it: ${astray.reduce((a, b) => a + b, 0)} tiles, at most ${Math.max(0, ...astray)} in one`,
);

console.log(`\n${findings.length} findings`);
for (const f of findings) console.log(`  ${f}`);
await r.stop();
process.exit(0);
