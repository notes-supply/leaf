// Leaf runs two containers on one database during a deploy, so a row one writes must mean the same to the other: a version once pinned keeps its keys for ever.
// `inventory.txt` lists every row kept, and only grows: each must be there, and must read as it says for ever.
// A shape kept with no version of its own is given a number that stands for one, and moves when its keys do.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

import type { Logged } from "../src/play.ts";
import { talliedFrom } from "../src/tally.ts";

export type Pins = Map<string, Map<number, readonly string[]>>;

export function keysOf(v: unknown, maps: ReadonlySet<string>, into = new Set<string>(), at = ""): Set<string> {
  if (Array.isArray(v)) for (const x of v) keysOf(x, maps, into, `${at}[]`);
  else if (typeof v === "object" && v !== null) {
    const map = maps.has(at);
    for (const [k, x] of Object.entries(v)) {
      const path = `${at === "" ? "" : `${at}.`}${map ? "*" : k}`;
      into.add(path);
      keysOf(x, maps, into, path);
    }
  }
  return into;
}

export const rowName = (shape: string, version: number, kept: string): string => `${shape}-v${version}-${kept}.json`;

export interface Row {
  readonly text: string;
  readonly read: unknown;
}
export interface Kept {
  readonly shape: string;
  readonly version: number;
  readonly row: Row;
}

export class Seen {
  readonly keys = new Map<string, Map<number, Set<string>>>();
  readonly rows = new Map<string, Kept>();
  readonly maps: Readonly<Record<string, ReadonlySet<string>>>;
  constructor(maps: Readonly<Record<string, ReadonlySet<string>>> = {}) {
    this.maps = maps;
  }
  saw(shape: string, version: number, value: unknown, kept?: { readonly as: string } & Row): void {
    const versions = this.keys.get(shape) ?? new Map<number, Set<string>>();
    this.keys.set(shape, versions);
    const keys = versions.get(version) ?? new Set<string>();
    versions.set(version, keys);
    keysOf(value, this.maps[shape] ?? new Set(), keys);
    if (!kept) return;
    const name = rowName(shape, version, kept.as);
    if (!this.rows.has(name)) this.rows.set(name, { shape, version, row: { text: kept.text, read: kept.read } });
  }
  pins(): Pins {
    return new Map(
      [...this.keys].map(([shape, versions]) => [
        shape,
        new Map([...versions].map(([v, keys]) => [v, [...keys].toSorted()])),
      ]),
    );
  }
}

export function uncovered(pins: Pins, other: Seen): string[] {
  return [...other.pins()].flatMap(([shape, versions]) =>
    [...versions].flatMap(([v, keys]) => {
      const pin = pins.get(shape)?.get(v);
      if (!pin) return [`${shape} ${v} is written, and no case writes it`];
      const missed = keys.filter((k) => !pin.includes(k));
      return missed.length === 0 ? [] : [`${shape} ${v} is written with ${missed.join(" ")}, which no case writes`];
    }),
  );
}

export function readPins(text: string): Pins {
  const pins: Pins = new Map();
  for (const block of text.split(/\n(?=\S)/)) {
    const [head = "", ...keys] = block.split("\n").filter((l) => l !== "");
    const [shape = "", version] = head.split(" ");
    if (shape === "" || version === undefined) continue;
    const versions = pins.get(shape) ?? new Map<number, readonly string[]>();
    const trimmed = keys.map((k) => k.trim());
    pins.set(shape, versions.set(Number(version), trimmed));
  }
  return pins;
}
export function pinsText(pins: Pins): string {
  const out: string[] = [];
  for (const shape of [...pins.keys()].toSorted()) {
    const versions = pins.get(shape);
    for (const v of [...(versions?.keys() ?? [])].toSorted((a, b) => a - b))
      out.push(`${shape} ${v}`, ...(versions?.get(v) ?? []).map((k) => `  ${k}`));
  }
  return out.map((l) => `${l}\n`).join("");
}

