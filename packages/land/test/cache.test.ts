import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Parts kept on disk (`cache.ts`) when more than one process asks for the same part: one works it
 * out and the others read it, a maker that dies holds nobody, and whoever works a part out lets go
 * what is kept under other code. The askers are real processes (`asker.ts`). And what a kept part's
 * name is made of: the plan's mark, which is the same through a change to anything the plan does
 * not depend on, and the code's mark, which is a hash of the source here and the word `built` in
 * built files.
 */
import {
  BUILT,
  codeMark,
  FROM_SOURCE,
  kept,
  keptName,
  letGo,
  letGoOwn,
  LOCK_MOST_MS,
  partOrMade,
  partThere,
  plansIn,
} from "../src/cache.ts";
import { type Game, gameOf, planMarkOf, STARTER } from "../src/game.ts";
import { LAND_VERSION } from "../src/land.ts";
import { PLAN_BYTES_VERSION } from "../src/plan-bytes.ts";
import { LAYOUT_VERSION } from "../src/plan.ts";
import { BUILDABLE, groundNumber, type LandData, STARTER_LAND } from "../src/starter.ts";

const ASKER = join(import.meta.dir, "asker.ts");
const NAME = "plan-4-4-1-c0de-7-base.bin";
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

/**
 * A process asking for the test part in `dir`. Where it has to make the part it is held at it until
 * the file `go` is there (`now`: not held), so a test lets it finish when the test has seen what it
 * looks for. It says each wait for another maker in `waitsIn(dir)`.
 */
const ask = (dir: string, go: string, signal?: string): Bun.Subprocess<"ignore", "pipe", "inherit"> =>
  Bun.spawn(
    [
      process.execPath,
      ASKER,
      dir,
      NAME,
      go,
      join(dir, "made.log"),
      waitsIn(dir),
      ...(signal === undefined ? [] : [signal]),
    ],
    { stdin: "ignore", stdout: "pipe", stderr: "inherit" },
  );

/** What an asker printed, once it has ended. */
const said = async (asker: Bun.Subprocess<"ignore", "pipe", "inherit">): Promise<string> => {
  const text = await new Response(asker.stdout).text();
  await asker.exited;
  return text;
};

/** The lines of a file, none where there is no such file. */
const linesOf = (file: string): string[] =>
  existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean) : [];

/** The processes that worked the part out, by the log. */
const makers = (dir: string): string[] => linesOf(join(dir, "made.log"));

/** Where the askers in `dir` say each wait for another maker: beside the folder, not in it. */
const waitsIn = (dir: string): string => join(dir, "..", "waits");

/** The file a maker in `dir` is held at its part until: beside the folder, not in it. */
const goIn = (dir: string): string => join(dir, "..", "go");

/** Waits until something is so, looking every few milliseconds; throws if it is not so within 10 seconds. */
async function until(so: () => boolean, began = performance.now()): Promise<void> {
  if (so()) return;
  if (performance.now() - began > 10_000) throw new Error("Waited too long.");
  await Bun.sleep(5);
  return until(so, began);
}

