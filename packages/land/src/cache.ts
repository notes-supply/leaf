/**
 * Parts of a region's plan kept on disk (`plan.ts`, `plan-bytes.ts`) for the world, the tests and
 * the tools: the base and the towns' parts are dear to work out and stay the same until what the
 * plan depends on changes. A part is kept under a name of the seed, the land's and layout's
 * versions, the plan's mark (`planMarkOf`) and the code's mark (`codeMark`), so a part kept by
 * other code or under another plan is never read, and one kept under the same is read through every
 * other change to the game. Not for a page: it reads files.
 *
 * Processes that want the same missing part at once work it out once: the first takes the part's
 * lock, the others wait and read what it wrote; a maker that died (its process gone or replaced, or
 * the lock older than `LOCK_MOST_MS`) is taken over. In `.cache/plans`, whoever works a part out
 * lets go every part kept under other code, versions or content.
 *
 * A world has two folders (`Plans`): one carried with its build (the whole plan of its seed, never
 * written again) and one parts are kept in as worked out; a part is looked for in the first, then
 * the second, then worked out. A part is written whole or not at all, so one that is there is read
 * without a lock (`partThere`).
 */
import { linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { type Game, openRegion, type Region } from "./game.ts";
import type { Held } from "./held.ts";
import { keptKey, keptPiece, workKeptPiece } from "./kept.ts";
import { LAND_VERSION } from "./land.ts";
import { mapKey, type MapKind, workedMap } from "./map.ts";
import { baseBytes, readBase, readTown, stretchBytes, townBytes } from "./plan-bytes.ts";
import { LAYOUT_VERSION, partKey, type PlanBase, type TownPart, workBase, workStretch } from "./plan.ts";
import { workedWaters } from "./waters-bytes.ts";

/** The repository's `.cache/plans`. */
export const PLANS = join(import.meta.dir, "..", "..", "..", ".cache", "plans");

/** The files of this package's code that have no say in what the plan is: the pace and what is solid, the way home by road, the vehicles, from where a plot is claimed, a way's needles, this index, and this file, which keeps parts and works none out. */
const NO_SAY = new Set([
  "claim.ts",
  "solid.ts",
  "walk.ts",
  "byroad.ts",
  "vehicles.ts",
  "needles.ts",
  "index.ts",
  "cache.ts",
]);

/**
 * Whether this code runs from its source: this very module as the file `cache.ts`, which it is in a
 * checkout (the tests, the tools, `bun run dev`) and is not in built files (the image's world is
 * one file, `main.js`, and its plan's thread another), where there is no source to read. Asked of
 * the module itself, never of what the folder beside it happens to hold.
 */
export const FROM_SOURCE = import.meta.file === "cache.ts";

export const BUILT = "built";

/** The files of other packages that have a say in what the plan is: Leaf's hashes and noise, which `noise.ts` takes. */
const SAYS_TOO = [join(import.meta.dir, "..", "..", "core", "src", "plane.ts")];

/** Of every file of this package's source that has a say in what the plan is, and of `SAYS_TOO`. */
function sourceHash(): string {
  const dir = import.meta.dir;
  let h = 2166136261;
  const names = readdirSync(dir)
    .filter((n: string) => n.endsWith(".ts") && !NO_SAY.has(n))
    .toSorted();
  for (const path of [...names.map((name) => join(dir, name)), ...SAYS_TOO])
    for (const b of readFileSync(path)) h = Math.imul(h ^ b, 16777619);
  return (h >>> 0).toString(16);
}

/**
 * What a kept part's name says of the code that worked it out. From source it is a hash of this
 * package's source, so a part kept by yesterday's code is never read by today's test. In built
 * files it is `built`: a release that changes the plan raises `LAND_VERSION` or `LAYOUT_VERSION`
 * (the gate pins a hash of the test region's land and plan beside each, `test/land.test.ts`), which
 * are in every kept name and the plan's mark.
 */
export const codeMark = (): string => (FROM_SOURCE ? sourceHash() : BUILT);

/** The name a part of a seed's plan is kept under in a folder, under a game's plan (`Game.planMark`) and a code's mark (`codeMark`). */
export const keptName = (game: Game, seed: number, part: string, code: string): string =>
  `plan-${LAND_VERSION}-${LAYOUT_VERSION}-${game.planMark}-${code}-${seed}-${part}.bin`;

/** Between two looks for a part another process is working out. */
const WAIT_MS = 50;

/**
 * How old a lock may be before its maker counts as gone though its process is not: longer than the
 * dearest part takes on CI's slowest runner (the base, about 90 s), short enough that a stuck maker
 * holds nobody long.
 */
export const LOCK_MOST_MS = 10 * 60 * 1000;

/** Null where there is none. */
function readOrNull(path: string): Uint8Array | null {
  try {
    return new Uint8Array(readFileSync(path));
  } catch {
    return null;
  }
}

/** Of this machine. */
function running(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Another user's process is running too.
    return typeof error === "object" && error !== null && "code" in error && error.code === "EPERM";
  }
}

