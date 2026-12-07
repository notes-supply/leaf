import { afterEach, describe, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { COUNTRY_SEED, partPath, PARTS, STARTER, TOWNS } from "@sequoia-leaf/country";
import { codeMark, keptName } from "@sequoia-leaf/land/cache";
import { Effect } from "effect";

import { HEAD } from "../src/country/line.ts";
import { CountryPlan, type Planner } from "../src/country/plan.ts";
import { fakeBackend, type LogLine, testLeaf } from "./support.ts";

const clock = { now: Date.UTC(2026, 11, 5, 12) };
const code = codeMark();
const fileOf = (dir: string, part: string) => join(dir, keptName(STARTER, COUNTRY_SEED, part, code));
/** What the stand-in keeps of a part: its name, so each part's bytes are its own. */
const bytesOf = (part: string) => new TextEncoder().encode(`the part ${part}`);

/**
 * A stand-in for the plan's thread: each part kept as a small file of its own, in the order asked,
 * every one written down (`made`); a part named in `held` waits until the test lets it go. Its
 * order puts the rest the other way round, so the test can tell it was asked. `started` counts the
 * threads started.
 */
function standIn(held: ReadonlySet<string> = new Set()) {
  const made: string[] = [];
  const ordered: string[][] = [];
  const waiting = new Map<string, () => void>();
  const counts = { started: 0 };
  const planner = (dir: string): Effect.Effect<Planner> =>
    Effect.sync(() => {
      counts.started++;
      return {
        make: (part) =>
          Effect.promise(async () => {
            if (held.has(part)) await new Promise<void>((go) => waiting.set(part, go));
            mkdirSync(dir, { recursive: true });
            writeFileSync(fileOf(dir, part), bytesOf(part));
            made.push(part);
            return { made: true, ms: 1, heap: 0 };
          }),
        order: (parts) =>
          Effect.sync(() => {
            ordered.push([...parts]);
            return parts.toReversed();
          }),
      };
    });
  /** Lets a held part be kept, once it is being worked out. */
  const letGo = async (part: string) => {
    // oxlint-disable-next-line no-await-in-loop -- looks again until the part is being worked out.
    for (let k = 0; k < 200 && !waiting.has(part); k++) await Bun.sleep(5);
    waiting.get(part)?.();
  };
  return { planner, made, ordered, counts, letGo };
}

const temps: string[] = [];
const leafs: ReturnType<typeof testLeaf>[] = [];
afterEach(async () => {
  await Promise.all(leafs.splice(0).map((leaf) => leaf.dispose()));
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A folder for parts, not made yet. */
function plansDir(): string {
  const temp = mkdtempSync(join(process.env["TMPDIR"] ?? tmpdir(), "leaf-plans-"));
  temps.push(temp);
  return join(temp, "plans");
}

/** A Leaf with the country open or shut, keeping parts in `dir` by `planner`. */
function leafWith(dir: string, countryOpen: boolean, planner: ReturnType<typeof standIn>["planner"]) {
  const leaf = testLeaf(clock, fakeBackend({}).fetcher, { countryOpen, plansDirectory: dir }, { planner });
  leafs.push(leaf);
  return leaf;
}

/** Waits until every part is kept. */
const whole = (leaf: ReturnType<typeof testLeaf>) =>
  leaf.run(
    Effect.gen(function* () {
      const plan = yield* CountryPlan;
      if (plan === null) throw new Error("The country's plan is not there.");
      yield* plan.whole;
    }),
  );

describe("the country's plan", () => {
  it("is not there while the country is shut: no route, no folder, no thread", async () => {
    const dir = plansDir();
    const stand = standIn();
    const app = leafWith(dir, false, stand.planner).app();
    const answer = await app.request(partPath("base"));
    expect(answer.status).toBe(404);
    expect(await answer.json()).toEqual({ code: "not_found", message: "No such route" });
    await app.dispose();
    expect(existsSync(dir)).toBe(false);
    expect(stand.counts.started).toBe(0);
  });

  it("is kept whole from an empty folder, its first parts first and the rest in the thread's order; a second start works out nothing", async () => {
    const dir = plansDir();
    const first = standIn();
    await whole(leafWith(dir, true, first.planner));
    expect(readdirSync(dir).filter((file) => file.endsWith(".bin")).length).toBe(PARTS.length);
    expect(first.made.slice(0, HEAD.length)).toEqual([...HEAD]);
    const rest = PARTS.filter((part) => !HEAD.includes(part));
    expect(first.ordered).toEqual([rest]);
    expect(first.made.slice(HEAD.length)).toEqual(rest.toReversed());
    expect(first.counts.started).toBe(1);

    const second = standIn();
    await whole(leafWith(dir, true, second.planner));
    expect(second.counts.started).toBe(0);
    expect(second.made).toEqual([]);
  });

  it("says at start when the plans kept are another build's, and how many parts it will make", async () => {
    const dir = plansDir();
    mkdirSync(dir, { recursive: true });
    // A part kept by another build of the land's code, and one by this build.
    const other = keptName(STARTER, COUNTRY_SEED, "base", "0000beef");
    writeFileSync(join(dir, other), new Uint8Array(8));
    writeFileSync(join(dir, keptName(STARTER, COUNTRY_SEED, "waters", codeMark())), new Uint8Array(8));
    const logged: LogLine[] = [];
    const leaf = testLeaf(
      clock,
      fakeBackend({}).fetcher,
      { countryOpen: true, plansDirectory: dir },
      { planner: standIn().planner, logged },
    );
    leafs.push(leaf);
    await whole(leaf);
    const said = logged.find((l) => l.annotations["event"] === "plan_parts_other_build");
    expect(said?.message).toEqual(`The plans kept here are for another build: ${PARTS.length - 1} parts will be made.`);
    expect(said?.level).toBe("WARN");
    // This build's own read as kept: only the rest made.
    expect(readdirSync(dir).filter((f) => f.endsWith(".bin") && f !== other).length).toBe(PARTS.length);
  });

  it("lets another build's parts go at start when this build's plan is whole, and says so with no warning", async () => {
    const dir = plansDir();
    mkdirSync(dir, { recursive: true });
    // A whole folder of this build's copied over an old one: every part of this build's, and two of another's.
    for (const part of PARTS)
      writeFileSync(join(dir, keptName(STARTER, COUNTRY_SEED, part, codeMark())), new Uint8Array(8));
    const others = ["base", "town-0"].map((part) => keptName(STARTER, COUNTRY_SEED, part, "0000beef"));
    for (const other of others) writeFileSync(join(dir, other), new Uint8Array(8));
    const logged: LogLine[] = [];
    const leaf = testLeaf(
      clock,
      fakeBackend({}).fetcher,
      { countryOpen: true, plansDirectory: dir },
      { planner: standIn().planner, logged, logLevel: "Info" },
    );
    leafs.push(leaf);
    await whole(leaf);
    const said = logged.filter((l) => l.annotations["event"] === "plan_parts_other_build");
    expect(said.map((l) => [l.level, l.message])).toEqual([
      ["INFO", "Another build's plans let go (2 files); this build's are all kept."],
    ]);
    expect(readdirSync(dir).filter((f) => others.includes(f))).toEqual([]);
    expect(readdirSync(dir).filter((f) => f.endsWith(".bin")).length).toBe(PARTS.length);
  });

  it("serves a kept part's bytes, kept by a browser for good", async () => {
    const dir = plansDir();
    const leaf = leafWith(dir, true, standIn().planner);
    await whole(leaf);
    const app = leaf.app();
    const answer = await app.request(partPath("town-3"));
    expect(answer.status).toBe(200);
    expect(answer.headers.get("content-type")).toBe("application/octet-stream");
    expect(answer.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(bytesOf("town-3"));
    await app.dispose();
  });

  it("sends a kept part gzipped to a browser that takes gzip, the same bytes once undone, and says it differs by what a browser takes", async () => {
    const dir = plansDir();
    const leaf = leafWith(dir, true, standIn().planner);
    await whole(leaf);
    const app = leaf.app();
    const answer = await app.request(partPath("town-3"), { headers: { "accept-encoding": "gzip, deflate, br" } });
    expect([answer.status, answer.headers.get("content-encoding"), answer.headers.get("vary")]).toEqual([
      200,
      "gzip",
      "accept-encoding",
    ]);
    expect(Bun.gunzipSync(new Uint8Array(await answer.arrayBuffer()))).toEqual(bytesOf("town-3"));
    await app.dispose();
  });

  it("reads what a browser takes by its weights: gzip only where gzip, or anything (`*`), is taken at a weight above none; every answer says it differs by it", async () => {
    const dir = plansDir();
    const leaf = leafWith(dir, true, standIn().planner);
    await whole(leaf);
    const app = leaf.app();
    const sent: [string, string | null][] = [];
    for (const takes of ["gzip;q=0", "identity", "*;q=0", "gzip, *;q=0", "br;q=1, gzip;q=0.5", "br, *", "gzip"]) {
      // oxlint-disable-next-line no-await-in-loop -- one answer at a time is plenty for seven
      const answer = await app.request(partPath("town-3"), { headers: { "accept-encoding": takes } });
      expect(answer.headers.get("vary")).toBe("accept-encoding");
      sent.push([takes, answer.headers.get("content-encoding")]);
    }
    expect(sent).toEqual([
      ["gzip;q=0", null],
      ["identity", null],
      ["*;q=0", null],
      ["gzip, *;q=0", "gzip"],
      ["br;q=1, gzip;q=0.5", "gzip"],
      ["br, *", "gzip"],
      ["gzip", "gzip"],
    ]);
    await app.dispose();
  });

  it("puts a part asked for before it is kept at the front of the line, and tells the page when to ask again", async () => {
    const dir = plansDir();
    const stand = standIn(new Set(["waters"]));
    const leaf = leafWith(dir, true, stand.planner);
    const app = leaf.app();
    const early = await app.request(partPath("stretch-3-4"));
    expect(early.status).toBe(202);
    expect(early.headers.get("cache-control")).toBe("no-store");
    const seconds = Number(early.headers.get("retry-after"));
    expect(Number.isInteger(seconds) && seconds >= 1 && seconds <= 30).toBe(true);
    expect(await early.json()).toEqual({
      code: "plan_part_coming",
      message: `This part of the country is being drawn up. Ask again in ${seconds} seconds.`,
    });
    await stand.letGo("waters");
    await whole(leaf);
    expect(stand.made.slice(0, 2)).toEqual(["waters", "stretch-3-4"]);
    expect((await app.request(partPath("stretch-3-4"))).status).toBe(200);
    await app.dispose();
  });

  it("has no part under another mark, another seed or another name", async () => {
    const dir = plansDir();
    const leaf = leafWith(dir, true, standIn().planner);
    await whole(leaf);
    const app = leaf.app();
    const asked = [
      partPath("base", STARTER.planMark + 1),
      partPath("base", STARTER.planMark, COUNTRY_SEED + 1),
      partPath(`town-${TOWNS}`),
      partPath("stretch-16-0"),
      partPath("plan.bin"),
    ];
    const answers = await Promise.all(
      asked.map(async (path) => {
        const answer = await app.request(path);
        return { path, status: answer.status, body: await answer.json() };
      }),
    );
    const none = { code: "not_found", message: "No such part of the country's plan" };
    expect(answers).toEqual(asked.map((path) => ({ path, status: 404, body: none })));
    await app.dispose();
  });
});