/** Runs a test in a folder of its own (`kept`, in a folder of the test's), let go after. */
async function inFolder(body: (dir: string) => Promise<void> | void): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "kept-"));
  const dir = join(root, "kept");
  mkdirSync(dir);
  try {
    await body(dir);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe("a kept part", () => {
  test("asked for by two processes at once is worked out by one; the other waits and reads the same bytes", () =>
    inFolder(async (dir) => {
      const [a, b] = [ask(dir, goIn(dir)), ask(dir, goIn(dir))];
      // One is making the part, and the other has found it at work and waits: only then is the maker let finish.
      await until(() => makers(dir).length === 1 && linesOf(waitsIn(dir)).length > 0);
      const waiting = linesOf(waitsIn(dir));
      writeFileSync(goIn(dir), "");
      const [one, other] = await Promise.all([said(a), said(b)]);
      expect(waiting.every((pid) => pid !== makers(dir)[0])).toBe(true);
      expect(makers(dir)).toHaveLength(1);
      expect(one).toBe(`made by ${makers(dir)[0]}`);
      expect(other).toBe(one);
      expect(readFileSync(join(dir, NAME), "utf8")).toBe(one);
      // No lock and no half-written file is left.
      expect(readdirSync(dir).toSorted()).toEqual(["made.log", NAME]);
    }));

  test("whose maker is killed half way is worked out by the next asker, who is not held", () =>
    inFolder(async (dir) => {
      const signal = join(dir, "making");
      // Held at the part until it is killed: nothing lets it go.
      const first = ask(dir, goIn(dir), signal);
      // oxlint-disable-next-line no-await-in-loop -- waiting for the asker to begin, a moment at a time
      while (!existsSync(signal)) await Bun.sleep(10);
      // The next asker finds the part being made, and waits.
      const next = ask(dir, "now");
      await Bun.sleep(300);
      expect(next.exitCode).toBeNull();
      first.kill("SIGKILL");
      await first.exited;
      const killed = performance.now();
      const got = await said(next);
      // Taken over as its maker is gone, not as its lock grows old (`LOCK_MOST_MS`, ten minutes): far
      // inside that on any machine, however busy.
      expect(performance.now() - killed).toBeLessThan(LOCK_MOST_MS / 10);
      expect(makers(dir)).toEqual([String(first.pid), String(next.pid)]);
      expect(got).toBe(`made by ${next.pid}`);
      // And whoever asks after reads it.
      expect(new TextDecoder().decode(kept(dir, NAME, () => bytesOf("again")))).toBe(got);
    }));

  test("whose lock does not say who holds it is waited for, not taken over", () =>
    inFolder(async (dir) => {
      // Such a lock is one being written as it is read: its maker is at work.
      const lock = join(dir, `${NAME}.making`);
      writeFileSync(lock, "");
      const next = ask(dir, "now");
      await Bun.sleep(300);
      expect(next.exitCode).toBeNull();
      expect(existsSync(lock)).toBe(true);
      rmSync(lock);
      expect(await said(next)).toBe(`made by ${next.pid}`);
    }));

  test("whose lock a running process has held longer than LOCK_MOST_MS is worked out by the next asker", () =>
    inFolder((dir) => {
      const lock = join(dir, `${NAME}.making`);
      writeFileSync(lock, `${process.pid} stuck`);
      const then = (Date.now() - LOCK_MOST_MS - 1000) / 1000;
      utimesSync(lock, then, then);
      expect(kept(dir, NAME, () => bytesOf("made"))).toEqual(bytesOf("made"));
      expect(existsSync(lock)).toBe(false);
    }));

  // Where the machine says when a process began (Linux; a container's next start has its last one's number).
  test.skipIf(process.platform !== "linux")(
    "whose lock names a number that is now another process's is worked out at once, though that process runs",
    () =>
      inFolder((dir) => {
        const lock = join(dir, `${NAME}.making`);
        // This process's own number, and a beginning that is not its own: the maker that held it is gone.
        writeFileSync(lock, `${process.pid} 1 a-maker-before`);
        const asked = performance.now();
        expect(kept(dir, NAME, () => bytesOf("made"))).toEqual(bytesOf("made"));
        // At once, and not as the lock grows old (`LOCK_MOST_MS`, ten minutes).
        expect(performance.now() - asked).toBeLessThan(LOCK_MOST_MS / 10);
        expect(existsSync(lock)).toBe(false);
      }),
  );

  test("worked out lets go the parts kept under other code, versions or content, and gone makers' leavings, and keeps the rest", () =>
    inFolder((dir) => {
      const today = ["plan-4-4-1-c0de-7-town-0.bin", NAME, `${NAME}.${process.pid}.part`];
      const old = [
        "plan-4-4-1-0ld0-7-base.bin",
        "plan-3-4-1-c0de-7-base.bin",
        "plan-4-4-2-c0de-7-base.bin",
        "plan-4-4-1-0ld0-7-base.bin.999999999.part",
        "plan-4-4-1-0ld0-7-base.bin.making",
      ];
      for (const file of [...today, ...old, "notes.txt"]) writeFileSync(join(dir, file), "999999999 gone");
      letGo(dir, NAME);
      expect(readdirSync(dir).toSorted()).toEqual([...today, "notes.txt"].toSorted());
    }));
});

/** What makes a part where a test holds that it is read: it fails the test. */
const never = (): never => {
  throw new Error("a kept part was worked out again");
};

/** The starter game with what its land is made of changed, or whether a ground may be built on (`buildable`: 1 where it may). */
const gameWith = (land: LandData, buildable: Readonly<Record<string, number>> = {}): Game => {
  const changed = BUILDABLE.slice();
  for (const [id, may] of Object.entries(buildable)) changed[groundNumber(id)] = may;
  return gameOf(land, changed);
};

describe("the name a part is kept under", () => {
  const game = STARTER;
  const code = codeMark();
  /** The names of the test region's base and of its metropolis's part, under a game. */
  const names = (of: Game): string[] => [keptName(of, 7, "base", code), keptName(of, 7, "town-0", code)];

  test("is the same when something the plan is not made of changes, and what is kept is read", () => {
    // Wood takes no building: what a home needs leaves wood out of its open ground either way (`needsOf`).
    const other = gameWith(STARTER_LAND, { trees: 0 });
    expect(other.needs).toEqual(game.needs);
    expect(other.planMark).toBe(game.planMark);
    expect(names(other)).toEqual(names(game));
    // That what is kept is read under it, and nothing worked out, is `cache.pins.ts`'s: it reads the kept test region.
  });

  test("is another when the content's land changes, when what a home needs does, or when a version of the land, the layout or the bytes does", () => {
    // A home holds a little more clay at least.
    const clay = groundNumber("clay");
    const more = STARTER_LAND.least.map((one) => (one.ground === clay ? { ...one, least: one.least + 4 } : one));
    const landChanged = gameWith({ ...STARTER_LAND, least: more });
    // Sand takes no building: nothing of the land's own data, but what a home parcel needs is made of it (`needsOf`).
    const needChanged = gameWith(STARTER_LAND, { sand: 0 });
    const needs = game.needs;
    const [l, y, b] = [LAND_VERSION, LAYOUT_VERSION, PLAN_BYTES_VERSION];
    expect(planMarkOf(game.land, needs, l, y, b)).toBe(game.planMark);
    const marks = [
      game.planMark,
      landChanged.planMark,
      needChanged.planMark,
      planMarkOf(game.land, needs, l + 1, y, b),
      planMarkOf(game.land, needs, l, y + 1, b),
      planMarkOf(game.land, needs, l, y, b + 1),
    ];
    expect(new Set(marks).size).toBe(marks.length);
    expect(needChanged.land).toEqual(game.land);
    expect(names(landChanged)).not.toEqual(names(game));
    // Whatever order the content names the land's parts in, the mark is the same.
    const parts = Object.fromEntries(Object.entries(game.land.parts).toReversed());
    expect(planMarkOf({ ...game.land, parts: { ...game.land.parts, ...parts } }, needs)).toBe(game.planMark);
  });

  test("is under a mark of 53 bits, a whole number a path and a name hold exactly", () => {
    expect(Number.isSafeInteger(game.planMark)).toBe(true);
    expect(game.planMark).toBeGreaterThanOrEqual(0);
    expect(game.planMark).toBeLessThan(2 ** 53);
    expect(String(Number(String(game.planMark)))).toBe(String(game.planMark));
    // Over many plans the high bits are used: a mark that fits 32 bits would be one in two million.
    const needs = game.needs;
    const marks = Array.from({ length: 200 }, (_, version) => planMarkOf(game.land, needs, version));
    expect(new Set(marks).size).toBe(200);
    expect(marks.filter((mark) => mark >= 2 ** 32).length).toBe(200);
    expect(new Set(marks.map((mark) => mark % 2 ** 32)).size).toBe(200);
    expect(new Set(marks.map((mark) => Math.floor(mark / 2 ** 32))).size).toBeGreaterThan(190);
  });

  test("holds a hash of this package's source where it runs from source, and the word built where it runs as built files", async () => {
    expect(FROM_SOURCE).toBe(true);
    expect(code).toMatch(/^[0-9a-f]{1,8}$/);
    expect(names(game)[0]).toBe(`plan-${LAND_VERSION}-${LAYOUT_VERSION}-${game.planMark}-${code}-7-base.bin`);
    // The same module built into one file, as the image's world is: it has no source beside it, and says so.
    await inFolder(async (dir) => {
      const entry = join(dir, "says.ts");
      const cache = JSON.stringify(join(import.meta.dir, "..", "src", "cache.ts"));
      writeFileSync(entry, `import { codeMark, FROM_SOURCE } from ${cache};\nconsole.log(FROM_SOURCE, codeMark());\n`);
      const built = await Bun.build({ entrypoints: [entry], target: "bun", outdir: join(dir, "out") });
      expect(built.success).toBe(true);
      const ran = Bun.spawnSync([process.execPath, join(dir, "out", "says.js")], { stdout: "pipe", stderr: "pipe" });
      expect(ran.stdout.toString()).toBe(`false ${BUILT}\n`);
    });
  });
});

/** A text as a part's bytes, the asker's own. */
const bytes = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(bytesOf(text));

describe("a world's plan, in a folder carried with its build and a folder it keeps parts in", () => {
  const game = STARTER;
  const name = (part: string): string => keptName(game, 7, part, codeMark());

  test("a part is read where it is carried, else where it is kept, and is in neither otherwise; nothing is written to read it", () =>
    inFolder(async (dir) => {
      const [carried, keptIn] = [join(dir, "carried"), join(dir, "kept")];
      const plans = plansIn(keptIn, carried);
      // Neither folder is there yet: nothing is, and none is made.
      expect(await partThere(plans, game, 7, "base")).toBeNull();
      expect(readdirSync(dir)).toEqual([]);
      mkdirSync(carried);
      mkdirSync(keptIn);
      writeFileSync(join(keptIn, name("base")), "kept");
      expect(new TextDecoder().decode((await partThere(plans, game, 7, "base")) ?? undefined)).toBe("kept");
      writeFileSync(join(carried, name("base")), "carried");
      expect(new TextDecoder().decode((await partThere(plans, game, 7, "base")) ?? undefined)).toBe("carried");
      expect(await partThere(plans, game, 7, "town-0")).toBeNull();
      expect(await partThere(plansIn(null), game, 7, "base")).toBeNull();
      expect([readdirSync(carried), readdirSync(keptIn)]).toEqual([[name("base")], [name("base")]]);
    }));

  test("whoever may work a part out takes it carried, else kept, else makes and keeps it, never in the folder carried; and then lets go what is kept under another plan", () =>
    inFolder((dir) => {
      const [carried, keptIn] = [join(dir, "carried"), join(dir, "kept")];
      mkdirSync(carried);
      mkdirSync(keptIn);
      const plans = plansIn(keptIn, carried);
      writeFileSync(join(carried, name("base")), "carried");
      const old = name("base").replace(`-${game.planMark}-`, "-1-");
      writeFileSync(join(keptIn, old), "of another plan");
      expect(partOrMade(plans, game, 7, "base", never)).toEqual({ bytes: bytes("carried"), made: false });
      // Reading leaves the folder as it was.
      expect(readdirSync(keptIn)).toEqual([old]);
      expect(partOrMade(plans, game, 7, "town-3", () => bytes("made"))).toEqual({
        bytes: bytes("made"),
        made: true,
      });
      expect(partOrMade(plans, game, 7, "town-3", never)).toEqual({ bytes: bytes("made"), made: false });
      expect([readdirSync(carried), readdirSync(keptIn)]).toEqual([[name("base")], [name("town-3")]]);
      // A world that keeps nowhere makes a part each time it is asked.
      expect(partOrMade(plansIn(null), game, 7, "town-3", () => bytes("again")).made).toBe(true);
    }));

  test("a process lets go its own locks and half-written files, and nobody else's", () =>
    inFolder((dir) => {
      const mine = `${name("base")}.making`;
      const theirs = `${name("town-0")}.making`;
      const half = `${name("base")}.${process.pid}.part`;
      // A lock as this process takes one says its number and when it began (`kept` writes it so).
      const began = readFileSync(`/proc/${process.pid}/stat`, "utf8");
      const tick = Number(began.slice(began.lastIndexOf(")") + 2).split(" ")[19]);
      writeFileSync(join(dir, mine), `${process.pid} ${tick} a-token`);
      writeFileSync(join(dir, theirs), `${process.pid} ${tick + 1} a-maker-before-with-this-number`);
      writeFileSync(join(dir, half), "half");
      writeFileSync(join(dir, name("waters")), "whole");
      letGoOwn(dir);
      expect(readdirSync(dir).toSorted((a, b) => a.localeCompare(b))).toEqual(
        [theirs, name("waters")].toSorted((a, b) => a.localeCompare(b)),
      );
      // A folder that is not there holds nothing of anybody's.
      letGoOwn(join(dir, "none"));
    }));
});