/**
 * The tick of the machine's clock a process began at, which no later process given the same number
 * shares. A process's number alone is given out again: in a container the world's next start has
 * its last one's. 0 where the machine does not say (not Linux), or says nothing of that process.
 */
function beganAt(pid: number): number {
  try {
    // The fields after the process's name, which is in brackets and may itself hold spaces and brackets.
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    return Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19]) || 0;
  } catch {
    return 0;
  }
}

/**
 * Takes a lock where nobody holds it: true when this asker now holds it, under `mine`. The lock is
 * linked into place already written, so nobody ever reads a lock without its holder. Only a lock
 * that is there already is "held": a folder that cannot be written, or cannot link, is a throw,
 * never a wait for a holder that does not exist.
 */
function take(lock: string, mine: string): boolean {
  const written = `${lock}.${crypto.randomUUID()}.${process.pid}.part`;
  writeFileSync(written, mine);
  try {
    linkSync(written, lock);
    return true;
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST") return false;
    throw error;
  } finally {
    rmSync(written, { force: true });
  }
}

/** Its holder's process, the tick that process began at, and a token; null where there is no lock. */
const holder = (lock: string): string | null => {
  const bytes = readOrNull(lock);
  return bytes === null ? null : new TextDecoder().decode(bytes);
};

/**
 * Whether a lock's maker is gone: its process ended, its number is now another process's (one that
 * began at another time), or it has held the lock longer than `LOCK_MOST_MS`.
 */
function gone(lock: string, said: string): boolean {
  const [pid = 0, began = 0] = said.split(" ").map(Number);
  if (Number.isInteger(pid) && pid > 0) {
    if (!running(pid)) return true;
    const now = beganAt(pid);
    if (began > 0 && now > 0 && now !== began) return true;
  }
  try {
    return Date.now() - statSync(lock).mtimeMs > LOCK_MOST_MS;
  } catch {
    return false;
  }
}

/** To a file of this process's, then renamed into place. */
function writeWhole(path: string, bytes: Uint8Array): void {
  const part = `${path}.${process.pid}.part`;
  writeFileSync(part, bytes);
  renameSync(part, path);
}

/**
 * The bytes of a part kept in a folder, or made (and kept) where none is: written whole or not at
 * all. Where another process is making the same part, this one waits for it and reads what it wrote;
 * where that maker is gone, this one makes the part itself.
 */
export function kept(dir: string, name: string, make: () => Uint8Array): Uint8Array {
  const path = join(dir, name);
  const lock = `${path}.making`;
  const mine = `${process.pid} ${beganAt(process.pid)} ${crypto.randomUUID()}`;
  mkdirSync(dir, { recursive: true });
  for (;;) {
    const had = readOrNull(path);
    if (had !== null) return had;
    if (take(lock, mine)) {
      try {
        // Another maker may have written it between the look and the lock.
        const again = readOrNull(path);
        if (again !== null) return again;
        const bytes = make();
        writeWhole(path, bytes);
        if (resolve(dir) === PLANS) letGo(dir, name);
        return bytes;
      } finally {
        if (holder(lock) === mine) rmSync(lock, { force: true });
      }
    }
    const said = holder(lock);
    // A gone maker's lock is let go, and the next look takes it. Should two askers both find it gone,
    // the second may let go the first's new lock: that costs a part worked out twice, nothing else.
    if (said !== null && gone(lock, said)) {
      if (holder(lock) === said) rmSync(lock, { force: true });
    } else if (said !== null) Bun.sleepSync(WAIT_MS);
  }
}