// A version pinned already keeps its keys, so a shape written with other keys under it is refused.
export function pinned(was: Pins, now: Pins): { pins: Pins; refused: string[] } {
  const pins: Pins = new Map([...was].map(([s, v]) => [s, new Map(v)]));
  const refused: string[] = [];
  for (const [shape, versions] of now)
    for (const [v, keys] of versions) {
      const before = pins.get(shape)?.get(v);
      if (before && before.join() !== keys.join()) {
        const moved = [
          ...keys.filter((k) => !before.includes(k)).map((k) => `+${k}`),
          ...before.filter((k) => !keys.includes(k)).map((k) => `-${k}`),
        ];
        refused.push(
          `${shape} is written with other keys at version ${v} (${moved.join(" ")}): a stored shape that changes takes a new version`,
        );
      }
      if (!before) pins.set(shape, (pins.get(shape) ?? new Map<number, readonly string[]>()).set(v, keys));
    }
  return { pins, refused };
}

export interface Listed {
  readonly shape: string;
  readonly version: number;
  readonly path: string;
}
const isRow = (v: unknown): v is Row =>
  typeof v === "object" && v !== null && "text" in v && typeof v.text === "string" && "read" in v;

export class Pinned {
  readonly dir: URL;
  readonly stored: URL;
  constructor(dir: URL) {
    this.dir = dir;
    this.stored = new URL("stored/", dir);
  }
  written(): Pins {
    const file = new URL("keys.txt", this.dir);
    return readPins(existsSync(file) ? readFileSync(file, "utf8") : "");
  }
  inventory(): Listed[] {
    const file = new URL("inventory.txt", this.dir);
    if (!existsSync(file)) return [];
    return readFileSync(file, "utf8")
      .split("\n")
      .filter((l) => l !== "")
      .map((l) => {
        const [shape = "", version = "", path = ""] = l.split(" ");
        return { shape, version: Number(version), path };
      });
  }
  row(path: string): Row {
    const v: unknown = JSON.parse(readFileSync(new URL(path, this.dir), "utf8"));
    if (!isRow(v)) throw new Error(`${path} is not a stored row`);
    return v;
  }
  rows(shape: string): (Listed & { readonly row: Row })[] {
    return this.inventory()
      .filter((l) => l.shape === shape)
      .map((l) => ({ shape: l.shape, version: l.version, path: l.path, row: this.row(l.path) }));
  }
}

export interface Check {
  readonly refused: readonly string[];
  readonly undeclared: readonly string[];
  readonly unpinned: readonly string[];
  readonly unkept: readonly string[];
  readonly lost: readonly string[];
}
export type Versions = Readonly<Record<string, readonly number[]>>;

function undeclaredIn(seen: Seen, versions: Versions): string[] {
  const said = (shape: string, v: number): boolean => versions[shape]?.includes(v) ?? false;
  const unsaid = [...seen.keys].flatMap(([shape, vs]) =>
    [...vs.keys()].flatMap((v) => (said(shape, v) ? [] : [`${shape} ${v} is written, and not said`])),
  );
  const unseen = Object.entries(versions).flatMap(([shape, vs]) =>
    vs.flatMap((v) => (seen.keys.get(shape)?.has(v) ? [] : [`${shape} ${v} is said, and never seen written`])),
  );
  return [...unsaid, ...unseen];
}

