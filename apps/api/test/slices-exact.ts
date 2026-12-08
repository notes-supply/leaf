/**
 * Whether a catch-up in slices ends exactly where one run ends, on a folder of real yards (read, never
 * copied; each named by its file's name, 8 characters of its owner's id; only counts and a hash of
 * the yard as it ends are said). Each yard runs on from where its owner last saw it for `--hours`, as
 * a catch-up worker runs it (`slicer`): in one run, or in slices of `--ms` milliseconds, every third
 * read again from its text as on a worker holding another catch-up's state.
 *
 *     bun apps/api/test/slices-exact.ts <yards folder> [--hours 24] [--ms 250] [--only <8 characters>]
 *       [--mode both|one|sliced]
 *
 * `both` says whether the two ended the same; `one` and `sliced` say a hash each, for two processes
 * to run side by side on two cores.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { forgetting, landsBeside, yardsIn, yardText } from "@sequoia-leaf/factory/review/exact.ts";

import { GAMES } from "../src/play/games.ts";
import { type SliceAsked, slicer } from "../src/play/tending.ts";
import { piecesIn } from "./rehearsal.ts";

const [folder = "", ...flags] = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const at = flags.indexOf(`--${name}`);
  return at >= 0 ? (flags[at + 1] ?? fallback) : fallback;
};
if (folder === "") {
  console.error("bun apps/api/test/slices-exact.ts <yards folder> [--hours 24] [--ms 250] [--only <8>] [--mode both]");
  process.exit(2);
}
const [hours, ms, only, mode] = [
  Number(flag("hours", "24")),
  Number(flag("ms", "250")),
  flag("only", ""),
  flag("mode", "both"),
];
const PLAYER = playerId("00000000-0000-4000-8000-000000000001");

/** The land records kept beside a yard's file (`landsBeside`), as a slice is given them: each record's text by its id. */
function recordsOf(file: string): Record<string, string> {
  const lands = join(dirname(file), "lands");
  const named: Record<string, string> = {};
  for (const f of existsSync(lands) ? readdirSync(lands) : [])
    named[f.replace(/\.txt$/, "")] = readFileSync(join(lands, f), "utf8");
  return named;
}

/** A yard run on `hours` from where its owner last saw it, in slices of `sliceMs`: its text as it ends, and how many slices. */
function runOn(text: string, records: Record<string, string>, at: number, sliceMs: number) {
  const [held, fresh] = [slicer(() => GAMES.works), slicer(() => GAMES.works)];
  let [now, slices] = [text, 0];
  for (let further = true; further; slices++) {
    const asked: SliceAsked = {
      id: 1,
      game: "works",
      player: PLAYER,
      guest: false,
      text: now,
      postcard: null,
      due: false,
      at,
      awards: [],
      room: 0,
      records,
      ms: sliceMs,
    };
    const sliced = (slices % 3 === 2 ? fresh : held)(asked);
    if (sliced.status !== "kept") return { text: now, slices, status: sliced.status };
    [now, further] = [sliced.text, sliced.further];
  }
  return { text: now, slices, status: "kept" };
}

const hash = (text: string): string => new Bun.CryptoHasher("sha256").update(text).digest("hex").slice(0, 16);
const rows = [];
for (const { yard, file } of yardsIn(folder)) {
  if (!yard.startsWith(only)) continue;
  const lands = landsBeside(file);
  const y = F.decode(forgetting(yardText(file)), lands);
  if (y === null) continue;
  // As its owner left it just now: its away limit runs from here.
  y.seen = F.here(y);
  const text = F.encode(y);
  const at = y.at + hours * 3_600_000;
  const records = recordsOf(file);
  const pieces = piecesIn(y) + y.outposts.reduce((n, o) => n + piecesIn(o), 0);
  const began = performance.now();
  const one = mode === "sliced" ? null : runOn(text, records, at, 1e12);
  const sliced = mode === "one" ? null : runOn(text, records, at, ms);
  rows.push({
    yard: yard.slice(0, 8),
    pieces,
    hours,
    slices: sliced?.slices ?? 1,
    ...(one && sliced ? { same: one.text === sliced.text } : { hash: hash((one ?? sliced)?.text ?? "") }),
    seconds: Math.round((performance.now() - began) / 1000),
  });
  console.log(JSON.stringify(rows.at(-1)));
}
const apart = rows.filter((row) => "same" in row && !row.same).length;
console.log(`${rows.length} yards, ${apart} apart`);