/** E.g. `plan-5-7-<mark>-<code>-`. */
const under = (name: string): string => `${name.split("-").slice(0, 5).join("-")}-`;

/**
 * Lets go every part in a folder kept under other versions, content or code than `name`, and the
 * leavings of makers that are gone (a half-written file, a lock): none of it is ever read again.
 * `kept` does this in the repository's `.cache/plans` whenever it works a part out.
 */
export function letGo(dir: string, name: string): void {
  const today = under(name);
  for (const file of readdirSync(dir)) {
    if (!file.startsWith("plan-")) continue;
    const leaving = /\.(\d+)\.part$/.exec(file);
    const old = file.endsWith(".bin") && !file.startsWith(today);
    const half = leaving !== null && !running(Number(leaving[1]));
    const lock =
      file.endsWith(".making") && !file.startsWith(today) && gone(join(dir, file), holder(join(dir, file)) ?? "");
    if (old || half || lock) rmSync(join(dir, file), { force: true });
  }
}

/**
 * Lets go what this process left half done in a folder: the locks it holds and the files it had
 * half written. For whoever stops a maker of its own in the middle of a part (the world stops its
 * plan's thread as it stops): nobody then finds a lock whose maker they must prove gone.
 */
export function letGoOwn(dir: string): void {
  const mine = `${process.pid} ${beganAt(process.pid)} `;
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return;
  }
  for (const file of files) {
    const path = join(dir, file);
    const lock = file.endsWith(".making") && (holder(path) ?? "").startsWith(mine);
    if (lock || file.endsWith(`.${process.pid}.part`)) rmSync(path, { force: true });
  }
}

/** A folder, and this code's mark (`codeMark`). */
export interface Keeping {
  readonly dir: string;
  readonly code: string;
}

/** In `.cache/plans`, under this code. */
export const inRepo = (): Keeping => ({ dir: PLANS, code: codeMark() });

/** The key of the region's waters among a seed's kept parts: beside the base, which is laid on a land they run through. */
export const WATERS = "waters";

/**
 * Where a world finds the parts of its plan, and keeps those it works out: a folder carried with
 * its build, only ever read (none where the build carries none); a folder parts are kept in as they
 * are worked out (none: they are kept nowhere); and this code's mark, which both are named under.
 */
export interface Plans {
  readonly carried: string | null;
  readonly kept: string | null;
  readonly code: string;
}

/** A world's plans in a folder it keeps parts in and a folder carried with its build, either of which there may be none of, under this code. */
export const plansIn = (keptIn: string | null, carriedIn: string | null = null): Plans => ({
  carried: carriedIn,
  kept: keptIn,
  code: codeMark(),
});

/**
 * A part of a seed's plan where it is there, carried or kept: read without a lock and without
 * waiting on anything but the disk; null where it is in neither folder. Never worked out.
 */
export async function partThere(
  plans: Plans,
  game: Game,
  seed: number,
  part: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const name = keptName(game, seed, part, plans.code);
  for (const dir of [plans.carried, plans.kept]) {
    if (dir === null) continue;
    const file = Bun.file(join(dir, name));
    // oxlint-disable-next-line no-await-in-loop -- the second folder is looked in only where the first has none.
    if (await file.exists()) return new Uint8Array(await file.arrayBuffer());
  }
  return null;
}

/**
 * A part of a seed's plan for whoever may work it out (the plan's work, on its own thread): the
 * part carried, else the part kept, else made by `make` and kept (`kept`, which waits where another
 * maker is at it); made and kept nowhere where the world keeps none. Says whether it was made now.
 * Whoever makes a part lets go what the folder keeps under other versions, another plan or other
 * code, and what gone makers left (`letGo`): none of it is read again, and a world's folder would
 * otherwise hold every plan it ever had.
 */