export function pinsNow(at: Pinned, seen: Seen, versions: Versions): Check {
  const was = at.written();
  const unpinned = Object.entries(versions).flatMap(([shape, vs]) =>
    vs.flatMap((v) => (was.get(shape)?.has(v) ? [] : [`${shape} ${v} is not pinned yet`])),
  );
  const listed = at.inventory();
  const paths = new Set(listed.map((l) => l.path));
  const there = existsSync(at.stored) ? readdirSync(at.stored).map((name) => `stored/${name}`) : [];
  const lost = [
    ...listed.flatMap((l) => (existsSync(new URL(l.path, at.dir)) ? [] : [`${l.path} is listed, and gone`])),
    ...there.filter((p) => !paths.has(p)).map((p) => `${p} is there, and not listed`),
  ];
  return {
    refused: pinned(was, seen.pins()).refused,
    undeclared: undeclaredIn(seen, versions),
    unpinned,
    unkept: [...seen.rows.keys()].filter((name) => !paths.has(`stored/${name}`)),
    lost,
  };
}

function formatted(name: string, text: string): string {
  const run = Bun.spawnSync({
    cmd: [process.execPath, "fmt", `--stdin-filepath=${name}`],
    stdin: Buffer.from(text),
    stdout: "pipe",
  });
  if (run.exitCode !== 0) throw new Error(`${name} would not format`);
  return run.stdout.toString();
}

export function writePins(at: Pinned, seen: Seen, versions: Versions, write: boolean): boolean {
  const check = pinsNow(at, seen, versions);
  const now = Object.entries(versions).map(([s, vs]) => `${s} ${vs.join(" and ")}`);
  const stops = [...check.refused, ...check.undeclared, ...check.lost];
  const state = stops.length > 0 ? "refused" : check.unpinned.length > 0 ? "not all pinned" : "as pinned";
  console.log(`keys: ${now.join(", ")}: ${state}.`);
  for (const line of [...stops, ...check.unpinned]) console.log(`  ${line}`);
  const unkept = check.unkept.length === 0 ? "every case has its rows" : `${check.unkept.join(", ")} not kept yet`;
  console.log(`stored: ${unkept}.`);
  if (stops.length > 0) {
    if (write) console.log("Pins not written: give each shape refused a new version, and say each version written.");
    return false;
  }
  if (!write) return check.unpinned.length === 0 && check.unkept.length === 0;
  mkdirSync(at.stored, { recursive: true });
  writeFileSync(new URL("keys.txt", at.dir), pinsText(pinned(at.written(), seen.pins()).pins));
  for (const name of check.unkept) {
    const kept = seen.rows.get(name);
    if (!kept) continue;
    writeFileSync(new URL(name, at.stored), formatted(name, JSON.stringify(kept.row)));
    appendFileSync(new URL("inventory.txt", at.dir), `${kept.shape} ${kept.version} stored/${name}\n`);
  }
  return true;
}

// A key the row does not say (one a later reader adds) is let be, so that a row reads as it says for ever.
export function readsOtherwise(was: unknown, now: unknown, at = ""): string[] {
  const read: unknown = now === undefined ? undefined : JSON.parse(JSON.stringify(now));
  if (Array.isArray(was)) {
    if (!Array.isArray(read) || read.length !== was.length) return [at || "the whole"];
    return was.flatMap((v, n) => readsOtherwise(v, read[n], `${at}[${n}]`));
  }
  if (typeof was === "object" && was !== null) {
    if (typeof read !== "object" || read === null || Array.isArray(read)) return [at || "the whole"];
    const of = new Map(Object.entries(read));
    return Object.entries(was).flatMap(([k, v]) => readsOtherwise(v, of.get(k), at === "" ? k : `${at}.${k}`));
  }
  return was === read ? [] : [at || "the whole"];
}

export function versionOf(text: string): number {
  const raw: unknown = JSON.parse(text);
  return typeof raw === "object" && raw !== null && "v" in raw && typeof raw.v === "number" ? raw.v : -1;
}

export function sawLogs(seen: Seen, log: readonly Logged[], kept?: string): void {
  for (const l of log) {
    const row = { text: JSON.stringify(l.data), read: { data: l.data, tallied: talliedFrom([l]) } };
    seen.saw(l.kind, 1, l.data, kept === undefined ? undefined : { as: kept, ...row });
  }
}