export function partOrMade(
  plans: Plans,
  game: Game,
  seed: number,
  part: string,
  make: () => Uint8Array<ArrayBuffer>,
): { readonly bytes: Uint8Array<ArrayBuffer>; readonly made: boolean } {
  const name = keptName(game, seed, part, plans.code);
  const carried = plans.carried === null ? null : readOrNull(join(plans.carried, name));
  if (carried !== null) return { bytes: new Uint8Array(carried), made: false };
  let made = false;
  const making = (): Uint8Array<ArrayBuffer> => {
    made = true;
    return make();
  };
  if (plans.kept === null) return { bytes: making(), made };
  // Copied, so that the bytes are the asker's alone to hand over.
  const bytes = new Uint8Array(kept(plans.kept, name, making));
  if (made) letGo(plans.kept, name);
  return { bytes, made };
}

/** A seed's waters as bytes, kept (worked out where they are not yet): what a world opens its land on without working them out. */
export const keptWaters = (game: Game, seed: number, keeping: Keeping = inRepo()): Uint8Array =>
  kept(keeping.dir, keptName(game, seed, WATERS, keeping.code), () => workedWaters(seed));

/** A seed's region under a game, its plan's base kept (worked out where it is not yet); it works out the rest of its plan unless `works` is false. */
export function keptRegion(game: Game, seed: number, keeping: Keeping = inRepo(), works = true): Region {
  const base = (land: Parameters<typeof workBase>[0]): PlanBase =>
    readBase(kept(keeping.dir, keptName(game, seed, "base", keeping.code), () => baseBytes(workBase(land))));
  return openRegion(game, seed, { base, works });
}

/** A town's part of a region's plan, kept (worked out where it is not yet), and added to the region's plan. */
export function keptTown(game: Game, region: Region, town: number, keeping: Keeping = inRepo()): TownPart {
  const name = keptName(game, region.seed, partKey({ town }), keeping.code);
  const known = region.layout.townPartKnown(town);
  const part = readTown(kept(keeping.dir, name, () => townBytes(known ?? region.layout.townPart(town) ?? none(town))));
  region.layout.addTown(part);
  return region.layout.townPartKnown(town) ?? part;
}

/** A piece of the land kept round a region's capital as bytes (`kept.ts`), kept (worked out where it is not yet): lay the towns that touch the kept square first. */
export function keptLand(game: Game, region: Region, k: number, keeping: Keeping = inRepo()): Uint8Array {
  const capital = region.layout.towns[0];
  if (capital === undefined) throw new Error("The plan has no capital.");
  const { x0, y0 } = keptPiece(capital, k);
  return kept(keeping.dir, keptName(game, region.seed, keptKey(k), keeping.code), () =>
    workKeptPiece(region.land, x0, y0),
  );
}

/** A map of a region as bytes (`map.ts`), kept (worked out where it is not yet). */
export const keptMap = (game: Game, region: Region, kind: MapKind, keeping: Keeping = inRepo()): Uint8Array =>
  kept(keeping.dir, keptName(game, region.seed, mapKey(kind), keeping.code), () =>
    workedMap(region.seed, region.land, region.layout, kind),
  );

/**
 * A stretch's part of a region's plan as bytes, kept (worked out where it is not yet, on the
 * region's land read through `held`, `held.ts`): not added to the region's plan. For whoever keeps
 * many: the region is one nothing but its plan's base is laid on, and one `held` serves them all.
 */
export const keptStretch = (
  game: Game,
  region: Region,
  at: { readonly i: number; readonly j: number },
  held: Held,
  keeping: Keeping = inRepo(),
): Uint8Array =>
  kept(keeping.dir, keptName(game, region.seed, partKey(at), keeping.code), () =>
    stretchBytes(workStretch(region.land, region.layout.towns, at.i, at.j, held)),
  );

function none(town: number): never {
  throw new Error(`The plan has no town ${town}.`);
}
